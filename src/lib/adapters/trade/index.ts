import { ComtradeProvider } from "./comtrade";
import type { TradeDataProvider } from "./types";

export * from "./types";
export * from "./dgcis";
export { ComtradeProvider };

export function getTradeProviders(): TradeDataProvider[] {
  return [new ComtradeProvider()];
}

export function getTradeProvider(id: string): TradeDataProvider | null {
  return getTradeProviders().find((provider) => provider.id === id) ?? null;
}
