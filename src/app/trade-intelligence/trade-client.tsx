"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowRight,
  Building2,
  CloudDownload,
  Database,
  FileSpreadsheet,
  Globe2,
  Info,
  Loader2,
  Search,
  ShieldAlert,
  TrendingDown,
  TrendingUp,
  Upload,
} from "lucide-react";
import type { TradeAggregate } from "@/lib/analytics/trade";
import {
  formatINR,
  formatINRCompact,
  formatPctBp,
  formatPctBpPlain,
  formatQuantity,
  formatDateTime,
  cn,
} from "@/lib/format";
import {
  Badge,
  EmptyState,
  MetricRow,
  Notice,
  PageHeader,
  Panel,
  SectionLabel,
  SourceTag,
} from "@/components/ui";
import { DGCIS_CSV_TEMPLATE } from "@/lib/adapters/trade";

interface ProductInfo {
  hsCode: string;
  title: string;
  category: string;
  isImportDependent: boolean;
  typicalMarginBp: number;
  domesticConsumptionTrend: string | null;
}

export function TradeIntelligenceClient({
  aggregate,
  product,
  availableHsCodes,
  comtradeConfigured,
  comtradeKeyed,
  comtradeNote,
  fxRate,
  reporterCode,
}: {
  aggregate: TradeAggregate;
  product: ProductInfo | null;
  availableHsCodes: string[];
  comtradeConfigured: boolean;
  comtradeKeyed: boolean;
  comtradeNote: string;
  fxRate: string;
  reporterCode: string;
}) {
  const router = useRouter();
  const [query, setQuery] = useState(aggregate.hsCode);
  const [fetching, setFetching] = useState(false);
  const [fetchResult, setFetchResult] = useState<{
    tone: "accent" | "danger" | "amber";
    title: string;
    lines: string[];
  } | null>(null);
  const [csv, setCsv] = useState("");
  const [ingesting, setIngesting] = useState(false);
  const [ingestResult, setIngestResult] = useState<{
    tone: "accent" | "danger" | "amber";
    title: string;
    lines: string[];
  } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const latestYear = aggregate.years.at(-1) ?? null;
  const hasImportRows = aggregate.yearTotals.some((year) => year.importPaise > 0);
  const hasExportRows = aggregate.yearTotals.some((year) => year.exportPaise > 0);
  const highDependency =
    aggregate.hasData && aggregate.importDependencyBp >= 6_000 && (aggregate.importCagrBp ?? 0) > 0;

  async function fetchLive() {
    setFetching(true);
    setFetchResult(null);
    try {
      const response = await fetch("/api/trade/fetch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ hsCode: aggregate.hsCode, flow: "BOTH" }),
      });
      const payload = (await response.json()) as {
        error?: string;
        saved?: number;
        warnings?: string[];
        conversion?: Record<string, string>;
        missingEnv?: string[];
      };
      if (!response.ok) {
        throw new Error(
          payload.error ??
            `Fetch failed (HTTP ${response.status})${payload.missingEnv ? ` — set ${payload.missingEnv.join(", ")}` : ""}`,
        );
      }
      setFetchResult({
        tone: "accent",
        title: `Fetched ${payload.saved ?? 0} rows from UN Comtrade`,
        lines: [
          ...(payload.warnings ?? []),
          ...(payload.conversion
            ? [`FX assumption: 1 USD = ₹${payload.conversion["USD→INR reference rate"] ?? fxRate}`]
            : []),
          "Values converted at the configured reference rate and stored as integer paise.",
        ],
      });
      router.refresh();
    } catch (error) {
      setFetchResult({
        tone: "danger",
        title: "Live fetch failed",
        lines: [error instanceof Error ? error.message : "Unknown error"],
      });
    } finally {
      setFetching(false);
    }
  }

  async function ingestCsv() {
    setIngesting(true);
    setIngestResult(null);
    try {
      const response = await fetch("/api/trade/ingest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ csv }),
      });
      const payload = (await response.json()) as {
        error?: string;
        saved?: number;
        validRows?: number;
        rejectedRows?: number;
        issues?: Array<{ line: number; message: string }>;
        hsCodes?: string[];
      };
      if (!response.ok) {
        throw new Error(
          `${payload.error ?? `Ingest failed (HTTP ${response.status})`}${
            payload.issues?.length ? ` First issue: line ${payload.issues[0].line} — ${payload.issues[0].message}` : ""
          }`,
        );
      }
      setIngestResult({
        tone: payload.rejectedRows ? "amber" : "accent",
        title: `Ingested ${payload.saved ?? 0} rows (${payload.rejectedRows ?? 0} rejected)`,
        lines: [
          `HS codes: ${(payload.hsCodes ?? []).join(", ")}`,
          ...(payload.issues ?? []).slice(0, 4).map((i) => `line ${i.line}: ${i.message}`),
          "Rows are deduplicated on HS-6 × year × flow × partner × source.",
        ],
      });
      router.refresh();
    } catch (error) {
      setIngestResult({
        tone: "danger",
        title: "CSV ingest failed",
        lines: [error instanceof Error ? error.message : "Unknown error"],
      });
    } finally {
      setIngesting(false);
    }
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    if (file.size > 5_000_000) {
      setIngestResult({ tone: "danger", title: "File too large", lines: ["Local ingest limit is 5 MB."] });
      return;
    }
    const text = await file.text();
    setCsv(text);
  }

  return (
    <>
      <PageHeader
        kicker="Module C · macro trade & HS-code intelligence"
        title="Trade Intelligence"
        description="Bilateral HS-6 trade flows, import dependence and 3-year CAGR from official sources you configure. Comtrade data is fetched live with your key; DGCIS 8-digit tariff exports are aggregated to HS-6 and ingested locally. Missing data is shown as missing — never invented."
        actions={
          <>
            <Badge tone={comtradeKeyed ? "accent" : comtradeConfigured ? "blue" : "amber"}>
              <CloudDownload size={10} /> Comtrade {comtradeKeyed ? "full access" : comtradeConfigured ? "public preview" : "unavailable"}
            </Badge>
            <Link href={`/evaluator?hsCode=${aggregate.hsCode}`} className="btn-secondary">
              Evaluate HS {aggregate.hsCode} <ArrowRight size={12} />
            </Link>
          </>
        }
      />

      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <form
          className="flex w-full max-w-md items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            const digits = query.replace(/[^\d]/g, "").slice(0, 8);
            if (digits.length >= 4) router.push(`/trade-intelligence?hsCode=${digits}`);
          }}
        >
          <div className="relative flex-1">
            <Search size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-terminal-faint" />
            <input
              className="input pl-8"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search HS code — e.g. 9018.39 or 3004.90"
              aria-label="HS code"
            />
          </div>
          <button type="submit" className="btn-primary">
            Load
          </button>
        </form>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-mono text-[9px] uppercase tracking-wider text-terminal-faint">indexed:</span>
          {availableHsCodes.slice(0, 8).map((hs) => (
            <Link
              key={hs}
              href={`/trade-intelligence?hsCode=${hs}`}
              className={cn(
                "chip border-terminal-line bg-terminal-panel text-terminal-muted hover:text-terminal-accent",
                hs === aggregate.hsCode && "border-terminal-accent/40 text-terminal-accent",
              )}
            >
              {hs}
            </Link>
          ))}
          {availableHsCodes.length === 0 ? (
            <span className="font-mono text-[9px] text-terminal-faint">no flows yet</span>
          ) : null}
        </div>
      </div>

      {highDependency ? (
        <div className="mb-4">
          <Notice tone="amber" title="Import-dependence flag">
            HS {aggregate.hsCode} has a {formatPctBpPlain(aggregate.importDependencyBp)} import share of total recorded{" "}
            trade, with imports moving{" "}
            {formatPctBp(aggregate.importCagrBp)} annually over {aggregate.years[0]}–{latestYear}.
            {product?.domesticConsumptionTrend
              ? ` Product catalog trend: ${product.domesticConsumptionTrend.toLowerCase()}.`
              : " Domestic consumption trend is unknown — no production/consumption series is loaded."}{" "}
            This is a trade proxy, not proof of unmet domestic demand.
          </Notice>
        </div>
      ) : null}

      <div className="grid gap-4 xl:grid-cols-12">
        <div className="space-y-4 xl:col-span-8">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="panel p-3">
              <div className="kicker">Latest imports {latestYear ? `· ${latestYear}` : ""}</div>
              <div className="num mt-1.5 text-[20px] font-semibold text-terminal-text">
                {hasImportRows ? formatINRCompact(aggregate.latestImportPaise) : "—"}
              </div>
              <div className="mt-1 font-mono text-[9px] text-terminal-faint">
                {hasImportRows ? "all partners, HS-6" : "no import rows ingested"}
              </div>
            </div>
            <div className="panel p-3">
              <div className="kicker">Import CAGR</div>
              <div
                className={cn(
                  "num mt-1.5 flex items-center gap-1 text-[20px] font-semibold",
                  (aggregate.importCagrBp ?? 0) >= 0 ? "text-terminal-accent" : "text-terminal-danger",
                )}
              >
                {aggregate.importCagrBp === null ? "—" : formatPctBp(aggregate.importCagrBp)}
                {aggregate.importCagrBp !== null ? (
                  (aggregate.importCagrBp >= 0 ? <TrendingUp size={14} /> : <TrendingDown size={14} />)
                ) : null}
              </div>
              <div className="mt-1 font-mono text-[9px] text-terminal-faint">
                {aggregate.years.length > 1 ? `${aggregate.years[0]}–${latestYear}` : "needs 2+ years"}
              </div>
            </div>
            <div className="panel p-3">
              <div className="kicker">Import dependence</div>
              <div className="num mt-1.5 text-[20px] font-semibold text-terminal-text">
                {aggregate.hasData ? formatPctBpPlain(aggregate.importDependencyBp) : "—"}
              </div>
              <div className="mt-1 font-mono text-[9px] text-terminal-faint">imports ÷ (imports+exports)</div>
            </div>
            <div className="panel p-3">
              <div className="kicker">Latest exports {latestYear ? `· ${latestYear}` : ""}</div>
              <div className="num mt-1.5 text-[20px] font-semibold text-terminal-text">
                {hasExportRows ? formatINRCompact(aggregate.latestExportPaise) : "—"}
              </div>
              <div className="mt-1 font-mono text-[9px] text-terminal-faint">
                {hasExportRows ? "all destinations" : "no export rows ingested"}
              </div>
            </div>
          </div>

          <Panel
            title={`HS ${aggregate.hsCode} · trade trend`}
            subtitle={product?.title ?? "No product-master match for this HS code."}
            actions={
              product ? (
                <Badge tone={product.isImportDependent ? "amber" : "muted"}>
                  {product.isImportDependent ? "catalog: import dependent" : "catalog: domestic"}
                </Badge>
              ) : (
                <Badge tone="muted">unmapped</Badge>
              )
            }
          >
            {aggregate.hasData ? (
              <>
                <TradeBarChart aggregate={aggregate} />
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-terminal-line pt-2.5 font-mono text-[9px] text-terminal-faint">
                  <span>Source: {aggregate.sources.join(" · ")}</span>
                  <span>captured {formatDateTime(aggregate.lastCapturedAt)}</span>
                </div>
              </>
            ) : (
              <EmptyState
                title="No trade flows stored for this HS code"
                description="Fetch official Comtrade data (requires a free API key) or import a DGCIS CSV. BidZilla will not display synthetic trade volume."
                icon={Database}
                action={
                  <button type="button" className="btn-secondary" onClick={() => fileRef.current?.focus()}>
                    Import DGCIS CSV
                  </button>
                }
              />
            )}
          </Panel>

          <Panel
            title="Top supplying nations"
            subtitle={latestYear ? `Latest import year ${latestYear} · HS-6` : "No data"}
            actions={<Badge tone="blue"><Globe2 size={10} /> bilateral</Badge>}
          >
            {aggregate.topSuppliers.length === 0 ? (
              <p className="py-4 text-center text-[11px] text-terminal-faint">
                No bilateral supplier rows for the latest year.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>Country</th>
                      <th className="text-right">Import value</th>
                      <th className="text-right">Share</th>
                      <th className="w-[30%]">Share of imports</th>
                    </tr>
                  </thead>
                  <tbody>
                    {aggregate.topSuppliers.map((supplier, index) => (
                      <tr key={supplier.iso}>
                        <td className="num text-terminal-faint">{index + 1}</td>
                        <td>
                          <span className="text-terminal-text">{supplier.name}</span>
                          <span className="ml-1.5 font-mono text-[9px] text-terminal-faint">{supplier.iso}</span>
                        </td>
                        <td className="num text-right">{formatINR(supplier.valuePaise, { decimals: false })}</td>
                        <td className="num text-right">{formatPctBpPlain(supplier.shareBp)}</td>
                        <td>
                          <div className="h-1.5 overflow-hidden rounded-full bg-terminal-line">
                            <div
                              className="h-full rounded-full bg-terminal-blue"
                              style={{ width: `${Math.max(2, supplier.shareBp / 100)}%` }}
                            />
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {aggregate.topDestinations.length > 0 ? (
              <div className="mt-3 border-t border-terminal-line pt-2">
                <SectionLabel>Export destinations</SectionLabel>
                <div className="flex flex-wrap gap-1.5">
                  {aggregate.topDestinations.map((destination) => (
                    <Badge key={destination.iso} tone="muted">
                      {destination.name} · {formatPctBpPlain(destination.shareBp)}
                    </Badge>
                  ))}
                </div>
              </div>
            ) : null}
          </Panel>

          <Panel
            title="Bulk DGCIS CSV ingest"
            subtitle="Indian 8-digit tariff rows are validated, aggregated to HS-6 and stored with an ingest citation."
            actions={<Badge tone="violet"><FileSpreadsheet size={10} /> local import</Badge>}
          >
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <button type="button" className="btn-secondary" onClick={() => fileRef.current?.click()}>
                <Upload size={12} /> Choose CSV
              </button>
              <input
                ref={fileRef}
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                onChange={(event) => onFile(event.target.files?.[0])}
              />
              <button
                type="button"
                className="btn-ghost"
                onClick={() => setCsv(DGCIS_CSV_TEMPLATE)}
              >
                Insert template
              </button>
              <span className="font-mono text-[9px] text-terminal-faint">
                required: hs_code, year, trade_type, partner_country_iso, value_inr
              </span>
            </div>
            <textarea
              className="input min-h-[150px] resize-y text-[11px] leading-relaxed"
              value={csv}
              onChange={(event) => setCsv(event.target.value)}
              placeholder={DGCIS_CSV_TEMPLATE}
              spellCheck={false}
              aria-label="DGCIS CSV content"
            />
            <div className="mt-2 flex items-center justify-between gap-2">
              <p className="text-[9.5px] leading-relaxed text-terminal-faint">
                Values must be INR with ≤2 decimals. No USD conversion is applied on CSV ingest. Max 5 MB.
              </p>
              <button
                type="button"
                className="btn-primary shrink-0"
                onClick={ingestCsv}
                disabled={ingesting || csv.trim().length < 10}
              >
                {ingesting ? <Loader2 size={12} className="animate-spin" /> : <Upload size={12} />}
                {ingesting ? "Ingesting…" : "Ingest CSV"}
              </button>
            </div>
            {ingestResult ? (
              <div className="mt-2">
                <Notice tone={ingestResult.tone} title={ingestResult.title}>
                  <ul className="space-y-0.5">
                    {ingestResult.lines.map((line, index) => (
                      <li key={index}>• {line}</li>
                    ))}
                  </ul>
                </Notice>
              </div>
            ) : null}
          </Panel>
        </div>

        <div className="space-y-4 xl:col-span-4">
          <Panel
            title="Live UN Comtrade fetch"
            subtitle="HS-6, annual, partner breakdown. Free key optional; keyless public preview enabled."
            actions={<Badge tone={comtradeKeyed ? "accent" : comtradeConfigured ? "blue" : "amber"}>{comtradeKeyed ? "authenticated" : comtradeConfigured ? "preview" : "config required"}</Badge>}
          >
            <div className="space-y-2">
              <MetricRow label="Reporter" value={reporterCode === "699" ? "India (699)" : reporterCode} />
              <MetricRow label="Period" value="Last 3 completed calendar years" />
              <MetricRow label="FX conversion" value={`1 USD = ₹${fxRate}`} />
              <MetricRow label="Auth" value={comtradeKeyed ? "subscription key" : "none (public preview)"} />
            </div>
            {!comtradeConfigured ? (
              <div className="mt-3">
                <Notice tone="amber" title="Adapter unavailable">
                  Enable <code className="text-terminal-text">UN_COMTRADE_PUBLIC_PREVIEW</code> or add{" "}
                  <code className="text-terminal-text">UN_COMTRADE_API_KEY</code>. {comtradeNote}
                </Notice>
              </div>
            ) : (
              <button type="button" className="btn-primary mt-3 w-full" onClick={fetchLive} disabled={fetching}>
                {fetching ? <Loader2 size={12} className="animate-spin" /> : <CloudDownload size={12} />}
                {fetching ? "Fetching Comtrade…" : "Fetch HS data from Comtrade"}
              </button>
            )}
            {comtradeConfigured && !comtradeKeyed ? (
              <div className="mt-2">
                <Notice tone="blue" title="Public preview mode">
                  Keyless Comtrade preview is real official data but capped: one year per request, descriptions
                  stripped, and the import partner list is truncated. Add a free{" "}
                  <code className="text-terminal-text">UN_COMTRADE_API_KEY</code> for full coverage.
                </Notice>
              </div>
            ) : null}
            {fetchResult ? (
              <div className="mt-2">
                <Notice tone={fetchResult.tone} title={fetchResult.title}>
                  <ul className="space-y-0.5">
                    {fetchResult.lines.map((line, index) => (
                      <li key={index}>• {line}</li>
                    ))}
                  </ul>
                </Notice>
              </div>
            ) : null}
            <p className="mt-2 text-[9.5px] leading-relaxed text-terminal-faint">
              Comtrade reports macro trade values, not importer identities. Use Buyer Discovery for company-level
              prospecting.
            </p>
          </Panel>

          <Panel title="HS product context" subtitle="From the local product master.">
            {product ? (
              <div className="space-y-1">
                <MetricRow label="Title" value={<span className="whitespace-normal text-right">{product.title}</span>} />
                <MetricRow label="Category" value={product.category} />
                <MetricRow label="Typical margin" value={formatPctBpPlain(product.typicalMarginBp)} />
                <MetricRow label="Import dependent" value={product.isImportDependent ? "yes" : "no"} />
                <MetricRow label="Domestic trend" value={product.domesticConsumptionTrend ?? "unknown"} />
                <MetricRow label="Flows (deduped)" value={aggregate.flowCount} />
                <MetricRow label="Top partner rows" value={aggregate.topSuppliers.length + aggregate.topDestinations.length} />
              </div>
            ) : (
              <div className="space-y-2 text-[11px] text-terminal-muted">
                <p>No product-master record exists for HS {aggregate.hsCode}. Trade data can still be analysed; add a product to link it to deals.</p>
                <Link href={`/evaluator?hsCode=${aggregate.hsCode}`} className="btn-secondary">
                  Create deal with this HS code
                </Link>
              </div>
            )}
          </Panel>

          <Panel title="Evidence provenance" subtitle="Every ingest writes a citation record.">
            <div className="space-y-2.5">
              <div className="flex items-start gap-2">
                <SourceTag type="API_FEED" className="mt-0.5 shrink-0" />
                <p className="text-[10.5px] leading-snug text-terminal-muted">
                  Comtrade fetches are stored with the exact API URI, fetch timestamp, FX assumption and warnings.
                </p>
              </div>
              <div className="flex items-start gap-2">
                <SourceTag type="CSV_INGEST" className="mt-0.5 shrink-0" />
                <p className="text-[10.5px] leading-snug text-terminal-muted">
                  CSV rows are validated line-by-line; rejected rows are never written and are reported back.
                </p>
              </div>
              <div className="flex items-start gap-2">
                <SourceTag type="TEST_FIXTURE" className="mt-0.5 shrink-0" />
                <p className="text-[10.5px] leading-snug text-terminal-muted">
                  Seeded demo flows are explicitly tagged [TEST_FIXTURE]. Treat them as UI fixtures, not market facts.
                </p>
              </div>
            </div>
          </Panel>

          <div className="flex items-start gap-2 rounded border border-terminal-line bg-terminal-panel/60 px-3 py-2 text-[10px] leading-relaxed text-terminal-faint">
            <ShieldAlert size={12} className="mt-0.5 shrink-0 text-terminal-amber" />
            <span>
              “Import dependence” here is a trade ratio, not a domestic supply gap. Confirming a gap requires production,
              pricing and buyer evidence.
            </span>
          </div>
        </div>
      </div>
    </>
  );
}

function TradeBarChart({ aggregate }: { aggregate: TradeAggregate }) {
  const hasImports = aggregate.yearTotals.some((year) => year.importPaise > 0);
  const hasExports = aggregate.yearTotals.some((year) => year.exportPaise > 0);
  const max = Math.max(
    1,
    ...aggregate.yearTotals.flatMap((year) => [
      hasImports ? year.importPaise : 0,
      hasExports ? year.exportPaise : 0,
    ]),
  );
  return (
    <div>
      <div className="flex items-end gap-4 overflow-x-auto pb-1">
        {aggregate.yearTotals.map((year) => {
          const importHeight = Math.max(2, Math.round((year.importPaise / max) * 130));
          const exportHeight = Math.max(2, Math.round((year.exportPaise / max) * 130));
          return (
            <div key={year.year} className="flex min-w-[90px] flex-1 flex-col items-center gap-1.5">
              <div className="flex h-[140px] w-full items-end justify-center gap-2 border-b border-terminal-line">
                {hasImports ? (
                  <div className="group relative flex w-8 flex-col items-center justify-end">
                    <span className="mb-1 font-mono text-[8px] text-terminal-faint">{formatINRCompact(year.importPaise)}</span>
                    <div
                      className="w-full rounded-t-sm bg-gradient-to-t from-terminal-blue/40 to-terminal-blue"
                      style={{ height: `${importHeight}px` }}
                      title={`Imports ${formatINR(year.importPaise)}`}
                    />
                  </div>
                ) : null}
                {hasExports ? (
                  <div className="flex w-8 flex-col items-center justify-end">
                    <span className="mb-1 font-mono text-[8px] text-terminal-faint">{formatINRCompact(year.exportPaise)}</span>
                    <div
                      className="w-full rounded-t-sm bg-gradient-to-t from-terminal-accent/30 to-terminal-accent/80"
                      style={{ height: `${exportHeight}px` }}
                      title={`Exports ${formatINR(year.exportPaise)}`}
                    />
                  </div>
                ) : null}
              </div>
              <span className="num font-mono text-[10px] text-terminal-muted">{year.year}</span>
            </div>
          );
        })}
      </div>
      <div className="mt-2 flex items-center gap-4 font-mono text-[9px] text-terminal-faint">
        {hasImports ? (
          <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm bg-terminal-blue" /> imports</span>
        ) : null}
        {hasExports ? (
          <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm bg-terminal-accent/80" /> exports</span>
        ) : (
          <span>no export rows ingested</span>
        )}
        <span className="ml-auto flex items-center gap-1"><Info size={9} /> values in INR, converted at ingest</span>
      </div>
    </div>
  );
}
