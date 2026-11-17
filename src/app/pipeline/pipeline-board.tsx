"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  BarChart3,
  CalendarClock,
  ChevronRight,
  ExternalLink,
  FileText,
  FlaskConical,
  KanbanSquare,
  List,
  Loader2,
  Search,
  ShieldCheck,
  TriangleAlert,
  X,
} from "lucide-react";
import type { EvidenceDTO, OpportunityDTO } from "@/lib/serializers";
import { EvidenceForm } from "@/components/evidence-form";
import type { TradeAggregate } from "@/lib/analytics/trade";
import {
  OPPORTUNITY_TYPE_LABELS,
  PIPELINE_STAGES,
  STAGE_META,
  type OpportunityType,
  type PipelineStage,
} from "@/lib/domain";
import {
  formatINR,
  formatINRCompact,
  formatPctBpPlain,
  formatDateTime,
  formatDate,
  countdownLabel,
  daysUntil,
  cn,
} from "@/lib/format";
import {
  Badge,
  ConfidenceBadge,
  DeadlineBadge,
  EmptyState,
  FactorBar,
  MetricRow,
  Notice,
  ScoreBadge,
  ScoreDial,
  SourceTag,
} from "@/components/ui";

function stageAccent(stage: string) {
  return STAGE_META[stage as PipelineStage]?.accent ?? "text-terminal-muted";
}

function valueOf(opp: OpportunityDTO): number {
  return opp.pipelineValuePaise ?? opp.annualisedValuePaise ?? 0;
}

export function PipelineBoard({
  initialOpportunities,
  initialSelectedId = null,
}: {
  initialOpportunities: OpportunityDTO[];
  initialSelectedId?: string | null;
}) {
  const [items, setItems] = useState(initialOpportunities);
  const [query, setQuery] = useState("");
  const [view, setView] = useState<"board" | "list">("board");
  const [selectedId, setSelectedId] = useState<string | null>(initialSelectedId);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const selected = items.find((i) => i.id === selectedId) ?? null;

  function handleEvidenceAdded(evidence: EvidenceDTO) {
    if (!selectedId) return;
    setItems((prev) =>
      prev.map((item) =>
        item.id === selectedId ? { ...item, evidence: [evidence, ...item.evidence] } : item,
      ),
    );
  }

  function closeDrawer() {
    setSelectedId(null);
    if (typeof window !== "undefined" && window.location.search.includes("opp=")) {
      window.history.replaceState(null, "", "/pipeline");
    }
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter((o) =>
      [o.title, o.company?.legalName, o.company?.city, o.hsCode, o.product?.title, o.tender?.tenderRefNumber]
        .filter(Boolean)
        .some((value) => (value as string).toLowerCase().includes(q)),
    );
  }, [items, query]);

  async function move(id: string, status: PipelineStage) {
    const current = items.find((i) => i.id === id);
    if (!current || current.status === status) return;
    setBusyId(id);
    setError(null);
    try {
      const response = await fetch(`/api/opportunities/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const payload = (await response.json()) as { opportunity?: OpportunityDTO; error?: string };
      if (!response.ok || !payload.opportunity) {
        throw new Error(payload.error ?? `HTTP ${response.status}`);
      }
      setItems((prev) => prev.map((i) => (i.id === id ? payload.opportunity! : i)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to move opportunity.");
    } finally {
      setBusyId(null);
    }
  }

  const totals = useMemo(() => {
    const map = new Map<string, { count: number; value: number }>();
    for (const stage of PIPELINE_STAGES) map.set(stage, { count: 0, value: 0 });
    for (const item of filtered) {
      const entry = map.get(item.status) ?? { count: 0, value: 0 };
      entry.count += 1;
      entry.value += valueOf(item);
      map.set(item.status, entry);
    }
    return map;
  }, [filtered]);

  return (
    <>
      <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full max-w-sm">
          <Search size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-terminal-faint" />
          <input
            className="input pl-8"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter by deal, company, city, HS code, tender ref…"
            aria-label="Filter pipeline"
          />
        </div>
        <div className="flex items-center gap-2">
          <div className="flex rounded border border-terminal-line bg-terminal-panel p-0.5">
            <button
              type="button"
              onClick={() => setView("board")}
              className={cn("btn border-0 px-2 py-1", view === "board" ? "text-terminal-accent" : "text-terminal-muted")}
              aria-pressed={view === "board"}
            >
              <KanbanSquare size={12} /> Board
            </button>
            <button
              type="button"
              onClick={() => setView("list")}
              className={cn("btn border-0 px-2 py-1", view === "list" ? "text-terminal-accent" : "text-terminal-muted")}
              aria-pressed={view === "list"}
            >
              <List size={12} /> List
            </button>
          </div>
          <span className="font-mono text-[10px] text-terminal-faint">{filtered.length} records</span>
        </div>
      </div>

      {error ? (
        <div className="mb-3">
          <Notice tone="danger" title="Pipeline update failed">
            {error}
          </Notice>
        </div>
      ) : null}

      {view === "board" ? (
        <div className="-mx-1 flex gap-3 overflow-x-auto px-1 pb-3">
          {PIPELINE_STAGES.map((stage) => {
            const stageItems = filtered.filter((o) => o.status === stage);
            const meta = STAGE_META[stage];
            const total = totals.get(stage) ?? { count: 0, value: 0 };
            return (
              <div
                key={stage}
                className="flex w-[264px] shrink-0 flex-col rounded border border-terminal-line bg-terminal-panel/50"
              >
                <div className="flex items-center justify-between gap-2 border-b border-terminal-line px-2.5 py-2">
                  <div className="flex items-center gap-1.5">
                    <span className={cn("h-1.5 w-1.5 rounded-full", meta.dot)} />
                    <span className={cn("font-mono text-[10px] font-semibold uppercase tracking-[0.1em]", meta.accent)}>
                      {meta.label}
                    </span>
                    <span className="num rounded-sm bg-terminal-raised px-1 text-[9px] text-terminal-muted">
                      {total.count}
                    </span>
                  </div>
                  <span className="num text-[9px] text-terminal-faint">{formatINRCompact(total.value)}</span>
                </div>
                <div className="flex-1 space-y-2 p-2">
                  {stageItems.length === 0 ? (
                    <div className="rounded border border-dashed border-terminal-line/70 px-2 py-5 text-center font-mono text-[9px] uppercase tracking-wider text-terminal-faint/60">
                      empty
                    </div>
                  ) : (
                    stageItems.map((opp) => (
                      <OpportunityCard
                        key={opp.id}
                        opportunity={opp}
                        busy={busyId === opp.id}
                        onOpen={() => setSelectedId(opp.id)}
                      />
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="panel overflow-hidden">
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Opportunity</th>
                  <th>Stage</th>
                  <th className="text-right">Score</th>
                  <th className="text-right">Margin</th>
                  <th className="text-right">Pipeline value</th>
                  <th>Company</th>
                  <th className="text-right">Evidence</th>
                  <th>Updated</th>
                </tr>
              </thead>
              <tbody>
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={8}>
                      <EmptyState
                        title="No opportunities match this filter"
                        description="Clear the filter or evaluate a new deal."
                      />
                    </td>
                  </tr>
                ) : (
                  filtered.map((opp) => (
                    <tr key={opp.id} className="cursor-pointer" onClick={() => setSelectedId(opp.id)}>
                      <td>
                        <button type="button" className="text-left font-medium text-terminal-text hover:text-terminal-accent">
                          {opp.title}
                        </button>
                        <div className="mt-0.5 flex items-center gap-2 font-mono text-[9.5px] text-terminal-faint">
                          <span>{OPPORTUNITY_TYPE_LABELS[opp.opportunityType as OpportunityType] ?? opp.opportunityType}</span>
                          {opp.hsCode ? <span>HS {opp.hsCode}</span> : null}
                        </div>
                      </td>
                      <td onClick={(e) => e.stopPropagation()}>
                        <select
                          className="select max-w-[132px] px-1.5 py-1 text-[10px]"
                          value={opp.status}
                          disabled={busyId === opp.id}
                          onChange={(e) => move(opp.id, e.target.value as PipelineStage)}
                          aria-label={`Stage for ${opp.title}`}
                        >
                          {PIPELINE_STAGES.map((stage) => (
                            <option key={stage} value={stage}>
                              {STAGE_META[stage].label}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="text-right">
                        <ScoreBadge score={opp.overallScore} />
                      </td>
                      <td className="num text-right">{formatPctBpPlain(opp.marginPctBp)}</td>
                      <td className="num text-right">{formatINR(valueOf(opp))}</td>
                      <td className="max-w-[180px] truncate text-[11px] text-terminal-muted">
                        {opp.company?.legalName ?? "—"}
                      </td>
                      <td className="num text-right">{opp.evidence.length}</td>
                      <td className="whitespace-nowrap text-[10px] text-terminal-faint">{formatDate(opp.updatedAt)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {selected ? (
        <OpportunityDrawer
          opportunity={selected}
          busy={busyId === selected.id}
          onClose={closeDrawer}
          onMove={(stage) => move(selected.id, stage)}
          onEvidenceAdded={handleEvidenceAdded}
        />
      ) : null}
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Card                                                                       */
/* -------------------------------------------------------------------------- */

function OpportunityCard({
  opportunity,
  onOpen,
  busy,
}: {
  opportunity: OpportunityDTO;
  onOpen: () => void;
  busy: boolean;
}) {
  const deadline = opportunity.tender?.submissionDeadline ?? null;
  const days = daysUntil(deadline);

  return (
    <button
      type="button"
      onClick={onOpen}
      className="group w-full rounded border border-terminal-line bg-terminal-panel p-2.5 text-left transition hover:border-terminal-faint hover:bg-terminal-raised/60"
    >
      <div className="flex items-start justify-between gap-2">
        <span className="line-clamp-2 text-[11.5px] font-medium leading-snug text-terminal-text group-hover:text-terminal-accent">
          {opportunity.title}
        </span>
        {busy ? <Loader2 size={11} className="shrink-0 animate-spin text-terminal-accent" /> : <ScoreBadge score={opportunity.overallScore} />}
      </div>
      <div className="mt-1.5 truncate font-mono text-[9.5px] text-terminal-faint">
        {opportunity.company?.legalName ?? "No company linked"}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <Badge tone={opportunity.opportunityType === "TENDER" ? "amber" : "blue"}>
          {opportunity.opportunityType.replaceAll("_", " ").toLowerCase()}
        </Badge>
        <span className="num text-[9px] text-terminal-muted">HS {opportunity.hsCode ?? "—"}</span>
        <span className="num text-[9px] text-terminal-accent">{formatPctBpPlain(opportunity.marginPctBp)}</span>
      </div>
      <div className="mt-2 flex items-end justify-between gap-2 border-t border-terminal-lineSoft pt-1.5">
        <span className="num text-[11px] text-terminal-text">{formatINRCompact(valueOf(opportunity))}</span>
        <span className="flex items-center gap-1 font-mono text-[9px] text-terminal-faint">
          <FileText size={9} /> {opportunity.evidence.length}
        </span>
      </div>
      {deadline && days !== null ? (
        <div className="mt-1.5 flex items-center justify-between gap-1">
          <span className="flex items-center gap-1 font-mono text-[9px] text-terminal-faint">
            <CalendarClock size={9} /> {countdownLabel(deadline)}
          </span>
          <DeadlineBadge days={days} />
        </div>
      ) : null}
    </button>
  );
}

/* -------------------------------------------------------------------------- */
/* Drawer                                                                     */
/* -------------------------------------------------------------------------- */

function OpportunityDrawer({
  opportunity,
  busy,
  onClose,
  onMove,
  onEvidenceAdded,
}: {
  opportunity: OpportunityDTO;
  busy: boolean;
  onClose: () => void;
  onMove: (stage: PipelineStage) => void;
  onEvidenceAdded: (evidence: EvidenceDTO) => void;
}) {
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end bg-black/60 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={`Opportunity detail: ${opportunity.title}`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="h-full w-full max-w-3xl overflow-y-auto border-l border-terminal-line bg-terminal-bg shadow-2xl">
        <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-terminal-line bg-terminal-panel/95 px-4 py-3 backdrop-blur">
          <div className="min-w-0">
            <div className="mb-1 flex flex-wrap items-center gap-2">
              <Badge tone={opportunity.opportunityType === "TENDER" ? "amber" : "blue"}>
                {OPPORTUNITY_TYPE_LABELS[opportunity.opportunityType as OpportunityType] ?? opportunity.opportunityType}
              </Badge>
              <Badge tone="muted">HS {opportunity.hsCode ?? "—"}</Badge>
              <span className="font-mono text-[9px] text-terminal-faint">
                created {formatDateTime(opportunity.createdAt)}
              </span>
            </div>
            <h2 className="text-[16px] font-semibold leading-snug text-terminal-text">{opportunity.title}</h2>
            {opportunity.summary ? (
              <p className="mt-1 max-w-2xl text-[11.5px] leading-relaxed text-terminal-muted">{opportunity.summary}</p>
            ) : null}
          </div>
          <button type="button" onClick={onClose} className="btn-ghost shrink-0" aria-label="Close drawer">
            <X size={16} />
          </button>
        </div>

        <div className="space-y-4 p-4">
          <div className="flex flex-wrap items-center gap-1.5">
            {PIPELINE_STAGES.map((stage) => (
              <button
                key={stage}
                type="button"
                disabled={busy || opportunity.status === stage}
                onClick={() => onMove(stage)}
                className={cn(
                  "chip transition",
                  opportunity.status === stage
                    ? "border-terminal-accent/40 bg-terminal-accent/10 text-terminal-accent"
                    : "border-terminal-line bg-terminal-panel text-terminal-muted hover:border-terminal-faint hover:text-terminal-text",
                )}
              >
                <span className={cn("h-1.5 w-1.5 rounded-full", STAGE_META[stage].dot)} />
                {STAGE_META[stage].label}
              </button>
            ))}
            {busy ? <Loader2 size={12} className="animate-spin text-terminal-accent" /> : null}
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <SnapshotTile label="Landed cost / unit" value={formatINR(opportunity.landedCostPaise)} />
            <SnapshotTile label="Selling price / unit" value={formatINR(opportunity.sellingPricePaise)} />
            <SnapshotTile
              label="Gross margin"
              value={formatPctBpPlain(opportunity.marginPctBp)}
              tone={opportunity.marginPctBp >= 2_500 ? "accent" : opportunity.marginPctBp < 1_000 ? "danger" : "default"}
            />
            <SnapshotTile label="Working capital" value={formatINRCompact(opportunity.workingCapitalPaise)} />
            <SnapshotTile label="Monthly revenue" value={formatINRCompact(opportunity.expectedMonthlyRevenuePaise)} />
            <SnapshotTile label="Monthly units" value={opportunity.monthlyUnits.toLocaleString("en-IN")} />
            <SnapshotTile label="Annualised revenue" value={formatINRCompact(opportunity.annualisedValuePaise)} />
            <SnapshotTile label="Pipeline value" value={formatINRCompact(valueOf(opportunity))} tone="accent" />
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <div className="panel p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="panel-title">Deterministic score</span>
                <Badge tone="accent"><ShieldCheck size={9} /> engine</Badge>
              </div>
              <div className="flex items-center gap-3">
                <ScoreDial score={opportunity.overallScore} size={68} />
                <div className="flex-1 space-y-0.5">
                  {[
                    ["demand", "Demand", 20],
                    ["margin", "Margin", 15],
                    ["risk", "Risk", 10],
                  ].map(([key, label, weight]) => (
                    <FactorBar
                      key={key as string}
                      label={label as string}
                      value={
                        key === "demand"
                          ? opportunity.demandScore
                          : key === "margin"
                            ? opportunity.marginScore
                            : opportunity.riskScore
                      }
                      weight={weight as number}
                    />
                  ))}
                </div>
              </div>
              <div className="mt-2 text-[10px] leading-relaxed text-terminal-faint">
                Stored demand/margin/risk pillars. Risk is resilience (100 = lowest risk). Full weighted breakdown
                is in the evidence record.
              </div>
            </div>

            <div className="panel p-3">
              <span className="panel-title">Financial snapshot</span>
              <div className="mt-1.5">
                <MetricRow label="Landed cost" value={formatINR(opportunity.landedCostPaise)} />
                <MetricRow label="Selling price" value={formatINR(opportunity.sellingPricePaise)} />
                <MetricRow label="Working capital" value={formatINR(opportunity.workingCapitalPaise)} />
                <MetricRow label="Monthly revenue" value={formatINR(opportunity.expectedMonthlyRevenuePaise)} />
                <MetricRow label="Annualised revenue" value={formatINR(opportunity.annualisedValuePaise)} />
              </div>
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <div className="panel p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="panel-title">Primary company</span>
                {opportunity.company ? (
                  <Link
                    href={`/company-intelligence?companyId=${opportunity.company.id}`}
                    className="link font-mono text-[9px] uppercase tracking-wider"
                  >
                    dossier <ChevronRight size={9} />
                  </Link>
                ) : null}
              </div>
              {opportunity.company ? (
                <div>
                  <div className="text-[12.5px] text-terminal-text">{opportunity.company.legalName}</div>
                  <div className="mt-1 font-mono text-[10px] text-terminal-muted">
                    {[opportunity.company.city, opportunity.company.state].filter(Boolean).join(", ") || "Location unknown"}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {opportunity.company.isBuyer ? <Badge tone="blue">buyer</Badge> : null}
                    {opportunity.company.isSupplier ? <Badge tone="violet">supplier</Badge> : null}
                    {opportunity.company.businessType ? <Badge tone="muted">{opportunity.company.businessType}</Badge> : null}
                  </div>
                  {opportunity.company.website ? (
                    <a
                      href={opportunity.company.website}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="link mt-2 inline-flex items-center gap-1 break-all text-[10px]"
                    >
                      {opportunity.company.website} <ExternalLink size={9} />
                    </a>
                  ) : null}
                </div>
              ) : (
                <p className="text-[11px] text-terminal-faint">No company linked. Edit this deal to attach one.</p>
              )}
            </div>

            <div className="panel p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="panel-title">Matched tender</span>
                {opportunity.tender ? <DeadlineBadge days={daysUntil(opportunity.tender.submissionDeadline)} /> : null}
              </div>
              {opportunity.tender ? (
                <div>
                  <div className="font-mono text-[10px] text-terminal-amber">{opportunity.tender.tenderRefNumber}</div>
                  <div className="mt-1 text-[11px] text-terminal-muted">{opportunity.tender.issuingAuthority}</div>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <MetricRow label="Est. value" value={formatINR(opportunity.tender.estimatedValuePaise, { decimals: false })} />
                    <MetricRow label="EMD" value={formatINR(opportunity.tender.emdPaise, { decimals: false })} />
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-2 border-t border-terminal-lineSoft pt-1.5 font-mono text-[9.5px] text-terminal-faint">
                    <span>{formatDate(opportunity.tender.submissionDeadline)}</span>
                    <span>{countdownLabel(opportunity.tender.submissionDeadline)}</span>
                  </div>
                  {opportunity.tender.sourceUri ? (
                    <a
                      href={opportunity.tender.sourceUri}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="link mt-2 inline-flex items-center gap-1 text-[10px]"
                    >
                      source notice <ExternalLink size={9} />
                    </a>
                  ) : null}
                </div>
              ) : (
                <p className="text-[11px] text-terminal-faint">No tender linked to this opportunity.</p>
              )}
            </div>
          </div>

          {opportunity.hsCode ? <TradeMatch hsCode={opportunity.hsCode} /> : null}

          <div className="panel">
            <details>
              <summary className="flex cursor-pointer items-center justify-between gap-2 border-b border-terminal-line px-3 py-2">
                <span className="font-mono text-[10px] uppercase tracking-wider text-terminal-muted">
                  Add manual evidence
                </span>
                <span className="font-mono text-[9px] text-terminal-faint">notes, URL, call outcome</span>
              </summary>
              <div className="p-3">
                <EvidenceForm target={{ opportunityId: opportunity.id }} onSaved={onEvidenceAdded} compact />
              </div>
            </details>
          </div>

          <div className="panel">
            <div className="panel-header">
              <div>
                <h3 className="panel-title">Evidence & citations</h3>
                <p className="mt-0.5 text-[10.5px] text-terminal-faint">
                  {opportunity.evidence.length} records — every claim must have a source.
                </p>
              </div>
              <Badge tone="blue"><FileText size={9} /> traceable</Badge>
            </div>
            <div className="divide-y divide-terminal-lineSoft">
              {opportunity.evidence.length === 0 ? (
                <EmptyState
                  title="No evidence attached"
                  description="Do not pursue an opportunity without citations. Attach at least one source record."
                  icon={TriangleAlert}
                />
              ) : (
                opportunity.evidence.map((evidence) => (
                  <div key={evidence.id} className="p-3">
                    <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
                      <SourceTag type={evidence.dataSourceType} />
                      <ConfidenceBadge level={evidence.confidenceLevel} />
                      <span className="ml-auto font-mono text-[9px] text-terminal-faint">
                        {formatDateTime(evidence.capturedAt)}
                      </span>
                    </div>
                    <p className="text-[11.5px] leading-relaxed text-terminal-text">{evidence.claimText}</p>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[9.5px] text-terminal-faint">
                      <span>{evidence.sourceName ?? "unspecified source"}</span>
                      {evidence.sourceUri ? (
                        evidence.sourceUri.startsWith("internal://") ? (
                          <span className="text-terminal-faint/80">{evidence.sourceUri}</span>
                        ) : (
                          <a
                            href={evidence.sourceUri}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="link inline-flex items-center gap-1 break-all"
                          >
                            {evidence.sourceUri} <ExternalLink size={8} />
                          </a>
                        )
                      ) : null}
                      <span>confidence {evidence.confidenceScore}/100</span>
                    </div>
                    {evidence.dataSourceType === "TEST_FIXTURE" ? (
                      <div className="mt-1 flex items-center gap-1 font-mono text-[9px] text-terminal-amber/80">
                        <FlaskConical size={9} /> fixture record — replace with live source before acting.
                      </div>
                    ) : null}
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <Link href={reevaluateHref(opportunity)} className="btn-secondary">
              <BarChart3 size={12} /> New scenario
            </Link>
            <Link href={`/trade-intelligence?hsCode=${opportunity.hsCode ?? ""}`} className="btn-secondary">
              <BarChart3 size={12} /> Trade profile
            </Link>
            <button type="button" onClick={onClose} className="btn-ghost">
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function TradeStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded border border-terminal-line bg-terminal-bg px-2 py-1.5">
      <div className="truncate font-mono text-[8.5px] uppercase tracking-[0.08em] text-terminal-faint">{label}</div>
      <div className="num mt-0.5 truncate text-[11.5px] text-terminal-text">{value}</div>
    </div>
  );
}

function reevaluateHref(opportunity: OpportunityDTO): string {
  const params = new URLSearchParams();
  if (opportunity.tender?.id) params.set("tenderId", opportunity.tender.id);
  if (opportunity.company?.id) params.set("companyId", opportunity.company.id);
  if (opportunity.product?.id) params.set("productId", opportunity.product.id);
  else if (opportunity.hsCode) params.set("hsCode", opportunity.hsCode);
  const query = params.toString();
  return `/evaluator${query ? `?${query}` : ""}`;
}

function SnapshotTile({
  label,
  value,
  tone = "default",
}: {
  label: string;
  value: string;
  tone?: "default" | "accent" | "danger";
}) {
  return (
    <div className="rounded border border-terminal-line bg-terminal-panel px-2.5 py-2">
      <div className="font-mono text-[8.5px] uppercase tracking-[0.1em] text-terminal-faint">{label}</div>
      <div
        className={cn(
          "num mt-0.5 text-[13px] font-medium",
          tone === "accent" ? "text-terminal-accent" : tone === "danger" ? "text-terminal-danger" : "text-terminal-text",
        )}
      >
        {value}
      </div>
    </div>
  );
}

function TradeMatch({ hsCode }: { hsCode: string }) {
  const [aggregate, setAggregate] = useState<TradeAggregate | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetch(`/api/trade?hsCode=${encodeURIComponent(hsCode)}`)
      .then(async (response) => {
        const payload = (await response.json()) as { aggregate?: TradeAggregate; error?: string };
        if (!response.ok || !payload.aggregate) throw new Error(payload.error ?? `HTTP ${response.status}`);
        if (!cancelled) setAggregate(payload.aggregate);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Trade lookup failed");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [hsCode]);

  return (
    <div className="panel p-3">
      <div className="mb-2 flex items-center justify-between">
        <span className="panel-title">Matched trade data · HS {hsCode}</span>
        <Link href={`/trade-intelligence?hsCode=${hsCode}`} className="link font-mono text-[9px] uppercase tracking-wider">
          full profile <ChevronRight size={9} />
        </Link>
      </div>
      {loading ? (
        <p className="text-[11px] text-terminal-faint">Loading trade aggregate…</p>
      ) : error ? (
        <p className="text-[11px] text-terminal-danger">{error}</p>
      ) : !aggregate?.hasData ? (
        <p className="text-[11px] text-terminal-faint">
          No trade flows stored for HS {hsCode}. Import DGCIS CSV or fetch Comtrade data in Trade Intelligence.
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <TradeStat label={`Imports ${aggregate.years.at(-1) ?? ""}`} value={formatINRCompact(aggregate.latestImportPaise)} />
          <TradeStat
            label="Import CAGR"
            value={aggregate.importCagrBp === null ? "—" : formatPctBpPlain(aggregate.importCagrBp)}
          />
          <TradeStat label="Import dependency" value={formatPctBpPlain(aggregate.importDependencyBp)} />
          <TradeStat label="Top supplier" value={aggregate.topSuppliers[0]?.name ?? "—"} />
        </div>
      )}
    </div>
  );
}
