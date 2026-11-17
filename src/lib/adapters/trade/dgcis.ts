/**
 * DGCIS (Directorate General of Commercial Intelligence & Statistics) bulk CSV
 * ingest. Accepts 8-digit Indian tariff rows and aggregates them to HS-6.
 *
 * Column contract (header aliases accepted):
 *   hs_code, year, trade_type, partner_country_iso, partner_country_name,
 *   value_inr | value_inr_paise, quantity, unit, source_name
 *
 * Values must be in INR (rupees or paise) — no implicit USD conversion.
 */

import type { NormalizedTradeFlow, TradeType } from "./types";
import { parseCsvRows } from "@/lib/csv";

export { parseCsvRows } from "@/lib/csv";

export interface DgcisParseError {
  line: number;
  message: string;
}

export interface DgcisParseResult {
  rows: NormalizedTradeFlow[];
  errors: DgcisParseError[];
  detectedColumns: Record<string, string | null>;
}

/* -------------------------------------------------------------------------- */
/* CSV tokenizer (RFC 4180: quotes, escaped quotes, CRLF, BOM)                 */
/* -------------------------------------------------------------------------- */

/* -------------------------------------------------------------------------- */
/* Parsing helpers                                                            */
/* -------------------------------------------------------------------------- */

function normalizeHeader(header: string): string {
  return header
    .trim()
    .toLowerCase()
    .replace(/^\uFEFF/, "")
    .replace(/[\s\-./]+/g, "_")
    .replace(/[^a-z0-9_]/g, "");
}

const ALIASES: Record<string, string[]> = {
  hs: ["hs_code", "hscode", "hs", "hs6", "hs8", "commodity_code", "itc_hs", "itc_hs_8digit", "tariff_code", "hs_code_8"],
  year: ["year", "ref_year", "data_year", "period"],
  tradeType: ["trade_type", "flow", "flow_type", "type", "trade_flow"],
  partnerIso: ["partner_country_iso", "country_iso", "partner_iso", "country_code", "partner_code"],
  partnerName: ["partner_country_name", "country_name", "partner_country", "country"],
  valuePaise: ["value_inr_paise", "value_paise"],
  valueRupees: ["value_inr", "value_rupees", "value"],
  quantity: ["quantity", "qty", "net_weight_kg", "net_wgt", "volume"],
  unit: ["unit", "qty_unit", "quantity_unit"],
  sourceName: ["source_name", "source", "source_label"],
};

function resolveColumns(headerRow: string[]): Record<string, number | null> {
  const normalized = headerRow.map(normalizeHeader);
  const resolved: Record<string, number | null> = {};
  for (const [key, aliases] of Object.entries(ALIASES)) {
    const index = normalized.findIndex((h) => aliases.includes(h));
    resolved[key] = index >= 0 ? index : null;
  }
  return resolved;
}

/** Exact decimal-string → integer paise. Rejects >2 fractional digits. */
export function parseMoneyToPaise(raw: string): number | null {
  const cleaned = raw.replace(/[₹,\s]/g, "").replace(/^\+/, "");
  if (!/^\d+(\.\d+)?$/.test(cleaned)) return null;
  const [whole, fraction = ""] = cleaned.split(".");
  if (fraction.length > 2) return null;
  const paise = Number(whole) * 100 + Number((fraction + "00").slice(0, 2));
  return Number.isSafeInteger(paise) ? paise : null;
}

function parseTradeType(raw: string): TradeType | null {
  const value = raw.trim().toLowerCase();
  if (["import", "imports", "m", "i", "in"].includes(value)) return "IMPORT";
  if (["export", "exports", "x", "e", "out"].includes(value)) return "EXPORT";
  return null;
}

function normalizeIso(raw: string): string | null {
  const value = raw.trim().toUpperCase();
  if (/^[A-Z]{2,3}$/.test(value)) return value;
  if (/^\d{1,3}$/.test(value)) return `UN${value}`;
  return null;
}

/* -------------------------------------------------------------------------- */
/* Public parser                                                              */
/* -------------------------------------------------------------------------- */

export function parseDgcisCsv(text: string): DgcisParseResult {
  const errors: DgcisParseError[] = [];
  const rows: NormalizedTradeFlow[] = [];

  const records = parseCsvRows(text);
  if (records.length === 0) {
    return {
      rows,
      errors: [{ line: 0, message: "CSV is empty." }],
      detectedColumns: {},
    };
  }

  const columns = resolveColumns(records[0]);
  const detectedColumns: Record<string, string | null> = {};
  for (const [key, index] of Object.entries(columns)) {
    detectedColumns[key] = index === null ? null : records[0][index] ?? null;
  }

  const missing = ["hs", "year", "tradeType", "partnerIso", "valueRupees"].filter(
    (key) => columns[key] === null && !(key === "valueRupees" && columns.valuePaise !== null),
  );
  if (missing.length > 0) {
    return {
      rows,
      errors: [
        {
          line: 1,
          message: `Missing required column(s): ${missing.join(", ")}. Found: ${records[0].join(", ")}`,
        },
      ],
      detectedColumns,
    };
  }

  const cell = (record: string[], key: string): string => {
    const index = columns[key];
    if (index === null || index === undefined) return "";
    return (record[index] ?? "").trim();
  };

  for (let i = 1; i < records.length; i += 1) {
    const line = i + 1;
    const record = records[i];

    const hsDigits = cell(record, "hs").replace(/[^\d]/g, "");
    if (hsDigits.length < 6 || hsDigits.length > 8) {
      errors.push({ line, message: `HS code must be 6–8 digits, got "${cell(record, "hs")}".` });
      continue;
    }
    const hsCode = hsDigits.slice(0, 6); // aggregate to HS-6

    const yearRaw = cell(record, "year");
    const year = Number(yearRaw);
    if (!Number.isInteger(year) || year < 1990 || year > 2100) {
      errors.push({ line, message: `Invalid year "${yearRaw}".` });
      continue;
    }

    const tradeType = parseTradeType(cell(record, "tradeType"));
    if (!tradeType) {
      errors.push({ line, message: `Invalid trade_type "${cell(record, "tradeType")}" (use IMPORT or EXPORT).` });
      continue;
    }

    const iso = normalizeIso(cell(record, "partnerIso"));
    if (!iso) {
      errors.push({ line, message: `Invalid partner_country_iso "${cell(record, "partnerIso")}".` });
      continue;
    }

    const valuePaiseRaw = columns.valuePaise !== null ? cell(record, "valuePaise") : "";
    let valueInrPaise: number | null = null;
    if (valuePaiseRaw) {
      if (!/^\d+$/.test(valuePaiseRaw)) {
        errors.push({ line, message: "value_inr_paise must be a whole number of paise." });
        continue;
      }
      valueInrPaise = Number(valuePaiseRaw);
    } else {
      valueInrPaise = parseMoneyToPaise(cell(record, "valueRupees"));
    }
    if (valueInrPaise === null || !Number.isSafeInteger(valueInrPaise) || valueInrPaise < 0) {
      errors.push({
        line,
        message: `Invalid value "${cell(record, columns.valuePaise !== null ? "valuePaise" : "valueRupees")}" — use INR with at most 2 decimals.`,
      });
      continue;
    }

    const quantityRaw = cell(record, "quantity").replace(/,/g, "");
    const quantity = quantityRaw === "" ? null : Number(quantityRaw);
    if (quantity !== null && (!Number.isFinite(quantity) || quantity < 0)) {
      errors.push({ line, message: `Invalid quantity "${quantityRaw}".` });
      continue;
    }

    const sourceName = cell(record, "sourceName") || "DGCIS CSV ingest";
    const unit = cell(record, "unit") || null;
    const partnerName = cell(record, "partnerName") || null;

    rows.push({
      hsCode,
      year,
      tradeType,
      partnerCountryIso: iso,
      partnerCountryName: partnerName,
      valueInrPaise,
      quantity,
      unit,
      sourceName,
      sourceUri: null,
      rawSnippet: record.join(" | ").slice(0, 1_000),
    });
  }

  return { rows, errors, detectedColumns };
}

export const DGCIS_CSV_TEMPLATE = `hs_code,year,trade_type,partner_country_iso,partner_country_name,value_inr,quantity,unit,source_name
90183990,2024,IMPORT,CN,China,25600000000,1910000,kg,DGCIS bulk download
90183990,2024,IMPORT,US,United States,8100000000,240000,kg,DGCIS bulk download
38220000,2024,IMPORT,DE,Germany,8600000000,88000,kg,DGCIS bulk download`;
