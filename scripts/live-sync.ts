/**
 * BidZilla live sync worker.
 *
 * Fetches real, keyless UN Comtrade public-preview data for a configurable HS
 * watchlist, replaces the previous live snapshot for each HS code (discarding
 * stale/duplicate rows), and writes an evidence record per HS code.
 *
 * Run once:   npm run live:sync
 * Keep alive: npm run live:watch
 *
 * The public preview is intentionally rate-limited. The default interval is
 * 6 hours; do not lower it aggressively. A paid/free API key enables the full
 * authenticated adapter but this worker uses the same provider interface.
 */
import { PrismaClient } from "@prisma/client";
import { existsSync } from "node:fs";

const DEFAULT_HS_CODES = "901839,382200,901890,300490,902780,300215";
const DEFAULT_INTERVAL_MS = 6 * 60 * 60 * 1000;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function main() {
  if (existsSync(".env")) {
    process.loadEnvFile(".env");
  }

  const { ComtradeProvider } = await import("../src/lib/adapters/trade/comtrade");
  const { toHs6 } = await import("../src/lib/adapters/trade/types");

  const watch = process.argv.includes("--watch");
  const intervalMsRaw = Number(process.env.LIVE_SYNC_INTERVAL_MS ?? DEFAULT_INTERVAL_MS);
  const intervalMs =
    Number.isFinite(intervalMsRaw) && intervalMsRaw >= 15 * 60 * 1000
      ? intervalMsRaw
      : DEFAULT_INTERVAL_MS;

  const hsCodes = Array.from(
    new Set(
      (process.env.LIVE_TRADE_HS_CODES ?? DEFAULT_HS_CODES)
        .split(",")
        .map((value) => toHs6(value))
        .filter((value): value is string => Boolean(value && value.length >= 6)),
    ),
  );

  if (hsCodes.length === 0) {
    console.error("[live-sync] No valid HS codes configured.");
    process.exit(1);
  }

  const prisma = new PrismaClient();
  const provider = new ComtradeProvider();
  let timer: NodeJS.Timeout | null = null;
  let stopping = false;

  async function runOnce() {
    console.log(
      `[live-sync] cycle start ${new Date().toISOString()} · ${hsCodes.length} HS codes · mode=${
        process.env.UN_COMTRADE_API_KEY ? "authenticated" : "public-preview"
      }`,
    );

    for (let index = 0; index < hsCodes.length; index += 1) {
      const hsCode = hsCodes[index];
      try {
        const result = await provider.fetchFlows({ hsCode, flow: "BOTH" });

        if (result.flows.length === 0) {
          console.warn(`[live-sync] HS ${hsCode}: no rows returned; keeping previous snapshot.`);
          if (result.warnings.length) {
            for (const warning of result.warnings) console.warn(`[live-sync]   ${warning}`);
          }
          continue;
        }

        const unique = new Map<string, (typeof result.flows)[number]>();
        for (const flow of result.flows) {
          unique.set(
            `${flow.year}|${flow.tradeType}|${flow.partnerCountryIso}`,
            flow,
          );
        }
        const freshFlows = Array.from(unique.values());

        const deleted = await prisma.tradeFlow.deleteMany({
          where: {
            hsCode,
            sourceName: { startsWith: "UN Comtrade public preview" },
          },
        });

        const product = await prisma.product.findFirst({
          where: { hsCode },
          select: { id: true },
        });

        let inserted = 0;
        for (let i = 0; i < freshFlows.length; i += 200) {
          const chunk = freshFlows.slice(i, i + 200);
          const created = await prisma.tradeFlow.createMany({
            data: chunk.map((flow) => ({
              productId: product?.id ?? null,
              hsCode: flow.hsCode,
              year: flow.year,
              tradeType: flow.tradeType,
              partnerCountryIso: flow.partnerCountryIso,
              partnerCountryName: flow.partnerCountryName,
              valueInrPaise: BigInt(flow.valueInrPaise),
              quantity: flow.quantity,
              unit: flow.unit,
              sourceName: flow.sourceName,
              sourceUri: flow.sourceUri,
              capturedAt: new Date(),
            })),
          });
          inserted += created.count;
        }

        const years = Array.from(new Set(result.flows.map((flow) => flow.year))).sort((a, b) => a - b);
        await prisma.evidenceRecord.create({
          data: {
            claimText: `Live UN Comtrade ${String(result.conversion?.mode ?? "fetch")} snapshot for HS ${hsCode}: ${inserted} rows across ${years.join(
              ", ",
            )} (${result.flows.length} fetched, ${freshFlows.length} unique, ${deleted.count} previous rows discarded).`,
            dataSourceType: "API_FEED",
            sourceName: result.flows[0].sourceName,
            sourceUri: result.sourceUri,
            rawSnippet: JSON.stringify({
              conversion: result.conversion,
              warnings: result.warnings,
              fetchedAt: result.fetchedAt,
              sample: result.flows[0],
            }).slice(0, 10_000),
            confidenceLevel: "MEDIUM",
            confidenceScore: process.env.UN_COMTRADE_API_KEY ? 80 : 65,
          },
        });

        console.log(
          `[live-sync] HS ${hsCode}: +${inserted} rows · ${deleted.count} stale discarded · ${years.join(
            ",",
          )}`,
        );
        for (const warning of result.warnings) console.warn(`[live-sync]   ${warning}`);
      } catch (error) {
        console.error(
          `[live-sync] HS ${hsCode} failed: ${error instanceof Error ? error.message : String(error)}`,
        );
      }

      if (index < hsCodes.length - 1) await sleep(1_500);
    }

    console.log(`[live-sync] cycle complete ${new Date().toISOString()}`);
  }

  async function shutdown(signal: string) {
    if (stopping) return;
    stopping = true;
    console.log(`[live-sync] ${signal} received; stopping.`);
    if (timer) clearTimeout(timer);
    await prisma.$disconnect();
    process.exit(0);
  }

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));

  await runOnce();

  if (!watch) {
    await prisma.$disconnect();
    return;
  }

  const schedule = () => {
    if (stopping) return;
    console.log(
      `[live-sync] next cycle in ${Math.round(intervalMs / 60000)} minutes. Ctrl+C to stop.`,
    );
    timer = setTimeout(async () => {
      await runOnce();
      schedule();
    }, intervalMs);
  };
  schedule();
}

main().catch((error) => {
  console.error("[live-sync] fatal:", error);
  process.exit(1);
});
