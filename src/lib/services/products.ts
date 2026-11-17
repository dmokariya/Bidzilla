import "server-only";

import { z } from "zod";
import { prisma } from "@/lib/db";
import { parseProductCsv } from "@/lib/products/csv";

export const productInputSchema = z.object({
  hsCode: z.string().regex(/^\d{6,8}$/, "HS code must be 6–8 digits"),
  title: z.string().trim().min(2).max(500),
  category: z.string().trim().min(2).max(200),
  description: z.string().trim().max(5_000).optional(),
  unit: z.string().trim().max(40).optional(),
  isImportDependent: z.boolean().optional(),
  typicalMarginBp: z.number().int().min(0).max(10_000).optional(),
  domesticConsumptionTrend: z
    .enum(["GROWING", "STABLE", "DECLINING", "UNKNOWN"])
    .optional(),
});

export type ProductInput = z.infer<typeof productInputSchema>;

export interface ProductSaveResult {
  id: string;
  hsCode: string;
  title: string;
  created: boolean;
}

export async function saveProduct(
  input: ProductInput,
  source: { type: "MANUAL" | "CSV_INGEST"; name: string; uri: string; confidence: number },
): Promise<ProductSaveResult> {
  const hsCode = input.hsCode.replace(/[^\d]/g, "").slice(0, 6);
  if (hsCode.length !== 6) {
    throw new Error("HS code must contain at least 6 digits");
  }
  const existing = await prisma.product.findFirst({ where: { hsCode } });

  const data = {
    hsCode,
    title: input.title,
    category: input.category,
    description: input.description ?? null,
    unit: input.unit ?? "unit",
    isImportDependent: input.isImportDependent ?? false,
    typicalMarginBp: input.typicalMarginBp ?? 0,
    domesticConsumptionTrend: input.domesticConsumptionTrend ?? "UNKNOWN",
  };

  const product = existing
    ? await prisma.product.update({ where: { id: existing.id }, data })
    : await prisma.product.create({ data });

  await prisma.tradeFlow.updateMany({
    where: { hsCode, productId: null },
    data: { productId: product.id },
  });

  await prisma.evidenceRecord.create({
    data: {
      productId: product.id,
      claimText: `Product master: HS ${hsCode} — ${input.title}; category ${input.category}; typical margin assumption ${(
        (input.typicalMarginBp ?? 0) / 100
      ).toFixed(2)}%; import-dependent ${input.isImportDependent ? "yes" : "no"}.`,
      dataSourceType: source.type,
      sourceName: source.name,
      sourceUri: source.uri,
      rawSnippet: JSON.stringify(data).slice(0, 10_000),
      confidenceLevel: source.confidence >= 75 ? "HIGH" : source.confidence >= 50 ? "MEDIUM" : "LOW",
      confidenceScore: source.confidence,
    },
  });

  return { id: product.id, hsCode, title: product.title, created: !existing };
}

export interface ProductImportResult {
  created: number;
  updated: number;
  rejected: number;
  issues: Array<{ line: number; message: string }>;
}

export async function importProductsCsv(csv: string): Promise<ProductImportResult> {
  const parsed = parseProductCsv(csv);
  let created = 0;
  let updated = 0;
  for (const row of parsed.rows) {
    const result = await saveProduct(
      {
        hsCode: row.hsCode,
        title: row.title,
        category: row.category,
        description: row.description ?? undefined,
        unit: row.unit,
        isImportDependent: row.isImportDependent,
        typicalMarginBp: row.typicalMarginBp,
        domesticConsumptionTrend: row.domesticConsumptionTrend as
          | "GROWING"
          | "STABLE"
          | "DECLINING"
          | "UNKNOWN",
      },
      {
        type: "CSV_INGEST",
        name: "Product master CSV import",
        uri: "internal://products/import",
        confidence: 65,
      },
    );
    if (result.created) created += 1;
    else updated += 1;
  }

  return {
    created,
    updated,
    rejected: parsed.errors.length,
    issues: parsed.errors.slice(0, 50),
  };
}

export async function listProductsWithTradeCounts() {
  return prisma.product.findMany({
    orderBy: [{ category: "asc" }, { title: "asc" }],
    include: { _count: { select: { tradeFlows: true, opportunities: true } } },
  });
}
