import { NextResponse } from "next/server";
import { ComtradeProvider } from "@/lib/adapters/trade/comtrade";
import { persistTradeFlows } from "@/lib/services/trade";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const DEFAULT_HS = "901839,382200,901890,300490,902780,300215";
let running = false;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export async function POST() {
  if (running) {
    return NextResponse.json(
      { error: "A live sync is already running. Wait for the current cycle to finish." },
      { status: 409 },
    );
  }

  const hsCodes = Array.from(
    new Set(
      (process.env.LIVE_TRADE_HS_CODES ?? DEFAULT_HS)
        .split(",")
        .map((value) => value.replace(/[^\d]/g, "").slice(0, 6))
        .filter((value) => value.length >= 6),
    ),
  );
  if (hsCodes.length === 0) {
    return NextResponse.json({ error: "No valid HS codes configured." }, { status: 400 });
  }

  running = true;
  const provider = new ComtradeProvider();
  const warnings: string[] = [];
  const errors: string[] = [];
  const synced: Array<{ hsCode: string; rows: number }> = [];

  try {
    for (let index = 0; index < hsCodes.length; index += 1) {
      const hsCode = hsCodes[index];
      try {
        const result = await provider.fetchFlows({ hsCode, flow: "BOTH" });
        warnings.push(...result.warnings);
        if (result.flows.length === 0) {
          warnings.push(`HS ${hsCode}: no live rows returned; previous snapshot kept.`);
          continue;
        }
        const persisted = await persistTradeFlows(result.flows, {
          dataSourceType: "API_FEED",
          sourceName: `UN Comtrade · HS ${hsCode}`,
          sourceUri: result.sourceUri,
          confidenceLevel: "MEDIUM",
          confidenceScore: 65,
          claimPrefix: `Manual dashboard sync on ${result.fetchedAt}:`,
          rawSnippet: JSON.stringify({
            conversion: result.conversion,
            warnings: result.warnings,
            sample: result.flows[0],
          }).slice(0, 10_000),
          replaceSourceNames: Array.from(new Set(result.flows.map((flow) => flow.sourceName))),
        });
        synced.push({ hsCode, rows: persisted.saved });
      } catch (error) {
        errors.push(
          `HS ${hsCode}: ${error instanceof Error ? error.message : "unknown error"}`,
        );
      }
      if (index < hsCodes.length - 1) await sleep(1_000);
    }

    return NextResponse.json({
      ok: errors.length === 0,
      synced,
      totalRows: synced.reduce((sum, item) => sum + item.rows, 0),
      warnings: Array.from(new Set(warnings)).slice(0, 20),
      errors,
      finishedAt: new Date().toISOString(),
    });
  } finally {
    running = false;
  }
}
