import type { Metadata } from "next";
import Link from "next/link";
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  BadgeIndianRupee,
  Building2,
  CalendarClock,
  Database,
  FileSearch2,
  FlaskConical,
  Gauge,
  Globe2,
  KanbanSquare,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Target,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { getDashboardData } from "@/lib/queries";
import { LiveSyncButton } from "@/components/live-sync-button";
import { adapterStatuses } from "@/lib/domain";
import {
  countdownLabel,
  daysUntil,
  formatDate,
  formatDateTime,
  formatINR,
  formatINRCompact,
  formatPctBpPlain,
  cn,
} from "@/lib/format";
import { STAGE_META, type PipelineStage } from "@/lib/domain";
import {
  Badge,
  DeadlineBadge,
  EmptyState,
  Panel,
  ScoreBadge,
  ScoreDial,
  SectionLabel,
  SourceTag,
  StatTile,
} from "@/components/ui";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Command Dashboard" };

export default async function DashboardPage() {
  const data = await getDashboardData();
  const adapters = adapterStatuses();
  const now = new Date();
  const urgentCount = data.urgentTenders.length;
  const fixtureEvidence = data.allOpportunities.some((o) =>
    o.evidence.some((e) => e.dataSourceType === "TEST_FIXTURE"),
  );
  const pipelineStages: PipelineStage[] = ["DISCOVERED", "RESEARCHING", "VALIDATING", "CONTACTING", "WON", "ARCHIVED"];

  return (
    <>
      <header className="mb-5 flex flex-col gap-3 border-b border-terminal-line pb-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="mb-1 flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.2em] text-terminal-accent/80">
            <span className="h-px w-5 bg-terminal-accent/50" />
            Command dashboard · module E
          </div>
          <h1 className="flex items-center gap-2 text-xl font-semibold tracking-tight text-terminal-text lg:text-2xl">
            <Gauge size={22} className="text-terminal-accent" />
            Commercial Intelligence Terminal
          </h1>
          <p className="mt-1.5 max-w-3xl text-[12.5px] leading-relaxed text-terminal-muted">
            Ranked, evidence-backed opportunities across Indian procurement, HS-code trade and company discovery.
            Financials and scores are computed by a deterministic engine — never by an LLM.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="accent">
            <ShieldCheck size={10} /> deterministic core
          </Badge>
          <Badge tone="muted">{formatDate(now)}</Badge>
          <Link href="/evaluator" className="btn-primary">
            New evaluation <ArrowRight size={12} />
          </Link>
        </div>
      </header>

      {fixtureEvidence ? (
        <div className="mb-4 flex items-start gap-2 rounded border border-terminal-amber/25 bg-terminal-amber/[0.05] px-3 py-2 text-[11px] leading-relaxed text-terminal-amber">
          <FlaskConical size={13} className="mt-0.5 shrink-0" />
          <span>
            This database contains <strong>[TEST_FIXTURE]</strong> records for UI demonstration. They are tagged at the
            company, tender, trade and evidence level. Run real ingests before making commercial decisions.
          </span>
        </div>
      ) : null}

      <div className="mb-4 flex flex-col gap-2 rounded border border-terminal-line bg-terminal-panel/70 px-3 py-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[9.5px] uppercase tracking-wider text-terminal-faint">
          <span className="flex items-center gap-1.5 text-terminal-accent">
            <Activity size={11} /> live trade feed
          </span>
          {data.tradeFlowCount > 0 ? (
            <>
              <span>{data.tradeFlowCount.toLocaleString("en-IN")} rows</span>
              <span>{data.tradeHsCodes.length} HS codes</span>
              <span>captured {formatDateTime(data.lastTradeCapturedAt)}</span>
              <span className="text-terminal-faint/70">sync: manual · PowerStation managed</span>
            </>
          ) : (
            <span>no rows yet — run `npm run live:sync`</span>
          )}
          <span className="text-terminal-faint/60">· buyers: OpenStreetMap on demand · tenders: Pipeworx + Gujarat live</span>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <LiveSyncButton />
          <Link href="/trade-intelligence" className="link font-mono text-[9px] uppercase tracking-wider">
            inspect live trade →
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile
          label="Active opportunities"
          value={data.activeOpportunities.length.toString().padStart(2, "0")}
          sub={`${data.allOpportunities.length} total · ${data.stageCounts.WON ?? 0} won`}
          icon={Target}
          tone="accent"
          href="/pipeline"
        />
        <StatTile
          label="Pipeline value (INR)"
          value={formatINRCompact(data.pipelineValuePaise)}
          sub={`Won ${formatINRCompact(data.wonValuePaise)} · active stages only`}
          icon={BadgeIndianRupee}
          tone="blue"
          href="/pipeline"
        />
        <StatTile
          label="Urgent tenders (<7d)"
          value={urgentCount.toString().padStart(2, "0")}
          sub={`${data.activeTenderCount} tracked notices total`}
          icon={CalendarClock}
          tone={urgentCount > 0 ? "amber" : "muted"}
          href="/tender-hunter"
        />
        <StatTile
          label="High-margin imports"
          value={data.highMarginImports.length.toString().padStart(2, "0")}
          sub="Import distribution ≥ 25% gross margin"
          icon={TrendingUp}
          tone="violet"
          href="/trade-intelligence"
        />
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-12">
        <div className="space-y-4 xl:col-span-8">
          <Panel
            title="Today's best opportunities"
            subtitle="Ranked by the deterministic 8-factor score, then margin and revenue."
            actions={
              <Link href="/pipeline" className="link font-mono text-[9px] uppercase tracking-wider">
                open pipeline <ArrowRight size={9} />
              </Link>
            }
          >
            {data.bestOpportunities.length === 0 ? (
              <EmptyState
                title="No active opportunities"
                description="Evaluate a deal or convert a tender to start building the pipeline."
                icon={Target}
                action={
                  <Link href="/evaluator" className="btn-primary">
                    Open Deal Evaluator
                  </Link>
                }
              />
            ) : (
              <div className="divide-y divide-terminal-lineSoft">
                {data.bestOpportunities.map((opp, index) => {
                  const deadline = opp.tender?.submissionDeadline ?? null;
                  const days = daysUntil(deadline);
                  return (
                    <div key={opp.id} className="flex flex-col gap-2 py-2.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center">
                      <div className="flex min-w-0 flex-1 items-start gap-3">
                        <span className="mt-0.5 w-5 shrink-0 font-mono text-[11px] text-terminal-faint">
                          {(index + 1).toString().padStart(2, "0")}
                        </span>
                        <div className="min-w-0">
                          <Link href={`/pipeline?opp=${opp.id}`} className="block text-[12.5px] font-medium leading-snug text-terminal-text hover:text-terminal-accent">
                            {opp.title}
                          </Link>
                          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-[9px] text-terminal-faint">
                            <span>{opp.company?.legalName ?? "no company"}</span>
                            {opp.hsCode ? <span>· HS {opp.hsCode}</span> : null}
                            <span>· {opp.status.toLowerCase()}</span>
                            {deadline ? <span className="text-terminal-amber">· closes in {countdownLabel(deadline)}</span> : null}
                          </div>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-3 pl-8 sm:pl-0">
                        <div className="text-right">
                          <div className="num text-[12px] text-terminal-text">{formatINRCompact(opp.pipelineValuePaise ?? opp.annualisedValuePaise)}</div>
                          <div className="num text-[9px] text-terminal-accent">{formatPctBpPlain(opp.marginPctBp)} margin</div>
                        </div>
                        <ScoreBadge score={opp.overallScore} />
                        <ScoreDial score={opp.overallScore} size={44} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Panel>

          <div className="grid gap-3 sm:grid-cols-2">
            <Panel title="Urgent tender deadlines" subtitle="≤ 7 days · IST" actions={<Badge tone="amber">{urgentCount}</Badge>}>
              {data.urgentTenders.length === 0 ? (
                <p className="py-3 text-center text-[11px] text-terminal-faint">No tenders closing in 7 days.</p>
              ) : (
                <div className="space-y-1.5">
                  {data.urgentTenders.map((tender) => {
                    const days = daysUntil(tender.submissionDeadline);
                    return (
                      <div key={tender.id} className="rounded border border-terminal-line bg-terminal-bg px-2.5 py-2">
                        <div className="flex items-start justify-between gap-2">
                          <span className="font-mono text-[9.5px] text-terminal-amber">{tender.tenderRefNumber}</span>
                          <DeadlineBadge days={days} />
                        </div>
                        <div className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-terminal-text">{tender.title}</div>
                        <div className="mt-1 flex items-center justify-between gap-2 font-mono text-[9px] text-terminal-faint">
                          <span>
                            {tender.emdPaise === null
                              ? "EMD n/a"
                              : `${formatINR(tender.emdPaise, { decimals: false })} EMD`}
                          </span>
                          <Link
                            href={tender.opportunityId ? `/pipeline?opp=${tender.opportunityId}` : `/evaluator?tenderId=${tender.id}`}
                            className="link inline-flex items-center gap-0.5"
                          >
                            {tender.opportunityId ? "open deal" : "convert"} <ArrowUpRight size={8} />
                          </Link>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </Panel>

            <Panel title="High-margin import watch" subtitle="Import-dependent categories with ≥25% modelled margin.">
              {data.highMarginImports.length === 0 ? (
                <div className="py-2">
                  <p className="text-[11px] text-terminal-faint">
                    No active import-distribution opportunity currently clears the 25% margin threshold.
                  </p>
                  <Link href="/trade-intelligence" className="btn-secondary mt-2">
                    <Globe2 size={11} /> Inspect trade data
                  </Link>
                </div>
              ) : (
                <div className="space-y-1.5">
                  {data.highMarginImports.map((opp) => (
                    <Link
                      key={opp.id}
                      href="/pipeline"
                      className="block rounded border border-terminal-line bg-terminal-bg px-2.5 py-2 transition hover:border-terminal-faint"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="line-clamp-1 text-[11px] text-terminal-text">{opp.title}</span>
                        <span className="num shrink-0 text-[11px] text-terminal-accent">{formatPctBpPlain(opp.marginPctBp)}</span>
                      </div>
                      <div className="mt-0.5 font-mono text-[9px] text-terminal-faint">
                        HS {opp.hsCode ?? "—"} · landed {formatINRCompact(opp.landedCostPaise)} · WC{" "}
                        {formatINRCompact(opp.workingCapitalPaise)}
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </Panel>
          </div>

          <Panel title="Pipeline funnel" subtitle="Stage distribution and value across all opportunities.">
            <div className="grid grid-cols-3 gap-2 lg:grid-cols-6">
              {pipelineStages.map((stage) => {
                const count = data.stageCounts[stage] ?? 0;
                const value = data.allOpportunities
                  .filter((o) => o.status === stage)
                  .reduce((sum, o) => sum + (o.pipelineValuePaise ?? o.annualisedValuePaise ?? 0), 0);
                return (
                  <Link
                    key={stage}
                    href="/pipeline"
                    className="rounded border border-terminal-line bg-terminal-bg px-2 py-2 transition hover:border-terminal-faint"
                  >
                    <div className="flex items-center gap-1 font-mono text-[9px] uppercase tracking-wider text-terminal-faint">
                      <span className={cn("h-1.5 w-1.5 rounded-full", STAGE_META[stage].dot)} />
                      {STAGE_META[stage].label}
                    </div>
                    <div className="num mt-1 text-lg font-semibold text-terminal-text">{count}</div>
                    <div className="num text-[9px] text-terminal-faint">{formatINRCompact(value)}</div>
                  </Link>
                );
              })}
            </div>
          </Panel>
        </div>

        <div className="space-y-4 xl:col-span-4">
          <Panel title="System capability" subtitle="Adapters are configuration-gated, not simulated.">
            <div className="space-y-2">
              {adapters.map((adapter) => (
                <div key={adapter.id} className="flex items-start justify-between gap-2 rounded border border-terminal-line bg-terminal-bg px-2.5 py-2">
                  <div className="min-w-0">
                    <div className="font-mono text-[10px] text-terminal-text">{adapter.name}</div>
                    <div className="mt-0.5 text-[9.5px] leading-snug text-terminal-faint">{adapter.note}</div>
                  </div>
                  <Badge
                    tone={adapter.state === "READY" ? "accent" : adapter.state === "LIMITED" ? "blue" : "amber"}
                    className="shrink-0"
                  >
                    {adapter.state.toLowerCase()}
                  </Badge>
                </div>
              ))}
            </div>
            <p className="mt-2 flex items-start gap-1.5 text-[9.5px] leading-relaxed text-terminal-faint">
              <ShieldAlert size={11} className="mt-0.5 shrink-0 text-terminal-amber" />
              CPPP&apos;s legacy RSS was retired and its SPA API is encrypted/token-gated; configure an authorised feed or ingest saved XML.
            </p>
          </Panel>

          <Panel title="Intelligence inventory">
            <div className="space-y-1">
              <InventoryRow icon={Database} label="Products (HS catalog)" value={data.productCount} href="/trade-intelligence" />
              <InventoryRow icon={Building2} label="Companies in directory" value={data.companyCount} href="/company-intelligence" />
              <InventoryRow icon={FileSearch2} label="Tenders tracked" value={data.activeTenderCount} href="/tender-hunter" />
              <InventoryRow icon={Globe2} label="HS codes with trade data" value={data.tradeHsCodes.length} href="/trade-intelligence" />
              <InventoryRow icon={KanbanSquare} label="Opportunities evaluated" value={data.allOpportunities.length} href="/pipeline" />
              <InventoryRow icon={Activity} label="Evidence records" value={data.evidenceCount} href="/pipeline" />
            </div>
          </Panel>

          <Panel title="HS-code quick access">
            {data.tradeHsCodes.length === 0 ? (
              <p className="text-[11px] text-terminal-faint">
                No trade data. Fetch Comtrade or ingest DGCIS CSV in Trade Intelligence.
              </p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {data.tradeHsCodes.map((hs) => (
                  <Link
                    key={hs}
                    href={`/trade-intelligence?hsCode=${hs}`}
                    className="chip border-terminal-line bg-terminal-bg text-terminal-muted transition hover:border-terminal-blue/40 hover:text-terminal-blue"
                  >
                    HS {hs}
                  </Link>
                ))}
              </div>
            )}
          </Panel>

          <Panel title="Data quality posture">
            <SourceTag type="DERIVED_CALCULATION" />
            <p className="mt-1.5 text-[10px] leading-relaxed text-terminal-muted">
              Financial figures carry HIGH-confidence derived-calculation citations. External facts carry API/CSV
              citations with capture timestamps and confidence scores. Fixtures are LOW confidence and labelled.
            </p>
            <div className="mt-2 border-t border-terminal-line pt-2">
              <SectionLabel right={<Badge tone="accent">integer paise</Badge>}>Ledger unit</SectionLabel>
              <div className="flex items-center gap-2 text-[10px] text-terminal-faint">
                <Wallet size={11} /> All money stored and calculated in integer paise; percentages in basis points.
              </div>
            </div>
          </Panel>

          <div className="rounded border border-terminal-accent/20 bg-terminal-accent/[0.04] p-3">
            <div className="flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-wider text-terminal-accent">
              <Sparkles size={11} /> next action
            </div>
            <p className="mt-1 text-[10.5px] leading-relaxed text-terminal-muted">
              Qualify the top-ranked opportunity: verify its company, attach a contact citation, then move it to
              Researching.
            </p>
            <Link href="/pipeline" className="btn-primary mt-2 w-full">
              Work the pipeline <ArrowRight size={11} />
            </Link>
          </div>
        </div>
      </div>
    </>
  );
}

function InventoryRow({
  icon: Icon,
  label,
  value,
  href,
}: {
  icon: typeof Database;
  label: string;
  value: number;
  href: string;
}) {
  return (
    <Link
      href={href}
      className="flex items-center justify-between gap-2 border-b border-terminal-lineSoft py-1.5 last:border-b-0 hover:text-terminal-accent"
    >
      <span className="flex items-center gap-1.5 text-[10.5px] text-terminal-muted">
        <Icon size={11} className="text-terminal-faint" /> {label}
      </span>
      <span className="num text-[11px] text-terminal-text">{value}</span>
    </Link>
  );
}
