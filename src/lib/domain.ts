/** Domain vocabulary shared by the database layer, API and UI. */

export const PIPELINE_STAGES = [
  "DISCOVERED",
  "RESEARCHING",
  "VALIDATING",
  "CONTACTING",
  "WON",
  "ARCHIVED",
] as const;

export type PipelineStage = (typeof PIPELINE_STAGES)[number];

export const STAGE_META: Record<
  PipelineStage,
  { label: string; short: string; accent: string; dot: string }
> = {
  DISCOVERED: { label: "Discovered", short: "DISC", accent: "text-terminal-blue", dot: "bg-terminal-blue" },
  RESEARCHING: { label: "Researching", short: "RSCH", accent: "text-terminal-violet", dot: "bg-terminal-violet" },
  VALIDATING: { label: "Validating", short: "VALD", accent: "text-terminal-amber", dot: "bg-terminal-amber" },
  CONTACTING: { label: "Contacting", short: "CONT", accent: "text-terminal-accent", dot: "bg-terminal-accent" },
  WON: { label: "Won", short: "WON", accent: "text-emerald-300", dot: "bg-emerald-300" },
  ARCHIVED: { label: "Archived", short: "ARCH", accent: "text-terminal-faint", dot: "bg-terminal-faint" },
};

export const OPPORTUNITY_TYPES = [
  "TENDER",
  "IMPORT_DISTRIBUTION",
  "DOMESTIC_SUPPLY",
  "EXPORT",
] as const;

export type OpportunityType = (typeof OPPORTUNITY_TYPES)[number];

export const OPPORTUNITY_TYPE_LABELS: Record<OpportunityType, string> = {
  TENDER: "Public tender",
  IMPORT_DISTRIBUTION: "Import / distribution",
  DOMESTIC_SUPPLY: "Domestic supply",
  EXPORT: "Export",
};

export const DATA_SOURCE_TYPES = [
  "API_FEED",
  "CSV_INGEST",
  "MANUAL",
  "DERIVED_CALCULATION",
  "TEST_FIXTURE",
] as const;

export type DataSourceType = (typeof DATA_SOURCE_TYPES)[number];

export const CONFIDENCE_LEVELS = ["HIGH", "MEDIUM", "LOW"] as const;
export type ConfidenceLevel = (typeof CONFIDENCE_LEVELS)[number];

export function isPipelineStage(value: unknown): value is PipelineStage {
  return typeof value === "string" && (PIPELINE_STAGES as readonly string[]).includes(value);
}

export function isOpportunityType(value: unknown): value is OpportunityType {
  return typeof value === "string" && (OPPORTUNITY_TYPES as readonly string[]).includes(value);
}

export function isDataSourceType(value: unknown): value is DataSourceType {
  return typeof value === "string" && (DATA_SOURCE_TYPES as readonly string[]).includes(value);
}

export function isConfidenceLevel(value: unknown): value is ConfidenceLevel {
  return typeof value === "string" && (CONFIDENCE_LEVELS as readonly string[]).includes(value);
}

export interface AdapterStatus {
  id: string;
  name: string;
  configured: boolean;
  /** Honest capability state: READY (full), LIMITED (preview/capped), MISSING. */
  state: "READY" | "LIMITED" | "MISSING";
  requiredEnv: string[];
  note: string;
}

/** Defensive numeric parser for env config. */
export function envNumber(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export function allowTestFixtures(): boolean {
  return (process.env.ALLOW_TEST_FIXTURES ?? "true").toLowerCase() !== "false";
}

/** Server-side adapter configuration status (rendered as honest capability badges). */
export function adapterStatuses(): AdapterStatus[] {
  return [
    {
      id: "comtrade",
      name: "UN Comtrade v1",
      configured: Boolean(process.env.UN_COMTRADE_API_KEY?.trim()) || (process.env.UN_COMTRADE_PUBLIC_PREVIEW ?? "true") !== "false",
      state: process.env.UN_COMTRADE_API_KEY?.trim()
        ? "READY"
        : (process.env.UN_COMTRADE_PUBLIC_PREVIEW ?? "true") !== "false"
          ? "LIMITED"
          : "MISSING",
      requiredEnv: ["UN_COMTRADE_API_KEY"],
      note: process.env.UN_COMTRADE_API_KEY?.trim()
        ? "Authenticated HS-6 bilateral flows."
        : "Keyless public preview is enabled (one period/call, capped import partners). Add a free key for full coverage.",
    },
    {
      id: "cppp",
      name: "CPPP eprocure feed",
      configured: Boolean(process.env.CPPP_RSS_URL?.trim()),
      state: process.env.CPPP_RSS_URL?.trim() ? "LIMITED" : "MISSING",
      requiredEnv: ["CPPP_RSS_URL"],
      note: "Accepts any authorised RSS/Atom/XML feed URL. CPPP retired its legacy RSS and its SPA API is encrypted/token-gated; verify your feed URL or paste saved XML.",
    },
    {
      id: "places",
      name: "Google Places (New)",
      configured: Boolean(process.env.GOOGLE_PLACES_API_KEY?.trim()),
      state: process.env.GOOGLE_PLACES_API_KEY?.trim() ? "READY" : "MISSING",
      requiredEnv: ["GOOGLE_PLACES_API_KEY"],
      note: "Buyer discovery by region and category. Billing-enabled key required.",
    },
    {
      id: "cse",
      name: "Google Custom Search",
      configured: Boolean(
        process.env.GOOGLE_CSE_API_KEY?.trim() && process.env.GOOGLE_CSE_ID?.trim(),
      ),
      state:
        process.env.GOOGLE_CSE_API_KEY?.trim() && process.env.GOOGLE_CSE_ID?.trim()
          ? "READY"
          : "MISSING",
      requiredEnv: ["GOOGLE_CSE_API_KEY", "GOOGLE_CSE_ID"],
      note: "Company website/catalog verification.",
    },
    {
      id: "pipeworx",
      name: "Pipeworx India Tenders",
      configured: (process.env.PIPEWORX_ENABLED ?? "true").toLowerCase() !== "false",
      state: (process.env.PIPEWORX_ENABLED ?? "true").toLowerCase() !== "false" ? "LIMITED" : "MISSING",
      requiredEnv: ["PIPEWORX_API_KEY (optional)"],
      note: "Keyless gateway over CPPP/GePNIC. ~50 calls/day anonymous; free account raises to 200. Unofficial aggregator; verify notices on the official portal.",
    },
    {
      id: "gujarat",
      name: "Gujarat / Vadodara portals",
      configured: true,
      state: "LIMITED",
      requiredEnv: [],
      note: "Official VMC full tender table + Gujarat nProcure public closing reports. nProcure public reports lack titles/EMD; coverage is the selected closing-date window.",
    },
    {
      id: "openstreetmap",
      name: "OpenStreetMap Overpass",
      configured: true,
      state: "LIMITED",
      requiredEnv: [],
      note: "Keyless crowd-sourced business listings via Nominatim + Overpass. Coverage is uneven; LOW confidence; search on demand only.",
    },
  ];
}
