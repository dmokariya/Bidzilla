import { computeCagrBp, shareBp } from "@/lib/math/engine";

/** Pure aggregation functions for HS-code trade intelligence. */

export interface TradeFlowInput {
  id?: string;
  hsCode: string;
  year: number;
  tradeType: string;
  partnerCountryIso: string;
  partnerCountryName?: string | null;
  valueInrPaise: bigint | number;
  quantity?: number | null;
  unit?: string | null;
  sourceName: string;
  sourceUri?: string | null;
  capturedAt?: Date | string;
}

export interface PartnerFlow {
  iso: string;
  name: string;
  valuePaise: number;
  shareBp: number;
}

export interface YearTotal {
  year: number;
  importPaise: number;
  exportPaise: number;
  netPaise: number;
}

export interface TradeAggregate {
  hsCode: string;
  years: number[];
  yearTotals: YearTotal[];
  latestImportPaise: number;
  latestExportPaise: number;
  importCagrBp: number | null;
  exportCagrBp: number | null;
  importDependencyBp: number;
  topSuppliers: PartnerFlow[];
  topDestinations: PartnerFlow[];
  unit: string | null;
  sources: string[];
  flowCount: number;
  lastCapturedAt: string | null;
  hasData: boolean;
}

function toNumber(value: bigint | number): number {
  return typeof value === "bigint" ? Number(value) : value;
}

export function aggregateTradeFlows(hsCode: string, flows: TradeFlowInput[]): TradeAggregate {
  const relevant = flows
    .filter((f) => f.hsCode === hsCode)
    .map((f) => ({ ...f, valuePaise: toNumber(f.valueInrPaise) }))
    .filter((f) => Number.isFinite(f.valuePaise));

  if (relevant.length === 0) {
    return {
      hsCode,
      years: [],
      yearTotals: [],
      latestImportPaise: 0,
      latestExportPaise: 0,
      importCagrBp: null,
      exportCagrBp: null,
      importDependencyBp: 0,
      topSuppliers: [],
      topDestinations: [],
      unit: null,
      sources: [],
      flowCount: 0,
      lastCapturedAt: null,
      hasData: false,
    };
  }

  // Multiple providers (Comtrade, DGCIS CSV) can describe the same
  // partner-year flow. Deduplicate deterministically: newest capture wins;
  // ties break on source name. This prevents double-counted import totals.
  const deduped = new Map<string, (typeof relevant)[number]>();
  for (const flow of relevant) {
    const key = `${flow.year}|${flow.tradeType}|${flow.partnerCountryIso}`;
    const existing = deduped.get(key);
    if (!existing) {
      deduped.set(key, flow);
      continue;
    }
    const flowTime = flow.capturedAt ? new Date(flow.capturedAt).getTime() : 0;
    const existingTime = existing.capturedAt ? new Date(existing.capturedAt).getTime() : 0;
    if (flowTime > existingTime || (flowTime === existingTime && flow.sourceName < existing.sourceName)) {
      deduped.set(key, flow);
    }
  }
  const uniqueFlows = Array.from(deduped.values());

  const years = Array.from(new Set(uniqueFlows.map((f) => f.year))).sort((a, b) => a - b);
  const yearTotals: YearTotal[] = years.map((year) => {
    const imports = uniqueFlows.filter((f) => f.year === year && f.tradeType === "IMPORT");
    const exports = uniqueFlows.filter((f) => f.year === year && f.tradeType === "EXPORT");
    const importPaise = imports.reduce((sum, f) => sum + f.valuePaise, 0);
    const exportPaise = exports.reduce((sum, f) => sum + f.valuePaise, 0);
    return { year, importPaise, exportPaise, netPaise: exportPaise - importPaise };
  });

  const latestYear = years[years.length - 1];
  const latest = yearTotals[yearTotals.length - 1];
  const latestImports = uniqueFlows.filter((f) => f.year === latestYear && f.tradeType === "IMPORT");
  const latestExports = uniqueFlows.filter((f) => f.year === latestYear && f.tradeType === "EXPORT");

  const partners = (rows: TradeFlowInput[], total: number): PartnerFlow[] => {
    const byPartner = new Map<string, { name: string; valuePaise: number }>();
    for (const row of rows) {
      const key = row.partnerCountryIso;
      const existing = byPartner.get(key);
      if (existing) existing.valuePaise += toNumber(row.valueInrPaise);
      else
        byPartner.set(key, {
          name: row.partnerCountryName ?? key,
          valuePaise: toNumber(row.valueInrPaise),
        });
    }
    return Array.from(byPartner.entries())
      .map(([iso, entry]) => ({
        iso,
        name: entry.name,
        valuePaise: entry.valuePaise,
        shareBp: shareBp(entry.valuePaise, total),
      }))
      .sort((a, b) => b.valuePaise - a.valuePaise || a.iso.localeCompare(b.iso));
  };

  const span = years.length > 1 ? years[years.length - 1] - years[0] : 0;
  const first = yearTotals[0];
  const importCagrBp = span > 0 ? computeCagrBp(first.importPaise, latest.importPaise, span) : null;
  const exportCagrBp = span > 0 ? computeCagrBp(first.exportPaise, latest.exportPaise, span) : null;

  const capturedDates = uniqueFlows
    .map((f) => (f.capturedAt ? new Date(f.capturedAt).getTime() : 0))
    .filter((t) => Number.isFinite(t) && t > 0);

  return {
    hsCode,
    years,
    yearTotals,
    latestImportPaise: latest.importPaise,
    latestExportPaise: latest.exportPaise,
    importCagrBp,
    exportCagrBp,
    importDependencyBp: shareBp(latest.importPaise, latest.importPaise + latest.exportPaise),
    topSuppliers: partners(latestImports, latest.importPaise).slice(0, 8),
    topDestinations: partners(latestExports, latest.exportPaise).slice(0, 8),
    unit: uniqueFlows.find((f) => f.unit)?.unit ?? null,
    sources: Array.from(new Set(uniqueFlows.map((f) => f.sourceName))),
    flowCount: uniqueFlows.length,
    lastCapturedAt: capturedDates.length ? new Date(Math.max(...capturedDates)).toISOString() : null,
    hasData: true,
  };
}
