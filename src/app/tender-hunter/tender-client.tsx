"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowRight,
  CalendarClock,
  CloudDownload,
  ExternalLink,
  FileCode2,
  FileSearch2,
  Filter,
  FlaskConical,
  Loader2,
  MapPin,
  RefreshCw,
  Search,
  ShieldAlert,
  TriangleAlert,
  Upload,
} from "lucide-react";
import type { TenderDTO } from "@/lib/serializers";
import {
  countdownLabel,
  daysUntil,
  formatDate,
  formatDateTime,
  formatINR,
  formatINRCompact,
  cn,
} from "@/lib/format";
import {
  Badge,
  DeadlineBadge,
  EmptyState,
  Notice,
  Panel,
  SourceTag,
} from "@/components/ui";

const QUICK_FILTERS = [
  { label: "All", keyword: "", state: "", within: "" },
  { label: "Closing ≤ 7d", keyword: "", state: "", within: "7" },
  { label: "Hospital consumables", keyword: "Hospital consumables", state: "", within: "" },
  { label: "Reagents", keyword: "Reagents", state: "", within: "" },
  { label: "Gujarat", keyword: "", state: "Gujarat", within: "" },
  { label: "Medical equipment", keyword: "Medical equipment", state: "", within: "" },
];

type IngestResult = {
  tone: "accent" | "amber" | "danger";
  title: string;
  lines: string[];
};

export function TenderHunterClient({
  tenders,
  initialFilters,
  feedConfigured,
  feedUrl,
  feedNote,
  pipeworxConfigured,
  pipeworxNote,
  fixturesAllowed,
}: {
  tenders: TenderDTO[];
  initialFilters: { keyword: string; state: string; within: string };
  feedConfigured: boolean;
  feedUrl: string;
  feedNote: string;
  pipeworxConfigured: boolean;
  pipeworxNote: string;
  fixturesAllowed: boolean;
}) {
  const router = useRouter();
  const [keyword, setKeyword] = useState(initialFilters.keyword);
  const [state, setState] = useState(initialFilters.state);
  const [within, setWithin] = useState(initialFilters.within);
  const [now, setNow] = useState<number | null>(null);
  const [xml, setXml] = useState("");
  const [busy, setBusy] = useState<"live" | "xml" | "fixture" | "pipeworx" | null>(null);
  const [result, setResult] = useState<IngestResult | null>(null);
  const [liveKeyword, setLiveKeyword] = useState("medical");
  const [liveLimit, setLiveLimit] = useState(10);
  const [pipeworxResult, setPipeworxResult] = useState<IngestResult | null>(null);

  useEffect(() => {
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  const sortedTenders = useMemo(() => {
    return [...tenders].sort((a, b) => {
      const aTime = a.submissionDeadline ? new Date(a.submissionDeadline).getTime() : Number.MAX_SAFE_INTEGER;
      const bTime = b.submissionDeadline ? new Date(b.submissionDeadline).getTime() : Number.MAX_SAFE_INTEGER;
      return aTime - bTime;
    });
  }, [tenders]);

  function applyFilters(next: { keyword?: string; state?: string; within?: string }) {
    const params = new URLSearchParams();
    const k = next.keyword ?? keyword;
    const s = next.state ?? state;
    const w = next.within ?? within;
    if (k.trim()) params.set("keyword", k.trim());
    if (s.trim()) params.set("state", s.trim());
    if (w) params.set("within", w);
    router.push(`/tender-hunter${params.toString() ? `?${params.toString()}` : ""}`);
  }

  async function fetchPipeworx() {
    setBusy("pipeworx");
    setPipeworxResult(null);
    try {
      const response = await fetch("/api/tenders/live", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ keyword: liveKeyword.trim(), limit: liveLimit }),
      });
      const payload = (await response.json()) as {
        error?: string;
        created?: number;
        updated?: number;
        rejected?: Array<{ item: number; reason: string }>;
        warnings?: string[];
      };
      if (!response.ok) throw new Error(payload.error ?? `Live fetch failed (HTTP ${response.status})`);
      const lines = [
        `created ${payload.created ?? 0}, updated ${payload.updated ?? 0}`,
        ...(payload.warnings ?? []),
        ...(payload.rejected ?? []).slice(0, 5).map((r) => `rejected item ${r.item}: ${r.reason}`),
      ];
      setPipeworxResult({
        tone: payload.rejected?.length ? "amber" : "accent",
        title: `Live CPPP fetch: ${(payload.created ?? 0) + (payload.updated ?? 0)} notices`,
        lines,
      });
      router.refresh();
    } catch (error) {
      setPipeworxResult({
        tone: "danger",
        title: "Live CPPP fetch failed",
        lines: [error instanceof Error ? error.message : "Unknown error"],
      });
    } finally {
      setBusy(null);
    }
  }

  async function ingest(mode: "live" | "xml" | "fixture") {
    setBusy(mode);
    setResult(null);
    try {
      const body =
        mode === "xml"
          ? { xml }
          : mode === "fixture"
            ? { fixture: true }
            : {};
      const response = await fetch("/api/tenders/ingest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const payload = (await response.json()) as {
        error?: string;
        mode?: string;
        feedShape?: string;
        created?: number;
        updated?: number;
        rejected?: Array<{ item: number; reason: string }>;
        warnings?: string[];
      };
      if (!response.ok) throw new Error(payload.error ?? `Ingest failed (HTTP ${response.status})`);

      const lines = [
        `feed shape: ${payload.feedShape ?? payload.mode ?? "unknown"}`,
        `created ${payload.created ?? 0}, updated ${payload.updated ?? 0}`,
        ...(payload.warnings ?? []),
        ...(payload.rejected ?? []).slice(0, 5).map((r) => `rejected item ${r.item}: ${r.reason}`),
      ];
      setResult({
        tone: payload.rejected?.length ? "amber" : "accent",
        title:
          mode === "fixture"
            ? "[TEST_FIXTURE] notices loaded — not real data"
            : `Ingest complete: ${(payload.created ?? 0) + (payload.updated ?? 0)} notices`,
        lines,
      });
      if (mode === "xml") setXml("");
      router.refresh();
    } catch (error) {
      setResult({
        tone: "danger",
        title: "Ingest failed",
        lines: [error instanceof Error ? error.message : "Unknown error"],
      });
    } finally {
      setBusy(null);
    }
  }

  const urgentCount = sortedTenders.filter((t) => {
    if (!now || !t.submissionDeadline) return false;
    const days = daysUntil(t.submissionDeadline, new Date(now));
    return days !== null && days >= 0 && days <= 7;
  }).length;

  return (
    <div className="grid gap-4 xl:grid-cols-12">
      <div className="space-y-3 xl:col-span-8">
        <div className="panel p-3">
          <form
            className="flex flex-col gap-2 sm:flex-row sm:items-end"
            onSubmit={(e) => {
              e.preventDefault();
              applyFilters({});
            }}
          >
            <div className="flex-1">
              <label className="field-label" htmlFor="tender-keyword">
                Keyword
              </label>
              <input
                id="tender-keyword"
                className="input"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="Hospital Consumables, Reagents, Gujarat…"
              />
            </div>
            <div className="w-full sm:w-40">
              <label className="field-label" htmlFor="tender-state">
                State
              </label>
              <input
                id="tender-state"
                className="input"
                value={state}
                onChange={(e) => setState(e.target.value)}
                placeholder="Any"
              />
            </div>
            <div className="w-full sm:w-40">
              <label className="field-label" htmlFor="tender-within">
                Closing within
              </label>
              <select
                id="tender-within"
                className="select"
                value={within}
                onChange={(e) => {
                  setWithin(e.target.value);
                  applyFilters({ within: e.target.value });
                }}
              >
                <option value="">Any time</option>
                <option value="3">3 days</option>
                <option value="7">7 days</option>
                <option value="14">14 days</option>
                <option value="30">30 days</option>
              </select>
            </div>
            <button type="submit" className="btn-primary sm:mb-0.5">
              <Filter size={12} /> Apply
            </button>
          </form>

          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            {QUICK_FILTERS.map((filter) => {
              const active =
                filter.keyword === keyword && filter.state === state && filter.within === within;
              return (
                <button
                  key={filter.label}
                  type="button"
                  onClick={() => {
                    setKeyword(filter.keyword);
                    setState(filter.state);
                    setWithin(filter.within);
                    applyFilters(filter);
                  }}
                  className={cn(
                    "chip transition",
                    active
                      ? "border-terminal-accent/40 bg-terminal-accent/10 text-terminal-accent"
                      : "border-terminal-line bg-terminal-panel text-terminal-muted hover:text-terminal-text",
                  )}
                >
                  {filter.label}
                </button>
              );
            })}
            <span className="ml-auto font-mono text-[9px] text-terminal-faint">
              {sortedTenders.length} notices · {urgentCount} urgent
            </span>
          </div>
        </div>

        {sortedTenders.length === 0 ? (
          <div className="panel">
            <EmptyState
              title="No tenders match"
              description="No matching procurement notices are stored locally. Ingest an authorised feed or paste saved XML — BidZilla does not fabricate tender notices."
              icon={FileSearch2}
            />
          </div>
        ) : (
          <div className="space-y-2.5">
            {sortedTenders.map((tender) => (
              <TenderRow key={tender.id} tender={tender} now={now} />
            ))}
          </div>
        )}
      </div>

      <div className="space-y-4 xl:col-span-4">
        <Panel
          title="Live CPPP search"
          subtitle="Real live notices through Pipeworx — an independent keyless gateway over official CPPP/GePNIC pages."
          actions={<Badge tone={pipeworxConfigured ? "blue" : "amber"}>{pipeworxConfigured ? "live gateway" : "disabled"}</Badge>}
        >
          <div className="space-y-2.5">
            <div>
              <label className="field-label" htmlFor="pipeworx-keyword">
                Tender keyword
              </label>
              <input
                id="pipeworx-keyword"
                className="input"
                value={liveKeyword}
                onChange={(event) => setLiveKeyword(event.target.value)}
                placeholder="medical, reagent, hospital consumables…"
              />
            </div>
            <div className="flex items-end gap-2">
              <div className="w-28">
                <label className="field-label" htmlFor="pipeworx-limit">
                  Tenders
                </label>
                <select
                  id="pipeworx-limit"
                  className="select"
                  value={liveLimit}
                  onChange={(event) => setLiveLimit(Number(event.target.value))}
                >
                  {[5, 10, 20].map((value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                className="btn-primary flex-1"
                disabled={busy !== null || !pipeworxConfigured || liveKeyword.trim().length < 2}
                onClick={fetchPipeworx}
              >
                {busy === "pipeworx" ? <Loader2 size={12} className="animate-spin" /> : <Search size={12} />}
                {busy === "pipeworx" ? "Fetching official notices…" : "Fetch live CPPP tenders"}
              </button>
            </div>
            <p className="text-[10px] leading-relaxed text-terminal-faint">{pipeworxNote}</p>
            <p className="text-[9.5px] leading-relaxed text-terminal-faint">
              Each fetch uses 1 search call + one detail call per notice. Anonymous quota is ~50 calls/day.
              Set <code className="text-terminal-text">PIPEWORX_API_KEY</code> for a free 200/day allowance.
            </p>
          </div>
          {pipeworxResult ? (
            <div className="mt-2">
              <Notice tone={pipeworxResult.tone} title={pipeworxResult.title}>
                <ul className="max-h-56 space-y-0.5 overflow-y-auto">
                  {pipeworxResult.lines.map((line, index) => (
                    <li key={index}>• {line}</li>
                  ))}
                </ul>
              </Notice>
            </div>
          ) : null}
        </Panel>

        <Panel
          title="Procurement feed"
          subtitle="Configured RSS/XML endpoint, or paste saved portal XML."
          actions={<Badge tone={feedConfigured ? "blue" : "amber"}>{feedConfigured ? "URL set" : "no URL"}</Badge>}
        >
          <div className="space-y-2 font-mono text-[9.5px]">
            <div className="truncate rounded border border-terminal-line bg-terminal-bg px-2 py-1.5 text-terminal-faint">
              {feedUrl || "CPPP_RSS_URL is empty"}
            </div>
            <p className="text-[10px] leading-relaxed text-terminal-faint">{feedNote}</p>
          </div>

          <div className="mt-3 space-y-2">
            <button
              type="button"
              className="btn-primary w-full"
              disabled={busy !== null || !feedConfigured}
              onClick={() => ingest("live")}
            >
              {busy === "live" ? <Loader2 size={12} className="animate-spin" /> : <CloudDownload size={12} />}
              {busy === "live" ? "Fetching feed…" : "Fetch live procurement feed"}
            </button>
            <details className="rounded border border-terminal-line bg-terminal-bg">
              <summary className="flex cursor-pointer items-center gap-1.5 px-2.5 py-2 font-mono text-[10px] uppercase tracking-wider text-terminal-muted">
                <FileCode2 size={11} /> Paste saved XML / RSS
              </summary>
              <div className="border-t border-terminal-line p-2">
                <textarea
                  className="input min-h-[120px] resize-y text-[10.5px]"
                  value={xml}
                  onChange={(e) => setXml(e.target.value)}
                  placeholder="<?xml version=1.0?><rss><channel><item>…</item></channel></rss>"
                  spellCheck={false}
                  aria-label="Tender XML"
                />
                <button
                  type="button"
                  className="btn-secondary mt-2 w-full"
                  disabled={busy !== null || xml.trim().length < 20}
                  onClick={() => ingest("xml")}
                >
                  {busy === "xml" ? <Loader2 size={12} className="animate-spin" /> : <Upload size={12} />}
                  Validate & ingest XML
                </button>
              </div>
            </details>
            {fixturesAllowed ? (
              <button
                type="button"
                className="btn w-full border-terminal-amber/30 bg-terminal-amber/5 text-terminal-amber hover:bg-terminal-amber/10"
                disabled={busy !== null}
                onClick={() => ingest("fixture")}
              >
                {busy === "fixture" ? <Loader2 size={12} className="animate-spin" /> : <FlaskConical size={12} />}
                Load [TEST_FIXTURE] sample
              </button>
            ) : null}
          </div>

          <div className="mt-3">
            <Notice tone="amber" title="CPPP endpoint reality">
              The legacy <code className="text-terminal-text">eprocure.gov.in/cppp/rssdlds</code> feed was retired in the
              GeM-CPPP SPA migration and currently returns HTTP 404. BidZilla accepts any authorised RSS/Atom/XML feed
              URL — including a licensed provider — and reports upstream failures instead of inventing notices.
            </Notice>
          </div>

          {result ? (
            <div className="mt-2">
              <Notice tone={result.tone} title={result.title}>
                <ul className="max-h-56 space-y-0.5 overflow-y-auto">
                  {result.lines.map((line, index) => (
                    <li key={index}>• {line}</li>
                  ))}
                </ul>
              </Notice>
            </div>
          ) : null}
        </Panel>

        <Panel title="Validation contract" subtitle="Every notice must satisfy these fields to be stored.">
          <ul className="space-y-1.5 text-[10.5px] leading-relaxed text-terminal-muted">
            <li className="flex gap-2"><span className="text-terminal-accent">✓</span> Reference number (required, unique)</li>
            <li className="flex gap-2"><span className="text-terminal-accent">✓</span> Issuing authority (required)</li>
            <li className="flex gap-2"><span className="text-terminal-accent">✓</span> Title (required)</li>
            <li className="flex gap-2"><span className="text-terminal-amber">△</span> Submission deadline (optional, warned)</li>
            <li className="flex gap-2"><span className="text-terminal-amber">△</span> EMD & estimated value (optional, never guessed)</li>
          </ul>
          <div className="mt-3 flex items-start gap-2 rounded border border-terminal-line bg-terminal-bg p-2">
            <SourceTag type="TEST_FIXTURE" className="mt-0.5 shrink-0" />
            <p className="text-[10px] leading-relaxed text-terminal-faint">
              Fixtures write real DB rows tagged TEST_FIXTURE / LOW confidence. They persist across reloads so you can
              test the workflow — delete them before production use.
            </p>
          </div>
        </Panel>

        <div className="flex items-start gap-2 rounded border border-terminal-line bg-terminal-panel/60 px-3 py-2 text-[10px] leading-relaxed text-terminal-faint">
          <ShieldAlert size={12} className="mt-0.5 shrink-0 text-terminal-amber" />
          <span>
            Always verify a notice on its issuing portal before paying EMD or submitting a bid. Extracted fields are
            supporting metadata, not a substitute for the official document.
          </span>
        </div>
      </div>
    </div>
  );
}

function TenderRow({ tender, now }: { tender: TenderDTO; now: number | null }) {
  const days = now !== null ? daysUntil(tender.submissionDeadline, new Date(now)) : null;
  const converted = Boolean(tender.opportunityId);
  const overdue = days !== null && days < 0;

  return (
    <article className={cn("panel p-3 transition hover:border-terminal-faint", overdue && "opacity-70")}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-mono text-[10px] text-terminal-amber">{tender.tenderRefNumber}</span>
            <Badge tone="muted">{tender.portalSource}</Badge>
            {tender.state ? (
              <span className="flex items-center gap-0.5 font-mono text-[9px] text-terminal-faint">
                <MapPin size={9} /> {tender.state}
              </span>
            ) : null}
            {tender.category ? <Badge tone="violet">{tender.category}</Badge> : null}
            {converted ? <Badge tone="accent">converted</Badge> : null}
          </div>
          <h3 className="mt-1 text-[13px] font-medium leading-snug text-terminal-text">{tender.title}</h3>
          <div className="mt-0.5 text-[11px] text-terminal-muted">{tender.issuingAuthority}</div>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          {now !== null ? <DeadlineBadge days={days} /> : <Badge tone="muted">…</Badge>}
          <span className="flex items-center gap-1 font-mono text-[9px] text-terminal-faint">
            <CalendarClock size={9} />
            {now !== null ? countdownLabel(tender.submissionDeadline, new Date(now)) : "calculating"}
          </span>
        </div>
      </div>

      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div className="rounded border border-terminal-line bg-terminal-bg px-2 py-1.5">
          <div className="font-mono text-[8px] uppercase tracking-wider text-terminal-faint">Est. value</div>
          <div className="num text-[12px] text-terminal-text">
            {tender.estimatedValuePaise === null ? "not published" : formatINRCompact(tender.estimatedValuePaise)}
          </div>
        </div>
        <div className="rounded border border-terminal-line bg-terminal-bg px-2 py-1.5">
          <div className="font-mono text-[8px] uppercase tracking-wider text-terminal-faint">EMD</div>
          <div className="num text-[12px] text-terminal-amber">
            {tender.emdPaise === null ? "not published" : formatINR(tender.emdPaise, { decimals: false })}
          </div>
        </div>
        <div className="rounded border border-terminal-line bg-terminal-bg px-2 py-1.5">
          <div className="font-mono text-[8px] uppercase tracking-wider text-terminal-faint">Deadline (IST)</div>
          <div className="num text-[11px] text-terminal-text">{formatDate(tender.submissionDeadline)}</div>
        </div>
        <div className="rounded border border-terminal-line bg-terminal-bg px-2 py-1.5">
          <div className="font-mono text-[8px] uppercase tracking-wider text-terminal-faint">Ingested</div>
          <div className="num text-[10px] text-terminal-muted">{formatDateTime(tender.ingestedAt)}</div>
        </div>
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-terminal-line pt-2">
        <div className="flex flex-wrap items-center gap-2 font-mono text-[9px] text-terminal-faint">
          <span>status {tender.status}</span>
          {tender.sourceUri ? (
            <a
              href={tender.sourceUri}
              target="_blank"
              rel="noopener noreferrer"
              className="link inline-flex items-center gap-0.5"
            >
              source notice <ExternalLink size={8} />
            </a>
          ) : (
            <span className="inline-flex items-center gap-0.5 text-terminal-amber/80">
              <TriangleAlert size={8} /> no source URI
            </span>
          )}
          {tender.portalSource.includes("TEST_FIXTURE") ? <SourceTag type="TEST_FIXTURE" /> : null}
        </div>
        {converted ? (
          <Link href={tender.opportunityId ? `/pipeline?opp=${tender.opportunityId}` : "/pipeline"} className="btn-secondary">
            <RefreshCw size={11} /> Open opportunity
          </Link>
        ) : (
          <Link href={`/evaluator?tenderId=${tender.id}`} className="btn-primary">
            Convert to opportunity <ArrowRight size={11} />
          </Link>
        )}
      </div>
    </article>
  );
}
