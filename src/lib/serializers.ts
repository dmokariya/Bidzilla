import type { Prisma } from "@prisma/client";

/**
 * DTO layer. Prisma returns BigInt for money columns and Date for timestamps;
 * React Server Components cannot serialize either directly to client props.
 * Every server -> client boundary goes through these pure mappers.
 */

export const opportunityInclude = {
  primaryCompany: true,
  product: true,
  tender: true,
  evidence: { orderBy: { capturedAt: "desc" } },
} satisfies Prisma.OpportunityInclude;

export type OpportunityWithRelations = Prisma.OpportunityGetPayload<{
  include: typeof opportunityInclude;
}>;

export type EvidenceWithLinks = Prisma.EvidenceRecordGetPayload<{
  include: { company: true; tender: true; product: true };
}>;

export interface EvidenceDTO {
  id: string;
  claimText: string;
  dataSourceType: string;
  sourceName: string | null;
  sourceUri: string | null;
  rawSnippet: string | null;
  capturedAt: string;
  confidenceLevel: string;
  confidenceScore: number;
  companyId: string | null;
  tenderId: string | null;
  productId: string | null;
}

export interface CompanySummaryDTO {
  id: string;
  legalName: string;
  tradeName: string | null;
  city: string | null;
  state: string | null;
  website: string | null;
  gstin: string | null;
  businessType: string | null;
  isBuyer: boolean;
  isSupplier: boolean;
}

export interface OpportunityDTO {
  id: string;
  title: string;
  opportunityType: string;
  status: string;
  summary: string | null;
  hsCode: string | null;
  demandScore: number;
  marginScore: number;
  riskScore: number;
  overallScore: number;
  scoreBreakdown: unknown | null;
  sellingPricePaise: number | null;
  landedCostPaise: number;
  marginPctBp: number;
  workingCapitalPaise: number;
  monthlyUnits: number;
  expectedMonthlyRevenuePaise: number | null;
  annualisedValuePaise: number | null;
  pipelineValuePaise: number | null;
  assumptions: unknown | null;
  createdAt: string;
  updatedAt: string;
  company: CompanySummaryDTO | null;
  product: { id: string; hsCode: string; title: string; category: string } | null;
  tender: {
    id: string;
    tenderRefNumber: string;
    issuingAuthority: string;
    submissionDeadline: string | null;
    estimatedValuePaise: number | null;
    emdPaise: number | null;
    sourceUri: string | null;
    portalSource: string;
  } | null;
  evidence: EvidenceDTO[];
}

/** Allow only http(s) or explicit internal:// citations in rendered links. */
export function safeUri(value: string | null | undefined): string | null {
  if (!value) return null;
  if (value.startsWith("internal://")) return value;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? value : null;
  } catch {
    return null;
  }
}

export function bigToNumber(value: bigint | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  const asNumber = Number(value);
  if (!Number.isSafeInteger(asNumber)) {
    throw new Error("Monetary value exceeds the safe integer range for JSON transport");
  }
  return asNumber;
}

export function numberToBig(value: number | null | undefined): bigint | null {
  if (value === null || value === undefined) return null;
  if (!Number.isSafeInteger(value)) throw new Error("Monetary value must be an integer");
  return BigInt(value);
}

export function parseJsonObject(value: string | null | undefined): unknown | null {
  if (!value) return null;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

export function serializeEvidence(record: {
  id: string;
  claimText: string;
  dataSourceType: string;
  sourceName: string | null;
  sourceUri: string | null;
  rawSnippet: string | null;
  capturedAt: Date;
  confidenceLevel: string;
  confidenceScore: number;
  companyId?: string | null;
  tenderId?: string | null;
  productId?: string | null;
}): EvidenceDTO {
  return {
    id: record.id,
    claimText: record.claimText,
    dataSourceType: record.dataSourceType,
    sourceName: record.sourceName,
    sourceUri: safeUri(record.sourceUri),
    rawSnippet: record.rawSnippet,
    capturedAt: record.capturedAt.toISOString(),
    confidenceLevel: record.confidenceLevel,
    confidenceScore: record.confidenceScore,
    companyId: record.companyId ?? null,
    tenderId: record.tenderId ?? null,
    productId: record.productId ?? null,
  };
}

export function serializeOpportunity(record: OpportunityWithRelations): OpportunityDTO {
  return {
    id: record.id,
    title: record.title,
    opportunityType: record.opportunityType,
    status: record.status,
    summary: record.summary,
    hsCode: record.hsCode,
    demandScore: record.demandScore,
    marginScore: record.marginScore,
    riskScore: record.riskScore,
    overallScore: record.overallScore,
    scoreBreakdown: parseJsonObject(record.scoreBreakdown),
    sellingPricePaise: bigToNumber(record.sellingPricePaise),
    landedCostPaise: bigToNumber(record.landedCostPaise) ?? 0,
    marginPctBp: record.marginPctBp,
    workingCapitalPaise: bigToNumber(record.workingCapitalPaise) ?? 0,
    monthlyUnits: record.monthlyUnits,
    expectedMonthlyRevenuePaise: bigToNumber(record.expectedMonthlyRevenuePaise),
    annualisedValuePaise: bigToNumber(record.annualisedValuePaise),
    pipelineValuePaise: bigToNumber(record.pipelineValuePaise),
    assumptions: parseJsonObject(record.assumptions),
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
    company: record.primaryCompany
      ? {
          id: record.primaryCompany.id,
          legalName: record.primaryCompany.legalName,
          tradeName: record.primaryCompany.tradeName,
          city: record.primaryCompany.city,
          state: record.primaryCompany.state,
          website: safeUri(record.primaryCompany.website),
          gstin: record.primaryCompany.gstin,
          businessType: record.primaryCompany.businessType,
          isBuyer: record.primaryCompany.isBuyer,
          isSupplier: record.primaryCompany.isSupplier,
        }
      : null,
    product: record.product
      ? {
          id: record.product.id,
          hsCode: record.product.hsCode,
          title: record.product.title,
          category: record.product.category,
        }
      : null,
    tender: record.tender
      ? {
          id: record.tender.id,
          tenderRefNumber: record.tender.tenderRefNumber,
          issuingAuthority: record.tender.issuingAuthority,
          submissionDeadline: record.tender.submissionDeadline?.toISOString() ?? null,
          estimatedValuePaise: bigToNumber(record.tender.estimatedValuePaise),
          emdPaise: bigToNumber(record.tender.emdPaise),
          sourceUri: safeUri(record.tender.sourceUri),
          portalSource: record.tender.portalSource,
        }
      : null,
    evidence: record.evidence.map(serializeEvidence),
  };
}

export interface TenderDTO {
  id: string;
  tenderRefNumber: string;
  portalSource: string;
  issuingAuthority: string;
  title: string;
  description: string | null;
  category: string | null;
  state: string | null;
  estimatedValuePaise: number | null;
  emdPaise: number | null;
  submissionDeadline: string | null;
  publishedAt: string | null;
  status: string;
  sourceUri: string | null;
  rawPayload: string | null;
  ingestedAt: string;
  opportunityId: string | null;
}

export function serializeTender(record: {
  id: string;
  tenderRefNumber: string;
  portalSource: string;
  issuingAuthority: string;
  title: string;
  description: string | null;
  category: string | null;
  state: string | null;
  estimatedValuePaise: bigint | null;
  emdPaise: bigint | null;
  submissionDeadline: Date | null;
  publishedAt: Date | null;
  status: string;
  sourceUri: string | null;
  rawPayload: string | null;
  ingestedAt: Date;
  opportunity?: { id: string } | null;
}): TenderDTO {
  return {
    id: record.id,
    tenderRefNumber: record.tenderRefNumber,
    portalSource: record.portalSource,
    issuingAuthority: record.issuingAuthority,
    title: record.title,
    description: record.description,
    category: record.category,
    state: record.state,
    estimatedValuePaise: bigToNumber(record.estimatedValuePaise),
    emdPaise: bigToNumber(record.emdPaise),
    submissionDeadline: record.submissionDeadline?.toISOString() ?? null,
    publishedAt: record.publishedAt?.toISOString() ?? null,
    status: record.status,
    sourceUri: safeUri(record.sourceUri),
    rawPayload: record.rawPayload,
    ingestedAt: record.ingestedAt.toISOString(),
    opportunityId: record.opportunity?.id ?? null,
  };
}
