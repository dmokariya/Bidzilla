/** Provider-agnostic contract for HS-code trade data. */

export type TradeType = "IMPORT" | "EXPORT";

export interface TradeQuery {
  /** HS code, 2–8 digits (dots/spaces tolerated). */
  hsCode: string;
  /** Calendar years to request. Defaults to the last three completed years. */
  years?: number[];
  /** Defaults to BOTH. */
  flow?: "IMPORT" | "EXPORT" | "BOTH";
  reporterCode?: string;
}

export interface NormalizedTradeFlow {
  hsCode: string;
  year: number;
  tradeType: TradeType;
  partnerCountryIso: string;
  partnerCountryName: string | null;
  valueInrPaise: number;
  quantity: number | null;
  unit: string | null;
  sourceName: string;
  sourceUri: string | null;
  /** Raw provider record for the evidence audit trail. */
  rawSnippet: string;
}

export interface TradeProviderResult {
  providerId: string;
  fetchedAt: string;
  flows: NormalizedTradeFlow[];
  warnings: string[];
  sourceUri: string;
  /** Conversion assumptions (e.g. USD→INR rate) that materially affect values. */
  conversion: Record<string, string> | null;
}

export interface TradeDataProvider {
  readonly id: string;
  readonly label: string;
  readonly requiredEnv: string[];
  isConfigured(): boolean;
  fetchFlows(query: TradeQuery): Promise<TradeProviderResult>;
}

export { AdapterError, AdapterNotConfiguredError } from "@/lib/adapters/errors";

/** 9018.39 / 9018 39 / 90183999 -> 901839 (HS-6), or null if invalid. */
export function toHs6(raw: string): string | null {
  const digits = raw.replace(/[^\d]/g, "");
  if (digits.length < 4) return null;
  if (digits.length >= 6) return digits.slice(0, 6);
  // 4-digit heading: keep as-is; callers must treat as heading-level only.
  return digits;
}

export function lastCompletedYears(count = 3, now = new Date()): number[] {
  const year = now.getUTCFullYear();
  return Array.from({ length: count }, (_, i) => year - 1 - (count - 1 - i));
}
