import "server-only";

import { prisma } from "@/lib/db";
import type { NormalizedTradeFlow } from "@/lib/adapters/trade/types";
import { formatINR } from "@/lib/format";

export interface PersistTradeOptions {
  dataSourceType: "API_FEED" | "CSV_INGEST";
  sourceName: string;
  sourceUri: string | null;
  confidenceLevel: "HIGH" | "MEDIUM" | "LOW";
  confidenceScore: number;
  claimPrefix: string;
  rawSnippet?: string | null;
  /**
   * Replace the previous snapshot for these source names/HS codes before
   * inserting. Used by live previews so revised partner breakdowns do not
   * leave stale/duplicate rows behind.
   */
  replaceSourceNames?: string[];
}

const CHUNK = 100;

export async function persistTradeFlows(
  flows: NormalizedTradeFlow[],
  options: PersistTradeOptions,
): Promise<{ saved: number; hsCodes: string[]; totalValuePaise: number }> {
  if (flows.length === 0) return { saved: 0, hsCodes: [], totalValuePaise: 0 };

  const hsCodes = Array.from(new Set(flows.map((f) => f.hsCode)));
  const products = await prisma.product.findMany({ where: { hsCode: { in: hsCodes } } });
  const productByHs = new Map(products.map((p) => [p.hsCode, p.id]));

  if (options.replaceSourceNames?.length) {
    await prisma.tradeFlow.deleteMany({
      where: {
        hsCode: { in: hsCodes },
        sourceName: { in: options.replaceSourceNames },
      },
    });
  }

  let saved = 0;
  let totalValuePaise = 0;

  for (let i = 0; i < flows.length; i += CHUNK) {
    const chunk = flows.slice(i, i + CHUNK);
    await prisma.$transaction(
      chunk.map((flow) => {
        const key = {
          hsCode: flow.hsCode,
          year: flow.year,
          tradeType: flow.tradeType,
          partnerCountryIso: flow.partnerCountryIso,
          sourceName: flow.sourceName,
        };
        const productId = productByHs.get(flow.hsCode) ?? null;
        return prisma.tradeFlow.upsert({
          where: { hsCode_year_tradeType_partnerCountryIso_sourceName: key },
          create: {
            ...key,
            partnerCountryName: flow.partnerCountryName,
            valueInrPaise: BigInt(flow.valueInrPaise),
            quantity: flow.quantity,
            unit: flow.unit,
            sourceUri: flow.sourceUri,
            productId,
            capturedAt: new Date(),
          },
          update: {
            partnerCountryName: flow.partnerCountryName,
            valueInrPaise: BigInt(flow.valueInrPaise),
            quantity: flow.quantity,
            unit: flow.unit,
            sourceUri: flow.sourceUri,
            productId,
            capturedAt: new Date(),
          },
        });
      }),
    );
    saved += chunk.length;
    totalValuePaise += chunk.reduce((sum, f) => sum + f.valueInrPaise, 0);
  }

  const years = Array.from(new Set(flows.map((f) => f.year))).sort((a, b) => a - b);
  const claim = `${options.claimPrefix} ${saved} trade-flow rows for HS ${hsCodes.join(", ")} across ${years.join(
    ", ",
  )} totalling ${formatINR(totalValuePaise)} (imports + exports, all partners).`;

  await prisma.evidenceRecord.create({
    data: {
      claimText: claim,
      dataSourceType: options.dataSourceType,
      sourceName: options.sourceName,
      sourceUri: options.sourceUri,
      rawSnippet: options.rawSnippet ?? flows[0]?.rawSnippet ?? null,
      confidenceLevel: options.confidenceLevel,
      confidenceScore: options.confidenceScore,
    },
  });

  return { saved, hsCodes, totalValuePaise };
}
