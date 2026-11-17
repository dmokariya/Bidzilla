import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { apiError } from "@/lib/api-utils";
import { serializeEvidence } from "@/lib/serializers";
import { isConfidenceLevel, isDataSourceType } from "@/lib/domain";

export const dynamic = "force-dynamic";

const bodySchema = z
  .object({
    opportunityId: z.string().max(100).optional(),
    companyId: z.string().max(100).optional(),
    tenderId: z.string().max(100).optional(),
    productId: z.string().max(100).optional(),
    claimText: z.string().trim().min(5).max(4_000),
    dataSourceType: z.string().refine(isDataSourceType, "Unknown data source type"),
    sourceName: z.string().trim().max(300).optional(),
    sourceUri: z.string().trim().max(2_000).optional(),
    rawSnippet: z.string().max(20_000).optional(),
    confidenceLevel: z.string().refine(isConfidenceLevel, "Unknown confidence level").optional(),
    confidenceScore: z.number().int().min(0).max(100).optional(),
  })
  .refine(
    (value) =>
      [value.opportunityId, value.companyId, value.tenderId, value.productId].filter(Boolean).length === 1,
    "Attach evidence to exactly one entity (opportunity, company, tender or product).",
  );

export async function POST(request: Request) {
  try {
    const input = bodySchema.parse(await request.json());

    const evidence = await prisma.evidenceRecord.create({
      data: {
        opportunityId: input.opportunityId ?? null,
        companyId: input.companyId ?? null,
        tenderId: input.tenderId ?? null,
        productId: input.productId ?? null,
        claimText: input.claimText,
        dataSourceType: input.dataSourceType,
        sourceName: input.sourceName ?? "Analyst-entered evidence",
        sourceUri: input.sourceUri ?? null,
        rawSnippet: input.rawSnippet ?? null,
        confidenceLevel: input.confidenceLevel ?? "MEDIUM",
        confidenceScore: input.confidenceScore ?? 55,
      },
    });

    return NextResponse.json({ evidence: serializeEvidence(evidence) }, { status: 201 });
  } catch (error) {
    return apiError(error);
  }
}
