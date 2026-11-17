import { parseCsvRows } from "@/lib/csv";

export interface ParsedCompanyRow {
  legalName: string;
  tradeName: string | null;
  gstin: string | null;
  cin: string | null;
  city: string | null;
  state: string | null;
  website: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  businessType: string | null;
  employeeEstimate: string | null;
  annualTurnoverBand: string | null;
  isBuyer: boolean;
  isSupplier: boolean;
  source: string;
  sourceUri: string | null;
  notes: string | null;
  rawSnippet: string;
}

export interface CompanyCsvError {
  line: number;
  message: string;
}

export function parseCompanyCsv(text: string): {
  rows: ParsedCompanyRow[];
  errors: CompanyCsvError[];
  detectedColumns: Record<string, string | null>;
} {
  const records = parseCsvRows(text);
  if (records.length === 0) {
    return { rows: [], errors: [{ line: 0, message: "CSV is empty." }], detectedColumns: {} };
  }
  const normalize = (header: string) =>
    header.trim().toLowerCase().replace(/^\uFEFF/, "").replace(/[\s\-./]+/g, "_").replace(/[^a-z0-9_]/g, "");
  const header = records[0].map(normalize);
  const aliases: Record<string, string[]> = {
    legalName: ["legal_name", "company_name", "name"],
    tradeName: ["trade_name", "trading_name"],
    gstin: ["gstin", "gst"],
    cin: ["cin"],
    city: ["city"],
    state: ["state"],
    website: ["website", "url"],
    phone: ["phone", "mobile", "telephone"],
    email: ["email"],
    address: ["address"],
    businessType: ["business_type", "type"],
    employeeEstimate: ["employee_estimate", "employees", "size"],
    turnover: ["annual_turnover_band", "turnover", "turnover_band"],
    isBuyer: ["is_buyer", "buyer"],
    isSupplier: ["is_supplier", "supplier"],
    source: ["source", "source_name"],
    sourceUri: ["source_uri", "source_url"],
    notes: ["notes", "remarks"],
  };
  const cols: Record<string, number | null> = {};
  for (const [key, list] of Object.entries(aliases)) {
    const index = header.findIndex((h) => list.includes(h));
    cols[key] = index >= 0 ? index : null;
  }
  const detectedColumns: Record<string, string | null> = {};
  for (const [key, index] of Object.entries(cols)) {
    detectedColumns[key] = index === null ? null : records[0][index] ?? null;
  }
  if (cols.legalName === null) {
    return {
      rows: [],
      errors: [{ line: 1, message: "Missing required column: legal_name" }],
      detectedColumns,
    };
  }

  const rows: ParsedCompanyRow[] = [];
  const errors: CompanyCsvError[] = [];
  const cell = (record: string[], key: string) => {
    const index = cols[key];
    return index === null || index === undefined ? "" : (record[index] ?? "").trim();
  };
  const bool = (value: string, fallback: boolean) => {
    if (!value) return fallback;
    return ["true", "yes", "y", "1"].includes(value.toLowerCase());
  };

  for (let i = 1; i < records.length; i += 1) {
    const line = i + 1;
    const record = records[i];
    const legalName = cell(record, "legalName");
    if (legalName.length < 2) {
      errors.push({ line, message: "legal_name is required." });
      continue;
    }
    const gstin = cell(record, "gstin");
    if (gstin && !/^[0-9A-Z]{15}$/i.test(gstin)) {
      errors.push({ line, message: `GSTIN looks invalid: "${gstin}" (expected 15 characters).` });
      continue;
    }
    rows.push({
      legalName: legalName.slice(0, 300),
      tradeName: cell(record, "tradeName") || null,
      gstin: gstin.toUpperCase() || null,
      cin: cell(record, "cin") || null,
      city: cell(record, "city") || null,
      state: cell(record, "state") || null,
      website: cell(record, "website") || null,
      phone: cell(record, "phone") || null,
      email: cell(record, "email") || null,
      address: cell(record, "address") || null,
      businessType: cell(record, "businessType") || null,
      employeeEstimate: cell(record, "employeeEstimate") || null,
      annualTurnoverBand: cell(record, "turnover") || null,
      isBuyer: bool(cell(record, "isBuyer"), true),
      isSupplier: bool(cell(record, "isSupplier"), false),
      source: cell(record, "source") || "CSV_IMPORT",
      sourceUri: cell(record, "sourceUri") || null,
      notes: cell(record, "notes") || null,
      rawSnippet: record.join(" | ").slice(0, 1_000),
    });
  }

  return { rows, errors, detectedColumns };
}

export const COMPANY_CSV_TEMPLATE = `legal_name,trade_name,gstin,city,state,website,phone,business_type,is_buyer,is_supplier,source,source_uri
Example Medical Distributors Pvt Ltd,Example Medical,,Ahmedabad,Gujarat,https://example.com,,DISTRIBUTOR,yes,no,CSV_IMPORT,
Example Surgical Supplies LLP,,,Pune,Maharashtra,,,DISTRIBUTOR,yes,no,CSV_IMPORT,`;
