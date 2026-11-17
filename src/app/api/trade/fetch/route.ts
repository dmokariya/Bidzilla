import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError } from "@/lib/api-utils";
import { getTradeProviders, toHs6 } from "@/lib/adapters/trade";
import { persistTradeFlows } from "@/lib/services/trade";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  hsCode: z.string().regex(/^\d{2,8}$/, "HS code must be 2–8 digits"),
  years: z.array(z.number().int().min(2000).max(2100)).min(1).max(10).optional(),
  flow: z.enum(["IMPORT", "EXPORT", "BOTH"]).optional(),
});

export async function POST(request: Request) {
  try {
    const body = bodySchema.parse(await request.json());
    const hsCode = toHs6(body.hsCode);
    if (!hsCode) return NextResponse.json({ error: "Invalid HS code" }, { status: 400 });

    const provider = getTradeProviders()[0];
    const result = await provider.fetchFlows({ hsCode, years: body.years, flow: body.flow });

    const persisted = await persistTradeFlows(result.flows, {
      dataSourceType: "API_FEED",
      sourceName: `UN Comtrade · HS ${hsCode}`,
      sourceUri: result.sourceUri,
      confidenceLevel: "MEDIUM",
      confidenceScore: 75,
      replaceSourceNames: Array.from(new Set(result.flows.map((flow) => flow.sourceName))),
      claimPrefix: `UN Comtrade ${String(result.conversion?.mode ?? "fetch")} on ${result.fetchedAt}:`,
      rawSnippet: JSON.stringify({
        conversion: result.conversion,
        warnings: result.warnings,
        firstFlow: result.flows[0] ?? null,
      }).slice(0, 8_000),
    });

    return NextResponse.json({
      provider: provider.id,
      fetchedAt: result.fetchedAt,
      warnings: result.warnings,
      conversion: result.conversion,
      saved: persisted.saved,
      hsCodes: persisted.hsCodes,
      totalValuePaise: persisted.totalValuePaise,
    });
  } catch (error) {
    return apiError(error);
  }
}
