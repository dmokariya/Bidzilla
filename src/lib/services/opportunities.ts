import "server-only";

import { z } from "zod";
import { prisma } from "@/lib/db";
import { evaluateDeal, type DealAssumptions, type DealEvaluation } from "@/lib/math/engine";
import { isPipelineStage, isOpportunityType, isDataSourceType, isConfidenceLevel } from "@/lib/domain";
import { opportunityInclude, serializeOpportunity, type OpportunityDTO } from "@/lib/serializers";
import { formatINR, formatPctBp } from "@/lib/format";

/* -------------------------------------------------------------------------- */
/* Validation                                                                 */
/* -------------------------------------------------------------------------- */

const factorOverride = z.number().int().min(0).max(100);

export const dealAssumptionsSchema = z.object({
  unitCifPaise: z.number().int().min(0).max(9_000_000_000_000),
  bcdRateBp: z.number().int().min(0).max(10_000),
  swsRateBpOfBcd: z.number().int().min(0).max(10_000).optional(),
  portHandlingPerUnitPaise: z.number().int().min(0).max(1_000_000_000_000),
  additionalDutyPerUnitPaise: z.number().int().min(0).max(1_000_000_000_000).optional(),
  sellingPricePerUnitPaise: z.number().int().min(1).max(9_000_000_000_000),
  monthlyUnits: z.number().int().min(1).max(100_000_000),
  receivableDays: z.number().int().min(0).max(365),
  stockDays: z.number().int().min(0).max(365),
  payableDays: z.number().int().min(0).max(365),
  factorOverrides: z
    .object({
      demand: factorOverride.optional(),
      revenue: factorOverride.optional(),
      competition: factorOverride.optional(),
      entry: factorOverride.optional(),
      repeat: factorOverride.optional(),
      risk: factorOverride.optional(),
    })
    .optional(),
});

const evidenceInputSchema = z.object({
  claimText: z.string().trim().min(5).max(2_000),
  dataSourceType: z.string().refine(isDataSourceType, "Unknown data source type"),
  sourceName: z.string().trim().max(300).optional(),
  sourceUri: z.string().trim().max(2_000).optional(),
  rawSnippet: z.string().max(20_000).optional(),
  confidenceLevel: z.string().refine(isConfidenceLevel, "Unknown confidence level").optional(),
  confidenceScore: z.number().int().min(0).max(100).optional(),
});

export const createOpportunitySchema = z.object({
  title: z.string().trim().min(3).max(300),
  opportunityType: z.string().refine(isOpportunityType, "Unknown opportunity type"),
  status: z.string().refine(isPipelineStage, "Unknown pipeline stage").optional(),
  summary: z.string().trim().max(4_000).optional(),
  primaryCompanyId: z.string().trim().max(100).optional(),
  productId: z.string().trim().max(100).optional(),
  tenderId: z.string().trim().max(100).optional(),
  hsCode: z.string().regex(/^\d{2,8}$/, "HS code must be 2 to 8 digits").optional(),
  assumptions: dealAssumptionsSchema,
  pipelineValuePaise: z.number().int().min(0).max(9_000_000_000_000_000).optional(),
  evidence: z.array(evidenceInputSchema).max(30).optional(),
});

export type CreateOpportunityInput = z.infer<typeof createOpportunitySchema>;

/* -------------------------------------------------------------------------- */
/* Errors                                                                     */
/* -------------------------------------------------------------------------- */

export class ServiceError extends Error {
  readonly status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = "ServiceError";
    this.status = status;
  }
}

/* -------------------------------------------------------------------------- */
/* Evidence builders                                                          */
/* -------------------------------------------------------------------------- */

export function buildCalculationEvidence(evaluation: DealEvaluation): Array<{
  claimText: string;
  dataSourceType: string;
  sourceName: string;
  sourceUri: string;
  rawSnippet: string;
  confidenceLevel: string;
  confidenceScore: number;
}> {
  return [
    {
      claimText: `Landed cost ${formatINR(evaluation.landedCost.landedCostPaise)}/unit = CIF ${formatINR(
        evaluation.landedCost.cifPaise,
      )} + BCD ${formatINR(evaluation.landedCost.bcdPaise)} + SWS ${formatINR(
        evaluation.landedCost.swsPaise,
      )} + port handling ${formatINR(evaluation.landedCost.portHandlingPaise)} + additional duty ${formatINR(
        evaluation.landedCost.additionalDutyPaise,
      )}. Effective duty ${formatPctBp(evaluation.landedCost.effectiveDutyBp)}.`,
      dataSourceType: "DERIVED_CALCULATION",
      sourceName: "BidZilla deterministic engine (integer paise)",
      sourceUri: "internal://engine/landed-cost",
      rawSnippet: JSON.stringify(evaluation.landedCost),
      confidenceLevel: "HIGH",
      confidenceScore: 100,
    },
    {
      claimText: `Gross operating margin ${formatINR(evaluation.margin.grossMarginPaise)}/unit on a selling price of ${formatINR(
        evaluation.margin.sellingPricePaise,
      )} (${formatPctBp(evaluation.margin.marginPctBp)} of sales; ${formatPctBp(
        evaluation.margin.markupPctBp,
      )} markup on landed cost).`,
      dataSourceType: "DERIVED_CALCULATION",
      sourceName: "BidZilla deterministic engine (integer paise)",
      sourceUri: "internal://engine/gross-margin",
      rawSnippet: JSON.stringify(evaluation.margin),
      confidenceLevel: "HIGH",
      confidenceScore: 100,
    },
    {
      claimText: `Working capital requirement ${formatINR(
        evaluation.workingCapital.workingCapitalPaise,
      )} at a ${evaluation.workingCapital.cashConversionCycleDays}-day cash conversion cycle (${evaluation.workingCapital.receivableDays} receivable + ${evaluation.workingCapital.stockDays} stock − ${evaluation.workingCapital.payableDays} payable), on monthly COGS ${formatINR(
        evaluation.workingCapital.monthlyCogsPaise,
      )}.`,
      dataSourceType: "DERIVED_CALCULATION",
      sourceName: "BidZilla deterministic engine (integer paise)",
      sourceUri: "internal://engine/working-capital",
      rawSnippet: JSON.stringify(evaluation.workingCapital),
      confidenceLevel: "HIGH",
      confidenceScore: 100,
    },
    {
      claimText: `Overall opportunity score ${evaluation.score.overall}/100 (${evaluation.score.band}). Weighted factors: ${Object.entries(
        evaluation.score.factors,
      )
        .map(([key, value]) => `${key} ${value}`)
        .join(", ")}.`,
      dataSourceType: "DERIVED_CALCULATION",
      sourceName: "BidZilla deterministic scoring engine",
      sourceUri: "internal://engine/opportunity-score",
      rawSnippet: JSON.stringify(evaluation.score),
      confidenceLevel: "HIGH",
      confidenceScore: 100,
    },
  ];
}

/* -------------------------------------------------------------------------- */
/* Create / update                                                            */
/* -------------------------------------------------------------------------- */

export async function createOpportunity(input: CreateOpportunityInput): Promise<OpportunityDTO> {
  const evaluation = evaluateDeal(input.assumptions as DealAssumptions);

  const [company, product, tender, existing] = await Promise.all([
    input.primaryCompanyId
      ? prisma.company.findUnique({ where: { id: input.primaryCompanyId } })
      : Promise.resolve(null),
    input.productId ? prisma.product.findUnique({ where: { id: input.productId } }) : Promise.resolve(null),
    input.tenderId ? prisma.tender.findUnique({ where: { id: input.tenderId } }) : Promise.resolve(null),
    input.tenderId
      ? prisma.opportunity.findUnique({ where: { tenderId: input.tenderId } })
      : Promise.resolve(null),
  ]);

  if (input.primaryCompanyId && !company) throw new ServiceError("Linked company not found", 404);
  if (input.productId && !product) throw new ServiceError("Linked product not found", 404);
  if (input.tenderId && !tender) throw new ServiceError("Linked tender not found", 404);
  if (existing) throw new ServiceError("This tender is already linked to an opportunity", 409);

  const tenderValue =
    tender?.estimatedValuePaise !== null && tender?.estimatedValuePaise !== undefined
      ? Number(tender.estimatedValuePaise)
      : null;
  const pipelineValue = input.pipelineValuePaise ?? tenderValue ?? evaluation.annualisedRevenuePaise;

  const opportunity = await prisma.opportunity.create({
    data: {
      title: input.title,
      opportunityType: input.opportunityType,
      status: input.status ?? "DISCOVERED",
      summary: input.summary ?? null,
      primaryCompanyId: company?.id ?? null,
      productId: product?.id ?? null,
      tenderId: tender?.id ?? null,
      hsCode: input.hsCode ?? product?.hsCode ?? null,
      demandScore: evaluation.score.factors.demand,
      marginScore: evaluation.score.factors.margin,
      riskScore: evaluation.score.factors.risk,
      overallScore: evaluation.score.overall,
      scoreBreakdown: JSON.stringify({
        weightsBp: evaluation.score.weightsBp,
        factors: evaluation.score.factors,
        contributionsHundredths: evaluation.score.contributionsHundredths,
        band: evaluation.score.band,
        derived: evaluation.derivedFactors.derived,
      }),
      sellingPricePaise: BigInt(evaluation.margin.sellingPricePaise),
      landedCostPaise: BigInt(evaluation.landedCost.landedCostPaise),
      marginPctBp: evaluation.margin.marginPctBp,
      workingCapitalPaise: BigInt(evaluation.workingCapital.workingCapitalPaise),
      monthlyUnits: input.assumptions.monthlyUnits,
      expectedMonthlyRevenuePaise: BigInt(evaluation.expectedMonthlyRevenuePaise),
      annualisedValuePaise: BigInt(evaluation.annualisedRevenuePaise),
      assumptions: JSON.stringify(input.assumptions),
      pipelineValuePaise: BigInt(pipelineValue),
    },
    include: opportunityInclude,
  });

  interface EvidenceDraft {
    claimText: string;
    dataSourceType: string;
    sourceName: string | null;
    sourceUri: string | null;
    rawSnippet: string | null;
    confidenceLevel: string;
    confidenceScore: number;
    opportunityId?: string;
    companyId?: string | null;
  }

  const evidenceData: EvidenceDraft[] = buildCalculationEvidence(evaluation).map((e) => ({
    ...e,
    opportunityId: opportunity.id,
    companyId: company?.id ?? null,
  }));

  if (company) {
    evidenceData.push({
      claimText: `Analyst linked ${company.legalName}${company.city ? ` (${company.city}, ${company.state ?? "India"})` : ""} as the primary counterparty for this opportunity.`,
      dataSourceType: "MANUAL",
      sourceName: "BidZilla analyst input",
      sourceUri: "internal://analyst/link",
      rawSnippet: JSON.stringify({
        companyId: company.id,
        source: company.source,
        gstin: company.gstin,
        website: company.website,
      }),
      confidenceLevel: "MEDIUM",
      confidenceScore: 60,
    });
  }

  if (product) {
    evidenceData.push({
      claimText: `Product master: ${product.title} (HS ${product.hsCode}, ${product.category}); import dependency ${product.isImportDependent ? "flagged" : "not flagged"}; typical margin ${formatPctBp(product.typicalMarginBp)}.`,
      dataSourceType: "MANUAL",
      sourceName: "BidZilla product master",
      sourceUri: `internal://product/${product.id}`,
      rawSnippet: JSON.stringify({
        hsCode: product.hsCode,
        category: product.category,
        typicalMarginBp: product.typicalMarginBp,
      }),
      confidenceLevel: "MEDIUM",
      confidenceScore: 65,
    });
  }

  if (tender) {
    evidenceData.push({
      claimText: `Source tender ${tender.tenderRefNumber} from ${tender.issuingAuthority}; estimated value ${formatINR(
        tender.estimatedValuePaise,
      )}; EMD ${formatINR(tender.emdPaise)}; deadline ${
        tender.submissionDeadline?.toISOString() ?? "not published"
      }.`,
      dataSourceType: "API_FEED",
      sourceName: tender.portalSource,
      sourceUri: tender.sourceUri ?? "https://eprocure.gov.in/",
      rawSnippet: tender.rawPayload ?? null,
      confidenceLevel: "MEDIUM",
      confidenceScore: 60,
    });
  }

  for (const extra of input.evidence ?? []) {
    evidenceData.push({
      claimText: extra.claimText,
      dataSourceType: extra.dataSourceType,
      sourceName: extra.sourceName ?? "Analyst-supplied evidence",
      sourceUri: extra.sourceUri ?? null,
      rawSnippet: extra.rawSnippet ?? null,
      confidenceLevel: extra.confidenceLevel ?? "MEDIUM",
      confidenceScore: extra.confidenceScore ?? 55,
    });
  }

  await prisma.evidenceRecord.createMany({ data: evidenceData });

  if (tender) {
    await prisma.tender.update({
      where: { id: tender.id },
      data: { status: "CONVERTED" },
    });
  }

  const complete = await prisma.opportunity.findUniqueOrThrow({
    where: { id: opportunity.id },
    include: opportunityInclude,
  });
  return serializeOpportunity(complete);
}

export async function updateOpportunityStage(id: string, status: string): Promise<OpportunityDTO> {
  if (!isPipelineStage(status)) throw new ServiceError("Unknown pipeline stage", 400);
  const existing = await prisma.opportunity.findUnique({ where: { id } });
  if (!existing) throw new ServiceError("Opportunity not found", 404);

  await prisma.opportunity.update({ where: { id }, data: { status } });
  await prisma.evidenceRecord.create({
    data: {
      opportunityId: id,
      claimText: `Pipeline stage changed from ${existing.status} to ${status} by the analyst.`,
      dataSourceType: "MANUAL",
      sourceName: "BidZilla pipeline",
      sourceUri: "internal://pipeline/stage-change",
      rawSnippet: JSON.stringify({ from: existing.status, to: status, at: new Date().toISOString() }),
      confidenceLevel: "HIGH",
      confidenceScore: 100,
    },
  });

  const updated = await prisma.opportunity.findUniqueOrThrow({ where: { id }, include: opportunityInclude });
  return serializeOpportunity(updated);
}
