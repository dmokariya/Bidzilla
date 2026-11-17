import "server-only";

import { z } from "zod";
import { prisma } from "@/lib/db";
import { isDataSourceType, isConfidenceLevel } from "@/lib/domain";

export const companyInputSchema = z.object({
  legalName: z.string().trim().min(2).max(300),
  tradeName: z.string().trim().max(300).optional(),
  cin: z.string().trim().max(30).optional(),
  gstin: z.string().trim().max(20).optional(),
  city: z.string().trim().max(120).optional(),
  state: z.string().trim().max(120).optional(),
  website: z.string().trim().max(2_000).optional(),
  phone: z.string().trim().max(60).optional(),
  email: z.string().trim().max(200).optional(),
  address: z.string().trim().max(1_000).optional(),
  businessType: z.string().trim().max(60).optional(),
  employeeEstimate: z.string().trim().max(60).optional(),
  annualTurnoverBand: z.string().trim().max(60).optional(),
  isBuyer: z.boolean().optional(),
  isSupplier: z.boolean().optional(),
  source: z.string().trim().min(2).max(120),
  sourceUri: z.string().trim().max(2_000).optional(),
  searchContext: z.string().trim().max(500).optional(),
  dataSourceType: z.string().refine(isDataSourceType, "Unknown data source type").optional(),
  confidenceLevel: z.string().refine(isConfidenceLevel, "Unknown confidence level").optional(),
  confidenceScore: z.number().int().min(0).max(100).optional(),
});

export type CompanyInput = z.infer<typeof companyInputSchema>;

export interface CompanySaveResult {
  company: {
    id: string;
    legalName: string;
    tradeName: string | null;
    city: string | null;
    state: string | null;
    gstin: string | null;
    phone: string | null;
    website: string | null;
    businessType: string | null;
    employeeEstimate: string | null;
    annualTurnoverBand: string | null;
    isBuyer: boolean;
    isSupplier: boolean;
    source: string | null;
    sourceUri: string | null;
    verified: boolean;
  };
  duplicate: boolean;
}

function inferEvidenceType(source: string): "TEST_FIXTURE" | "API_FEED" | "MANUAL" {
  if (source.includes("TEST_FIXTURE")) return "TEST_FIXTURE";
  if (source.startsWith("GOOGLE_") || source === "OPENSTREETMAP") return "API_FEED";
  return "MANUAL";
}

function deriveConfidence(input: CompanyInput): { level: string; score: number } {
  if (input.confidenceLevel && input.confidenceScore !== undefined) {
    return { level: input.confidenceLevel, score: input.confidenceScore };
  }
  if (input.source.includes("TEST_FIXTURE")) return { level: "LOW", score: 20 };
  if (input.source === "GOOGLE_PLACES") return { level: "MEDIUM", score: 60 };
  if (input.source === "GOOGLE_CSE") return { level: "LOW", score: 35 };
  if (input.source === "OPENSTREETMAP") return { level: "LOW", score: 40 };
  return { level: "MEDIUM", score: 55 };
}

export async function saveDiscoveredCompany(input: CompanyInput): Promise<CompanySaveResult> {
  const clean = {
    legalName: input.legalName.trim(),
    tradeName: input.tradeName?.trim() || null,
    cin: input.cin?.trim() || null,
    gstin: input.gstin?.trim() || null,
    city: input.city?.trim() || null,
    state: input.state?.trim() || null,
    website: input.website?.trim() || null,
    phone: input.phone?.trim() || null,
    email: input.email?.trim() || null,
    address: input.address?.trim() || null,
    businessType: input.businessType?.trim() || null,
    employeeEstimate: input.employeeEstimate?.trim() || null,
    annualTurnoverBand: input.annualTurnoverBand?.trim() || null,
    isBuyer: input.isBuyer ?? true,
    isSupplier: input.isSupplier ?? false,
    source: input.source.trim(),
    sourceUri: input.sourceUri?.trim() || null,
  };

  const existing = clean.gstin
    ? await prisma.company.findUnique({ where: { gstin: clean.gstin } })
    : await prisma.company.findFirst({
        where: { legalName: clean.legalName, city: clean.city ?? undefined },
      });

  if (existing) {
    return {
      duplicate: true,
      company: {
        id: existing.id,
        legalName: existing.legalName,
        tradeName: existing.tradeName,
        city: existing.city,
        state: existing.state,
        gstin: existing.gstin,
        phone: existing.phone,
        website: existing.website,
        businessType: existing.businessType,
        employeeEstimate: existing.employeeEstimate,
        annualTurnoverBand: existing.annualTurnoverBand,
        isBuyer: existing.isBuyer,
        isSupplier: existing.isSupplier,
        source: existing.source,
        sourceUri: existing.sourceUri,
        verified: existing.verified,
      },
    };
  }

  const confidence = deriveConfidence(input);
  const evidenceType = input.dataSourceType ?? inferEvidenceType(clean.source);

  const company = await prisma.company.create({
    data: {
      ...clean,
      verified: false,
      evidence: {
        create: {
          claimText: `${clean.legalName}${clean.city ? ` (${clean.city}, ${clean.state ?? "India"})` : ""} discovered via ${clean.source}${
            input.searchContext ? ` while searching "${input.searchContext}"` : ""
          }. Contact and buying intent must be independently verified.`,
          dataSourceType: evidenceType,
          sourceName: clean.source,
          sourceUri: clean.sourceUri,
          rawSnippet: JSON.stringify({
            query: input.searchContext ?? null,
            phone: clean.phone,
            website: clean.website,
            address: clean.address,
            note: "Auto-captured discovery record. Not a confirmed purchase order or buyer relationship.",
          }).slice(0, 10_000),
          confidenceLevel: confidence.level,
          confidenceScore: confidence.score,
        },
      },
    },
  });

  return {
    duplicate: false,
    company: {
      id: company.id,
      legalName: company.legalName,
      tradeName: company.tradeName,
      city: company.city,
      state: company.state,
      gstin: company.gstin,
      phone: company.phone,
      website: company.website,
      businessType: company.businessType,
      employeeEstimate: company.employeeEstimate,
      annualTurnoverBand: company.annualTurnoverBand,
      isBuyer: company.isBuyer,
      isSupplier: company.isSupplier,
      source: company.source,
      sourceUri: company.sourceUri,
      verified: company.verified,
    },
  };
}
