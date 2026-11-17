/**
 * UN Comtrade v1 adapter.
 *
 * Two modes:
 *  1. AUTHENTICATED — `UN_COMTRADE_API_KEY` set, full `/data/v1/get` endpoint,
 *     multiple years and explicit partner list in one call.
 *  2. PUBLIC PREVIEW — no key. Comtrade's documented keyless preview endpoint
 *     (`/public/v1/preview`) is used. It is real official data but capped:
 *     one period per call, descriptions stripped, and the import flow is
 *     limited (observed: 50 partner rows). Capped results are labelled as such.
 *
 * USD values are converted with the explicitly configured FX rate and every
 * fetch is cited in evidence_records. No values are invented.
 */

import { envNumber } from "@/lib/domain";
import {
  AdapterError,
  AdapterNotConfiguredError,
  lastCompletedYears,
  toHs6,
  type NormalizedTradeFlow,
  type TradeDataProvider,
  type TradeProviderResult,
  type TradeQuery,
  type TradeType,
} from "./types";

/** UN M49 numeric partner codes -> ISO alpha-2. Extend as needed. */
const M49_TO_ISO2: Record<string, string> = {
  "4": "AF", "8": "AL", "12": "DZ", "24": "AO", "32": "AR", "36": "AU", "40": "AT",
  "50": "BD", "56": "BE", "64": "BT", "68": "BO", "76": "BR", "100": "BG", "104": "MM",
  "116": "KH", "120": "CM", "124": "CA", "144": "LK", "152": "CL", "156": "CN", "158": "TW",
  "170": "CO", "178": "CG", "180": "CD", "188": "CR", "191": "HR", "196": "CY", "203": "CZ",
  "208": "DK", "214": "DO", "218": "EC", "818": "EG", "231": "ET", "233": "EE", "246": "FI",
  "250": "FR", "268": "GE", "276": "DE", "288": "GH", "300": "GR", "320": "GT", "344": "HK",
  "348": "HU", "352": "IS", "356": "IN", "360": "ID", "364": "IR", "368": "IQ", "372": "IE",
  "376": "IL", "380": "IT", "384": "CI", "392": "JP", "398": "KZ", "400": "JO", "404": "KE",
  "408": "KP", "410": "KR", "414": "KW", "418": "LA", "422": "LB", "428": "LV", "440": "LT",
  "442": "LU", "458": "MY", "466": "ML", "470": "MT", "480": "MU", "484": "MX", "496": "MN",
  "504": "MA", "508": "MZ", "512": "OM", "516": "NA", "524": "NP", "528": "NL", "554": "NZ",
  "558": "NI", "566": "NG", "578": "NO", "586": "PK", "591": "PA", "598": "PG", "600": "PY",
  "604": "PE", "608": "PH", "616": "PL", "620": "PT", "634": "QA", "642": "RO", "643": "RU",
  "682": "SA", "686": "SN", "688": "RS", "702": "SG", "703": "SK", "704": "VN", "705": "SI",
  "710": "ZA", "716": "ZW", "724": "ES", "752": "SE", "756": "CH", "760": "SY", "764": "TH",
  "780": "TT", "784": "AE", "788": "TN", "792": "TR", "800": "UG", "804": "UA", "807": "MK",
  "826": "GB", "834": "TZ", "840": "US", "858": "UY", "860": "UZ", "862": "VE",
  "887": "YE", "894": "ZM",
};

const PARTNER_CODES = Object.keys(M49_TO_ISO2)
  .filter((code) => code !== "0")
  .join(",");

const PARTNER_REFERENCE_URL =
  "https://comtradeapi.un.org/files/v1/app/reference/partnerAreas.json";

interface PartnerRef {
  iso: string;
  name: string;
}

let partnerRefCache: Map<number, PartnerRef> | null = null;
let partnerRefPromise: Promise<Map<number, PartnerRef>> | null = null;

/**
 * UN Comtrade uses its own partner codes (e.g. 842 = USA, 757 = Switzerland).
 * Load the official reference once per process; fall back to the static map.
 */
async function loadPartnerRefs(): Promise<Map<number, PartnerRef>> {
  if (partnerRefCache) return partnerRefCache;
  if (partnerRefPromise) return partnerRefPromise;

  partnerRefPromise = (async () => {
    const fallback = new Map<number, PartnerRef>();
    for (const [code, iso] of Object.entries(M49_TO_ISO2)) {
      fallback.set(Number(code), { iso, name: countryName(iso, null) });
    }
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 15_000);
      const response = await fetch(PARTNER_REFERENCE_URL, {
        signal: controller.signal,
        cache: "no-store",
      });
      clearTimeout(timeout);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const payload = (await response.json()) as {
        results?: Array<{
          PartnerCode?: number;
          PartnerDesc?: string;
          PartnerCodeIsoAlpha2?: string | null;
        }>;
      };
      const map = new Map<number, PartnerRef>();
      for (const row of payload.results ?? []) {
        if (typeof row.PartnerCode !== "number") continue;
        const iso = row.PartnerCodeIsoAlpha2?.trim() || `X${row.PartnerCode}`;
        map.set(row.PartnerCode, {
          iso,
          name: row.PartnerDesc?.trim() || countryName(iso, null),
        });
      }
      if (map.size > 0) {
        partnerRefCache = map;
        return map;
      }
    } catch {
      // Fall through to the static map; no fabricated partner names.
    }
    partnerRefCache = fallback;
    return fallback;
  })();

  return partnerRefPromise;
}

const regionNames = new Intl.DisplayNames(["en"], { type: "region" });

function countryName(iso: string, fallback: string | null | undefined): string {
  if (fallback) return fallback;
  if (/^[A-Z]{2}$/.test(iso)) {
    try {
      return regionNames.of(iso) ?? iso;
    } catch {
      return iso;
    }
  }
  return iso;
}

interface ComtradeRow {
  refYear?: number;
  period?: number | string;
  flowCode?: string;
  partnerCode?: number;
  partnerDesc?: string;
  cmdCode?: string;
  primaryValue?: number;
  netWgt?: number | null;
  qty?: number | null;
  qtyUnitAbbr?: string | null;
  partner2Code?: number;
  customsCode?: string;
  motCode?: number;
}

interface FetchPayload {
  data?: unknown;
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export class ComtradeProvider implements TradeDataProvider {
  readonly id = "un-comtrade";
  readonly label = "UN Comtrade v1";
  readonly requiredEnv = ["UN_COMTRADE_API_KEY"];

  private previewEnabled(): boolean {
    return (process.env.UN_COMTRADE_PUBLIC_PREVIEW ?? "true").toLowerCase() !== "false";
  }

  isConfigured(): boolean {
    return Boolean(process.env.UN_COMTRADE_API_KEY?.trim()) || this.previewEnabled();
  }

  async fetchFlows(query: TradeQuery): Promise<TradeProviderResult> {
    const apiKey = process.env.UN_COMTRADE_API_KEY?.trim();
    const preview = !apiKey && this.previewEnabled();

    if (!apiKey && !preview) {
      throw new AdapterNotConfiguredError(this.id, this.label, this.requiredEnv);
    }

    const hs6 = toHs6(query.hsCode);
    if (!hs6 || hs6.length < 6) {
      throw new AdapterError(this.id, "UN Comtrade requires an HS code of at least 6 digits.");
    }

    const baseUrl = (process.env.UN_COMTRADE_BASE_URL ?? "https://comtradeapi.un.org").replace(/\/$/, "");
    const reporter = query.reporterCode ?? process.env.UN_COMTRADE_REPORTER_CODE ?? "699";
    const years = query.years?.length ? query.years : lastCompletedYears(3);
    const flowCode = query.flow === "IMPORT" ? "M" : query.flow === "EXPORT" ? "X" : "M,X";
    const fxRate = envNumber(process.env.TRADE_FX_USD_INR, 88.5);

    const warnings: string[] = [];
    const rows: ComtradeRow[] = [];
    let sourceUri = "";
    let mode: "authenticated" | "public-preview" = "authenticated";
    const partnerRefs = await loadPartnerRefs();

    if (apiKey) {
      const url = new URL(`${baseUrl}/data/v1/get/C/A/HS`);
      url.searchParams.set("reporterCode", reporter);
      url.searchParams.set("period", years.join(","));
      url.searchParams.set("cmdCode", hs6);
      url.searchParams.set("flowCode", flowCode);
      url.searchParams.set("includeDesc", "true");
      url.searchParams.set("maxRecords", "1000");
      const referenceCodes = Array.from(partnerRefs.keys())
        .filter((code) => code !== 0)
        .join(",");
      url.searchParams.set("partnerCode", referenceCodes || PARTNER_CODES);

      sourceUri = url.toString();
      const payload = await this.request<FetchPayload>(url, apiKey);
      const data = extractRows(payload);
      if (data === null) {
        throw new AdapterError(this.id, "Unexpected UN Comtrade response shape (missing data array).");
      }
      rows.push(...data);
    } else {
      mode = "public-preview";
      for (let index = 0; index < years.length; index += 1) {
        if (index > 0) await sleep(1_300); // preview rate limit: 1 call/sec, be conservative
        const year = years[index];
        const url = new URL(`${baseUrl}/public/v1/preview/C/A/HS`);
        url.searchParams.set("reporterCode", reporter);
        url.searchParams.set("period", String(year));
        url.searchParams.set("cmdCode", hs6);
        url.searchParams.set("flowCode", flowCode);
        sourceUri = url.toString();

        const payload = await this.request<FetchPayload>(url, null);
        const data = extractRows(payload);
        if (data === null) {
          throw new AdapterError(
            this.id,
            "Unexpected UN Comtrade preview response shape (missing data array).",
          );
        }
        rows.push(...data);
      }
      warnings.push(
        "UN Comtrade public preview (keyless): one period per request, descriptions stripped, and the import flow is capped by the preview API (observed 50 partner rows). Add a free UN_COMTRADE_API_KEY for full coverage.",
      );
    }

    const flows: NormalizedTradeFlow[] = [];
    let skippedWorld = 0;
    let skippedInvalid = 0;

    for (const row of rows) {
      if (row.partnerCode === 0) {
        skippedWorld += 1;
        continue;
      }
      if (row.partner2Code && row.partner2Code !== 0) {
        skippedInvalid += 1;
        continue;
      }
      if (row.customsCode && row.customsCode !== "C00") {
        skippedInvalid += 1;
        continue;
      }
      if (row.motCode && row.motCode !== 0) {
        skippedInvalid += 1;
        continue;
      }

      const year = Number(row.refYear ?? row.period);
      const valueUsd = Number(row.primaryValue);
      const partnerCode = String(row.partnerCode ?? "");
      const reference = partnerRefs.get(Number(partnerCode));
      const iso = reference?.iso ?? M49_TO_ISO2[partnerCode] ?? `UN${partnerCode}`;
      const tradeType: TradeType | null =
        row.flowCode === "M" ? "IMPORT" : row.flowCode === "X" ? "EXPORT" : null;

      if (!Number.isInteger(year) || !Number.isFinite(valueUsd) || !tradeType || !partnerCode) {
        skippedInvalid += 1;
        continue;
      }

      const valueInrPaise = Math.round(valueUsd * fxRate * 100);
      if (!Number.isSafeInteger(valueInrPaise) || valueInrPaise < 0) {
        skippedInvalid += 1;
        continue;
      }

      const quantity = row.netWgt ?? row.qty ?? null;
      flows.push({
        hsCode: hs6,
        year,
        tradeType,
        partnerCountryIso: iso,
        partnerCountryName: /^[A-Z]{2}$/.test(iso)
          ? countryName(iso, null)
          : reference?.name ?? iso,
        valueInrPaise,
        quantity: typeof quantity === "number" && Number.isFinite(quantity) ? quantity : null,
        unit: row.netWgt != null ? "kg" : row.qtyUnitAbbr ?? null,
        sourceName:
          mode === "authenticated"
            ? `UN Comtrade v1 · reporter ${reporter} · HS ${hs6}`
            : `UN Comtrade public preview · reporter ${reporter} · HS ${hs6}`,
        sourceUri,
        rawSnippet: JSON.stringify(row).slice(0, 4_000),
      });
    }

    if (skippedWorld > 0) warnings.push(`${skippedWorld} World-aggregate rows ignored to avoid double counting.`);
    if (skippedInvalid > 0) warnings.push(`${skippedInvalid} rows skipped (non-standard breakdown or invalid values).`);
    if (mode === "authenticated") {
      warnings.push(
        "Partner breakdown is limited to the UN M49 countries mapped in this adapter (major trading partners); unmapped partners are excluded.",
      );
    }
    if (flows.length === 0) {
      warnings.push(
        "Comtrade returned no bilateral rows for this HS code/period. The code may be unused, restricted, or unavailable in preview mode.",
      );
    }

    return {
      providerId: this.id,
      fetchedAt: new Date().toISOString(),
      flows,
      warnings,
      sourceUri,
      conversion: {
        mode,
        "USD→INR reference rate": String(fxRate),
        reporterCode: reporter,
        period: years.join(","),
        note: "Macro conversion uses the configured reference rate; it is not a transaction rate.",
      },
    };
  }

  private async request<T>(url: URL, apiKey: string | null): Promise<T> {
    const headers: Record<string, string> = { Accept: "application/json" };
    if (apiKey) headers["Ocp-Apim-Subscription-Key"] = apiKey;

    for (let attempt = 0; attempt < 2; attempt += 1) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 30_000);
      try {
        const response = await fetch(url, {
          headers,
          signal: controller.signal,
          cache: "no-store",
        });
        const text = await response.text();
        if (response.status === 429 && attempt === 0) {
          await sleep(2_500);
          continue;
        }
        if (!response.ok) {
          throw new AdapterError(
            this.id,
            `UN Comtrade responded HTTP ${response.status}: ${text.slice(0, 280)}`,
          );
        }
        try {
          return JSON.parse(text) as T;
        } catch {
          throw new AdapterError(this.id, "UN Comtrade returned a non-JSON response.");
        }
      } catch (error) {
        if (error instanceof AdapterError) throw error;
        if (error instanceof Error && error.name === "AbortError") {
          throw new AdapterError(this.id, "UN Comtrade request timed out after 30s.");
        }
        throw new AdapterError(
          this.id,
          `UN Comtrade request failed: ${error instanceof Error ? error.message : "unknown error"}`,
        );
      } finally {
        clearTimeout(timeout);
      }
    }

    throw new AdapterError(this.id, "UN Comtrade request failed after retry.");
  }
}

function extractRows(payload: unknown): ComtradeRow[] | null {
  if (!payload || typeof payload !== "object") return null;
  const data = (payload as { data?: unknown }).data;
  if (!Array.isArray(data)) return null;
  return data.filter((row): row is ComtradeRow => Boolean(row) && typeof row === "object");
}
