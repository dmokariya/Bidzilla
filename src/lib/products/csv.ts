import { parseCsvRows } from "@/lib/csv";

/** Product-master CSV parser. HS codes are normalised to HS-6 for trade matching. */

export interface ParsedProductRow {
  hsCode: string;
  title: string;
  category: string;
  description: string | null;
  unit: string;
  isImportDependent: boolean;
  typicalMarginBp: number;
  domesticConsumptionTrend: string;
  rawSnippet: string;
}

export interface ProductCsvError {
  line: number;
  message: string;
}

export interface ProductCsvResult {
  rows: ParsedProductRow[];
  errors: ProductCsvError[];
  detectedColumns: Record<string, string | null>;
}

function normalizeHeader(header: string): string {
  return header
    .trim()
    .toLowerCase()
    .replace(/^\uFEFF/, "")
    .replace(/[\s\-./]+/g, "_")
    .replace(/[^a-z0-9_]/g, "");
}

const ALIASES: Record<string, string[]> = {
  hs: ["hs_code", "hscode", "hs", "hs6", "hs_code_6", "tariff_code"],
  title: ["title", "product_title", "product", "name"],
  category: ["category", "product_category", "segment"],
  description: ["description", "details", "notes"],
  unit: ["unit", "uom"],
  margin: ["typical_margin_pct", "typical_margin", "margin_pct", "margin"],
  importDependent: ["is_import_dependent", "import_dependent", "import_dep"],
  trend: ["domestic_consumption_trend", "consumption_trend", "trend"],
};

function columns(header: string[]): Record<string, number | null> {
  const normalized = header.map(normalizeHeader);
  const result: Record<string, number | null> = {};
  for (const [key, aliases] of Object.entries(ALIASES)) {
    const index = normalized.findIndex((h) => aliases.includes(h));
    result[key] = index >= 0 ? index : null;
  }
  return result;
}

function boolCell(value: string): boolean {
  return ["true", "yes", "y", "1", "import", "imported"].includes(value.trim().toLowerCase());
}

const TRENDS = new Set(["GROWING", "STABLE", "DECLINING", "UNKNOWN"]);

export function parseProductCsv(text: string): ProductCsvResult {
  const records = parseCsvRows(text);
  const errors: ProductCsvError[] = [];
  const rows: ParsedProductRow[] = [];

  if (records.length === 0) {
    return { rows, errors: [{ line: 0, message: "CSV is empty." }], detectedColumns: {} };
  }

  const cols = columns(records[0]);
  const detectedColumns: Record<string, string | null> = {};
  for (const [key, index] of Object.entries(cols)) {
    detectedColumns[key] = index === null ? null : records[0][index] ?? null;
  }

  const missing = ["hs", "title", "category"].filter((key) => cols[key] === null);
  if (missing.length) {
    return {
      rows,
      errors: [{ line: 1, message: `Missing required column(s): ${missing.join(", ")}` }],
      detectedColumns,
    };
  }

  const cell = (record: string[], key: string): string => {
    const index = cols[key];
    return index === null || index === undefined ? "" : (record[index] ?? "").trim();
  };

  for (let i = 1; i < records.length; i += 1) {
    const line = i + 1;
    const record = records[i];
    const hsDigits = cell(record, "hs").replace(/[^\d]/g, "");
    if (hsDigits.length < 6 || hsDigits.length > 8) {
      errors.push({ line, message: `HS code must be 6–8 digits, got "${cell(record, "hs")}".` });
      continue;
    }
    const hsCode = hsDigits.slice(0, 6);
    const title = cell(record, "title");
    const category = cell(record, "category");
    if (title.length < 2) {
      errors.push({ line, message: "title is required." });
      continue;
    }
    if (category.length < 2) {
      errors.push({ line, message: "category is required." });
      continue;
    }

    const marginRaw = cell(record, "margin").replace(/[%\s]/g, "");
    const marginValue = marginRaw === "" ? 0 : Number(marginRaw);
    if (!Number.isFinite(marginValue) || marginValue < 0 || marginValue > 100) {
      errors.push({ line, message: `typical_margin_pct must be 0–100, got "${cell(record, "margin")}".` });
      continue;
    }
    const trendRaw = cell(record, "trend").toUpperCase() || "UNKNOWN";
    if (!TRENDS.has(trendRaw)) {
      errors.push({ line, message: `Invalid trend "${trendRaw}" (GROWING/STABLE/DECLINING/UNKNOWN).` });
      continue;
    }

    rows.push({
      hsCode,
      title: title.slice(0, 500),
      category: category.slice(0, 200),
      description: cell(record, "description").slice(0, 5_000) || null,
      unit: cell(record, "unit").slice(0, 40) || "unit",
      isImportDependent: boolCell(cell(record, "importDependent")),
      typicalMarginBp: Math.round(marginValue * 100),
      domesticConsumptionTrend: trendRaw,
      rawSnippet: record.join(" | ").slice(0, 1_000),
    });
  }

  return { rows, errors, detectedColumns };
}

export const PRODUCT_CSV_TEMPLATE = `hs_code,title,category,typical_margin_pct,is_import_dependent,unit,description,domestic_consumption_trend
901839,Needles, catheters, cannulae & IV infusion equipment,Medical devices,23,yes,unit,HS 9018.39,GROWING
382200,Diagnostic & laboratory reagents,Diagnostics,32,yes,kit,HS 3822.00,GROWING`;
