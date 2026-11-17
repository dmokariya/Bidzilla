import type { Metadata } from "next";
import { prisma } from "@/lib/db";
import { getTradeAggregate, listTradeHsCodes } from "@/lib/queries";
import { adapterStatuses } from "@/lib/domain";
import { toHs6 } from "@/lib/adapters/trade";
import { TradeIntelligenceClient } from "./trade-client";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Trade Intelligence" };

export default async function TradeIntelligencePage({
  searchParams,
}: {
  searchParams: { hsCode?: string };
}) {
  const availableHsCodes = await listTradeHsCodes();
  const requested = searchParams.hsCode ? toHs6(searchParams.hsCode) : null;
  const hsCode = requested ?? availableHsCodes[0] ?? "901839";

  const [aggregate, product, comtradeStatus] = await Promise.all([
    getTradeAggregate(hsCode),
    prisma.product.findFirst({ where: { hsCode } }),
    Promise.resolve(adapterStatuses().find((s) => s.id === "comtrade") ?? null),
  ]);

  return (
    <TradeIntelligenceClient
      aggregate={aggregate}
      product={
        product
          ? {
              hsCode: product.hsCode,
              title: product.title,
              category: product.category,
              isImportDependent: product.isImportDependent,
              typicalMarginBp: product.typicalMarginBp,
              domesticConsumptionTrend: product.domesticConsumptionTrend,
            }
          : null
      }
      availableHsCodes={availableHsCodes}
      comtradeConfigured={comtradeStatus?.configured ?? false}
      comtradeKeyed={Boolean(process.env.UN_COMTRADE_API_KEY?.trim())}
      comtradeNote={comtradeStatus?.note ?? ""}
      fxRate={process.env.TRADE_FX_USD_INR ?? "88.50"}
      reporterCode={process.env.UN_COMTRADE_REPORTER_CODE ?? "699"}
    />
  );
}
