"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BookOpenCheck,
  Calculator,
  Coins,
  Info,
  Landmark,
  Percent,
  Save,
  ShieldCheck,
  Timer,
  TriangleAlert,
  Wallet,
} from "lucide-react";
import {
  evaluateDeal,
  SCORE_WEIGHTS_BP,
  type DealAssumptions,
  type DealEvaluation,
  type ScoreFactor,
} from "@/lib/math/engine";
import { formatINR, formatPctBpPlain, formatQuantity, cn } from "@/lib/format";
import {
  OPPORTUNITY_TYPES,
  OPPORTUNITY_TYPE_LABELS,
  PIPELINE_STAGES,
  STAGE_META,
  type OpportunityType,
  type PipelineStage,
} from "@/lib/domain";
import {
  Badge,
  FactorBar,
  MetricRow,
  Notice,
  PageHeader,
  Panel,
  ScoreDial,
  SectionLabel,
  SourceTag,
} from "@/components/ui";

export interface EvaluatorPrefill {
  tenderId: string | null;
  tenderTitle: string | null;
  tenderAuthority: string | null;
  tenderValuePaise: number | null;
  tenderDeadline: string | null;
  productId: string | null;
  hsCode: string | null;
  companyId: string | null;
}

interface CompanyOption {
  id: string;
  legalName: string;
  tradeName: string | null;
  city: string | null;
  state: string | null;
  businessType: string | null;
}
interface ProductOption {
  id: string;
  hsCode: string;
  title: string;
  category: string;
  typicalMarginBp: number;
  isImportDependent: boolean;
}
interface TenderOption {
  id: string;
  tenderRefNumber: string;
  title: string;
  issuingAuthority: string;
  estimatedValuePaise: number | null;
  submissionDeadline: string | null;
}

interface FormState {
  title: string;
  opportunityType: string;
  status: string;
  companyId: string;
  productId: string;
  tenderId: string;
  hsCode: string;
  unitCif: string;
  bcdPct: string;
  swsPct: string;
  handling: string;
  additionalDuty: string;
  selling: string;
  units: string;
  ar: number;
  stock: number;
  ap: number;
  demand: number;
  competition: number;
  entry: number;
  repeat: number;
  risk: number;
}

function parsePaise(value: string): number | null {
  const cleaned = value.replace(/[₹,\s]/g, "");
  if (!/^\d+(\.\d{0,2})?$/.test(cleaned)) return null;
  const [major, minor = ""] = cleaned.split(".");
  const paise = Number(major) * 100 + Number(minor.padEnd(2, "0"));
  return Number.isSafeInteger(paise) ? paise : null;
}

function parseBp(value: string): number | null {
  const cleaned = value.replace(/[%,\s]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const percent = Number(cleaned);
  if (percent > 100) return null;
  return Math.round(percent * 100);
}

function parseUnits(value: string): number | null {
  const cleaned = value.replace(/[,\s]/g, "");
  if (!/^\d+$/.test(cleaned)) return null;
  const units = Number(cleaned);
  return Number.isSafeInteger(units) && units > 0 ? units : null;
}

const MANUAL_FACTORS: Array<{
  key: "demand" | "competition" | "entry" | "repeat" | "risk";
  label: string;
  hint: string;
}> = [
  { key: "demand", label: "Demand", hint: "Verified demand signal from tenders/buyers (100 = strongest)." },
  { key: "competition", label: "Competition", hint: "100 = least competitive pressure." },
  { key: "entry", label: "Entry", hint: "100 = easiest route to market." },
  { key: "repeat", label: "Repeat", hint: "100 = highly recurring order pattern." },
  { key: "risk", label: "Risk", hint: "100 = lowest commercial/regulatory risk (resilience)." },
];

type ComputeState =
  | { ok: true; evaluation: DealEvaluation; assumptions: DealAssumptions }
  | { ok: false; error: string };

export function EvaluatorClient({
  companies,
  products,
  tenders,
  prefill,
}: {
  companies: CompanyOption[];
  products: ProductOption[];
  tenders: TenderOption[];
  prefill: EvaluatorPrefill;
}) {
  const initialTender = tenders.find((t) => t.id === prefill.tenderId);
  const initialProduct = products.find((p) => p.id === prefill.productId);
  const [form, setForm] = useState<FormState>({
    title: prefill.tenderTitle ?? "",
    opportunityType: prefill.tenderId ? "TENDER" : "IMPORT_DISTRIBUTION",
    status: "DISCOVERED",
    companyId: prefill.companyId ?? "",
    productId: prefill.productId ?? "",
    tenderId: prefill.tenderId ?? "",
    hsCode: prefill.hsCode ?? initialProduct?.hsCode ?? "",
    unitCif: "46.00",
    bcdPct: "10",
    swsPct: "10",
    handling: "3.50",
    additionalDuty: "0",
    selling: "74.00",
    units: "9000",
    ar: 60,
    stock: 45,
    ap: 30,
    demand: 60,
    competition: 50,
    entry: 55,
    repeat: 55,
    risk: 50,
  });

  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saved, setSaved] = useState<{ id: string; title: string; score: number } | null>(null);

  const selectedTender = tenders.find((t) => t.id === form.tenderId) ?? null;
  const selectedProduct = products.find((p) => p.id === form.productId) ?? null;

  const computed: ComputeState = useMemo(() => {
    const unitCifPaise = parsePaise(form.unitCif);
    const bcdRateBp = parseBp(form.bcdPct);
    const swsRateBpOfBcd = parseBp(form.swsPct);
    const portHandling = parsePaise(form.handling);
    const additionalDuty = parsePaise(form.additionalDuty);
    const selling = parsePaise(form.selling);
    const units = parseUnits(form.units);

    if (unitCifPaise === null) return { ok: false, error: "CIF per unit must be a valid amount (max 2 decimals)." };
    if (bcdRateBp === null) return { ok: false, error: "BCD must be a percentage between 0 and 100." };
    if (swsRateBpOfBcd === null) return { ok: false, error: "SWS must be a percentage between 0 and 100." };
    if (portHandling === null) return { ok: false, error: "Port/clearing handling must be a valid amount." };
    if (additionalDuty === null) return { ok: false, error: "Additional duty must be a valid amount." };
    if (selling === null || selling <= 0) return { ok: false, error: "Selling price must be greater than zero." };
    if (units === null) return { ok: false, error: "Monthly units must be a positive whole number." };

    const assumptions: DealAssumptions = {
      unitCifPaise,
      bcdRateBp,
      swsRateBpOfBcd,
      portHandlingPerUnitPaise: portHandling,
      additionalDutyPerUnitPaise: additionalDuty,
      sellingPricePerUnitPaise: selling,
      monthlyUnits: units,
      receivableDays: form.ar,
      stockDays: form.stock,
      payableDays: form.ap,
      factorOverrides: {
        demand: form.demand,
        competition: form.competition,
        entry: form.entry,
        repeat: form.repeat,
        risk: form.risk,
      },
    };

    try {
      return { ok: true, assumptions, evaluation: evaluateDeal(assumptions) };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : "Unable to evaluate this deal." };
    }
  }, [form]);

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((current) => ({ ...current, [key]: value }));
    setSaved(null);
    setSaveError(null);
  }

  function onProductChange(id: string) {
    const product = products.find((p) => p.id === id);
    setForm((current) => ({
      ...current,
      productId: id,
      hsCode: product?.hsCode ?? current.hsCode,
      opportunityType: product?.isImportDependent ? "IMPORT_DISTRIBUTION" : current.opportunityType,
    }));
    setSaved(null);
  }

  function onTenderChange(id: string) {
    const tender = tenders.find((t) => t.id === id);
    setForm((current) => ({
      ...current,
      tenderId: id,
      title:
        current.title.trim() === "" && tender
          ? tender.title
          : current.title || tender?.title || "",
      opportunityType: tender ? "TENDER" : current.opportunityType,
    }));
    setSaved(null);
  }

  async function saveDeal() {
    if (!computed.ok) return;
    if (form.title.trim().length < 3) {
      setSaveError("Give the deal a title (at least 3 characters) before saving.");
      return;
    }
    setSaving(true);
    setSaveError(null);
    try {
      const response = await fetch("/api/opportunities", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: form.title.trim(),
          opportunityType: form.opportunityType,
          status: form.status,
          primaryCompanyId: form.companyId || undefined,
          productId: form.productId || undefined,
          tenderId: form.tenderId || undefined,
          hsCode: /^\d{2,8}$/.test(form.hsCode) ? form.hsCode : undefined,
          assumptions: computed.assumptions,
        }),
      });
      const payload = (await response.json()) as {
        opportunity?: { id: string; title: string; overallScore: number };
        error?: string;
      };
      if (!response.ok || !payload.opportunity) {
        throw new Error(payload.error ?? `Save failed with HTTP ${response.status}`);
      }
      setSaved({
        id: payload.opportunity.id,
        title: payload.opportunity.title,
        score: payload.opportunity.overallScore,
      });
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "Unable to save this deal.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <PageHeader
        kicker="Module M1 · deterministic math workbench"
        title="Deal Evaluator"
        description="Model import landed cost, gross margin, cash conversion and multi-factor opportunity score. All arithmetic runs in integer paise/basis points in a pure TypeScript engine — the server recomputes every number before it is persisted."
        actions={
          <>
            <Badge tone="accent">
              <ShieldCheck size={10} /> no LLM arithmetic
            </Badge>
            <Link href="/pipeline" className="btn-secondary">
              Pipeline <ArrowRight size={12} />
            </Link>
          </>
        }
      />

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* ------------------------------- inputs ------------------------------ */}
        <div className="space-y-4 xl:col-span-7">
          <Panel title="Deal context" subtitle="Link the evaluation to a real tender, product and counterparty.">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="field-label" htmlFor="deal-title">
                  Deal title
                </label>
                <input
                  id="deal-title"
                  className="input"
                  value={form.title}
                  onChange={(e) => update("title", e.target.value)}
                  placeholder="e.g. IV cannulae — AIIMS Delhi rate contract"
                />
              </div>
              <div>
                <label className="field-label" htmlFor="deal-type">
                  Opportunity type
                </label>
                <select
                  id="deal-type"
                  className="select"
                  value={form.opportunityType}
                  onChange={(e) => update("opportunityType", e.target.value)}
                >
                  {OPPORTUNITY_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {OPPORTUNITY_TYPE_LABELS[type]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="field-label" htmlFor="deal-status">
                  Initial pipeline stage
                </label>
                <select
                  id="deal-status"
                  className="select"
                  value={form.status}
                  onChange={(e) => update("status", e.target.value)}
                >
                  {PIPELINE_STAGES.filter((s) => s !== "ARCHIVED").map((stage) => (
                    <option key={stage} value={stage}>
                      {STAGE_META[stage].label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="field-label" htmlFor="deal-company">
                  Primary company
                </label>
                <select
                  id="deal-company"
                  className="select"
                  value={form.companyId}
                  onChange={(e) => update("companyId", e.target.value)}
                >
                  <option value="">— none —</option>
                  {companies.map((company) => (
                    <option key={company.id} value={company.id}>
                      {company.legalName}
                      {company.city ? ` · ${company.city}` : ""}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="field-label" htmlFor="deal-product">
                  Product master
                </label>
                <select
                  id="deal-product"
                  className="select"
                  value={form.productId}
                  onChange={(e) => onProductChange(e.target.value)}
                >
                  <option value="">— none —</option>
                  {products.map((product) => (
                    <option key={product.id} value={product.id}>
                      {product.hsCode} · {product.title}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="field-label" htmlFor="deal-tender">
                  Linked tender
                </label>
                <select
                  id="deal-tender"
                  className="select"
                  value={form.tenderId}
                  onChange={(e) => onTenderChange(e.target.value)}
                >
                  <option value="">— none —</option>
                  {tenders.map((tender) => (
                    <option key={tender.id} value={tender.id}>
                      {tender.tenderRefNumber} · {tender.title.slice(0, 55)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="field-label" htmlFor="deal-hs">
                  HS code (2–8 digits)
                </label>
                <input
                  id="deal-hs"
                  className="input"
                  value={form.hsCode}
                  onChange={(e) => update("hsCode", e.target.value.replace(/[^\d]/g, "").slice(0, 8))}
                  placeholder="901839"
                />
              </div>
            </div>

            {selectedTender ? (
              <div className="mt-3 rounded border border-terminal-line bg-terminal-bg p-2.5">
                <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] text-terminal-muted">
                  <Landmark size={11} className="text-terminal-amber" />
                  {selectedTender.issuingAuthority}
                  <Badge tone="amber">{selectedTender.tenderRefNumber}</Badge>
                </div>
                <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-terminal-faint">
                  <span>
                    Estimated value{" "}
                    <span className="num text-terminal-text">{formatINR(selectedTender.estimatedValuePaise)}</span>
                  </span>
                  <span>
                    Saves pipeline value from tender estimate (server-side).
                  </span>
                </div>
              </div>
            ) : null}
          </Panel>

          <Panel
            title="Import economics"
            subtitle="Per-unit assumptions. Money is converted to integer paise at the input boundary."
            actions={<Badge tone="blue"><Coins size={10} /> INR</Badge>}
          >
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <MoneyField id="evaluator-cif" label="CIF per unit" value={form.unitCif} onChange={(v) => update("unitCif", v)} hint="FOB + freight + insurance" />
              <MoneyField id="evaluator-selling" label="Selling price / unit" value={form.selling} onChange={(v) => update("selling", v)} hint="Your ex-warehouse price" />
              <div>
                <label className="field-label" htmlFor="units">
                  Monthly units
                </label>
                <input
                  id="units"
                  className="input"
                  inputMode="numeric"
                  value={form.units}
                  onChange={(e) => update("units", e.target.value.replace(/[^\d,]/g, ""))}
                />
                <p className="mt-1 text-[10px] text-terminal-faint">Volume drives COGS and working capital.</p>
              </div>
              <div className="sm:col-span-2 lg:col-span-3">
                <div className="divider mb-3" />
                <SectionLabel right={<Badge tone="muted">duty stack</Badge>}>Customs & clearing</SectionLabel>
              </div>
              <MoneyField id="evaluator-handling" label="Port / clearing handling" value={form.handling} onChange={(v) => update("handling", v)} hint="Per unit" />
              <MoneyField id="evaluator-additional" label="Additional duty" value={form.additionalDuty} onChange={(v) => update("additionalDuty", v)} hint="Per unit (optional)" />
              <div>
                <label className="field-label" htmlFor="bcd">
                  Basic Customs Duty · {form.bcdPct}%
                </label>
                <input
                  id="bcd"
                  type="range"
                  min={0}
                  max={40}
                  step={0.5}
                  value={Number(form.bcdPct) || 0}
                  onChange={(e) => update("bcdPct", e.target.value)}
                  className="mt-2"
                />
                <input
                  className="input mt-2"
                  inputMode="decimal"
                  value={form.bcdPct}
                  onChange={(e) => update("bcdPct", e.target.value)}
                  aria-label="Basic customs duty percent"
                />
              </div>
              <div>
                <label className="field-label" htmlFor="sws">
                  SWS (as % of BCD) · {form.swsPct}%
                </label>
                <input
                  id="sws"
                  type="range"
                  min={0}
                  max={20}
                  step={0.5}
                  value={Number(form.swsPct) || 0}
                  onChange={(e) => update("swsPct", e.target.value)}
                  className="mt-2"
                />
                <input
                  className="input mt-2"
                  inputMode="decimal"
                  value={form.swsPct}
                  onChange={(e) => update("swsPct", e.target.value)}
                  aria-label="Social welfare surcharge percent of BCD"
                />
              </div>
              <div className="hidden lg:block" />
              <div className="rounded border border-terminal-line bg-terminal-bg px-2.5 py-2">
                <div className="font-mono text-[9px] uppercase tracking-wider text-terminal-faint">Landed cost / unit</div>
                <div className="num mt-0.5 text-[15px] font-semibold text-terminal-accent">
                  {computed.ok ? formatINR(computed.evaluation.landedCost.landedCostPaise) : "—"}
                </div>
              </div>
            </div>
          </Panel>

          <Panel title="Working capital & credit cycle" subtitle="Working capital = (Receivable + Stock − Payable) / 30 × monthly COGS.">
            <div className="grid gap-4 sm:grid-cols-3">
              <DaySlider label="Receivable days" value={form.ar} onChange={(v) => update("ar", v)} />
              <DaySlider label="Stock days" value={form.stock} onChange={(v) => update("stock", v)} />
              <DaySlider label="Payable days" value={form.ap} onChange={(v) => update("ap", v)} />
            </div>
            <div className="mt-3 grid grid-cols-2 gap-3 rounded border border-terminal-line bg-terminal-bg px-3 py-2.5 sm:grid-cols-3">
              <div>
                <div className="font-mono text-[9px] uppercase tracking-wider text-terminal-faint">Cash conversion cycle</div>
                <div className="num mt-0.5 text-[15px] text-terminal-text">
                  {computed.ok ? `${computed.evaluation.workingCapital.cashConversionCycleDays} days` : "—"}
                </div>
              </div>
              <div>
                <div className="font-mono text-[9px] uppercase tracking-wider text-terminal-faint">Working capital</div>
                <div
                  className={cn(
                    "num mt-0.5 text-[15px]",
                    computed.ok && computed.evaluation.workingCapital.workingCapitalPaise < 0
                      ? "text-terminal-accent"
                      : "text-terminal-amber",
                  )}
                >
                  {computed.ok ? formatINR(computed.evaluation.workingCapital.workingCapitalPaise) : "—"}
                </div>
              </div>
              <div>
                <div className="font-mono text-[9px] uppercase tracking-wider text-terminal-faint">Monthly COGS</div>
                <div className="num mt-0.5 text-[15px] text-terminal-text">
                  {computed.ok ? formatINR(computed.evaluation.monthlyCogsPaise) : "—"}
                </div>
              </div>
            </div>
          </Panel>

          <Panel
            title="Scorecard inputs"
            subtitle="Manual factors only. Margin, revenue and capital factors are always derived from the financial model."
          >
            <div className="grid gap-4 sm:grid-cols-2">
              {MANUAL_FACTORS.map((factor) => (
                <div key={factor.key}>
                  <div className="mb-1 flex items-baseline justify-between gap-2">
                    <label className="field-label mb-0" htmlFor={`factor-${factor.key}`}>
                      {factor.label}
                    </label>
                    <span className="num text-[12px] text-terminal-accent">{form[factor.key]}</span>
                  </div>
                  <input
                    id={`factor-${factor.key}`}
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={form[factor.key]}
                    onChange={(e) => update(factor.key, Number(e.target.value))}
                  />
                  <p className="mt-1 text-[10px] leading-snug text-terminal-faint">{factor.hint}</p>
                </div>
              ))}
            </div>
            <div className="mt-4 rounded border border-terminal-line bg-terminal-bg p-3">
              <div className="mb-2 font-mono text-[9px] uppercase tracking-[0.14em] text-terminal-faint">
                Deterministic factor weights
              </div>
              <div className="grid grid-cols-4 gap-2 font-mono text-[10px] text-terminal-muted sm:grid-cols-8">
                {(Object.keys(SCORE_WEIGHTS_BP) as ScoreFactor[]).map((factor) => (
                  <div key={factor} className="flex flex-col gap-0.5">
                    <span className="uppercase tracking-wider text-terminal-faint">{factor}</span>
                    <span className="num text-terminal-text">{SCORE_WEIGHTS_BP[factor] / 100}%</span>
                  </div>
                ))}
              </div>
            </div>
          </Panel>
        </div>

        {/* ------------------------------- results ----------------------------- */}
        <div className="space-y-4 xl:col-span-5">
          <div className="xl:sticky xl:top-5 xl:space-y-4">
            {computed.ok ? (
              <Panel
                title="Live evaluation"
                subtitle="Recalculated in your browser on every keystroke; re-verified server-side on save."
                actions={<Badge tone="accent">integer math</Badge>}
              >
                <div className="flex items-center justify-between gap-4 border-b border-terminal-line pb-4">
                  <div>
                    <div className="font-mono text-[9px] uppercase tracking-[0.16em] text-terminal-faint">Opportunity score</div>
                    <div className="mt-1 flex items-baseline gap-2">
                      <span className="num text-3xl font-semibold text-terminal-text">
                        {computed.evaluation.score.overall}
                      </span>
                      <span className="text-[11px] text-terminal-muted">/100</span>
                      <Badge
                        tone={
                          computed.evaluation.score.band === "PRIORITY"
                            ? "accent"
                            : computed.evaluation.score.band === "STRONG"
                              ? "blue"
                              : computed.evaluation.score.band === "WATCH"
                                ? "amber"
                                : "danger"
                        }
                      >
                        {computed.evaluation.score.band}
                      </Badge>
                    </div>
                  </div>
                  <ScoreDial score={computed.evaluation.score.overall} size={70} />
                </div>

                <div className="mt-3 space-y-0.5">
                  {(
                    [
                      ["demand", "Demand", 20],
                      ["revenue", "Revenue", 15],
                      ["margin", "Margin", 15],
                      ["competition", "Competition", 10],
                      ["entry", "Entry", 10],
                      ["capital", "Capital", 10],
                      ["repeat", "Repeat", 10],
                      ["risk", "Risk", 10],
                    ] as Array<[ScoreFactor, string, number]>
                  ).map(([key, label, weight]) => (
                    <FactorBar
                      key={key}
                      label={label}
                      value={computed.evaluation.score.factors[key]}
                      weight={weight}
                    />
                  ))}
                </div>
                <div className="mt-2 flex gap-3 text-[9px] leading-relaxed text-terminal-faint">
                  <Info size={10} className="mt-0.5 shrink-0" />
                  <span>
                    Revenue/margin/capital factors derived from financials. Other factors are analyst inputs.
                  </span>
                </div>

                <div className="mt-4 border-t border-terminal-line pt-3">
                  <SectionLabel right={<Badge tone="muted">per unit</Badge>}>Landed cost build-up</SectionLabel>
                  <MetricRow label="CIF" value={formatINR(computed.evaluation.landedCost.cifPaise)} />
                  <MetricRow
                    label={`BCD @ ${formatPctBpPlain(computed.evaluation.landedCost.bcdRateBp)}`}
                    value={formatINR(computed.evaluation.landedCost.bcdPaise)}
                  />
                  <MetricRow
                    label={`SWS @ ${formatPctBpPlain(computed.evaluation.landedCost.swsRateBpOfBcd)} of BCD`}
                    value={formatINR(computed.evaluation.landedCost.swsPaise)}
                  />
                  <MetricRow label="Port / clearing" value={formatINR(computed.evaluation.landedCost.portHandlingPaise)} />
                  <MetricRow label="Additional duty" value={formatINR(computed.evaluation.landedCost.additionalDutyPaise)} />
                  <div className="flex items-baseline justify-between gap-3 pt-2">
                    <span className="font-mono text-[10px] uppercase tracking-wider text-terminal-accent">Landed cost</span>
                    <span className="num text-[14px] font-semibold text-terminal-accent">
                      {formatINR(computed.evaluation.landedCost.landedCostPaise)}
                    </span>
                  </div>
                  <div className="mt-0.5 text-right font-mono text-[9px] text-terminal-faint">
                    effective duty {formatPctBpPlain(computed.evaluation.landedCost.effectiveDutyBp)} of CIF
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-2 gap-3">
                  <div className="rounded border border-terminal-line bg-terminal-bg p-2.5">
                    <div className="flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-wider text-terminal-faint">
                      <Percent size={10} /> Gross margin
                    </div>
                    <div className="num mt-1 text-lg font-semibold text-terminal-text">
                      {formatPctBpPlain(computed.evaluation.margin.marginPctBp)}
                    </div>
                    <div className="num text-[10px] text-terminal-muted">
                      {formatINR(computed.evaluation.margin.grossMarginPaise)} / unit
                    </div>
                  </div>
                  <div className="rounded border border-terminal-line bg-terminal-bg p-2.5">
                    <div className="flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-wider text-terminal-faint">
                      <Wallet size={10} /> Working capital
                    </div>
                    <div className="num mt-1 text-lg font-semibold text-terminal-text">
                      {formatINR(computed.evaluation.workingCapital.workingCapitalPaise, { decimals: false })}
                    </div>
                    <div className="num text-[10px] text-terminal-muted">
                      {computed.evaluation.workingCapital.cashConversionCycleDays} day cycle
                    </div>
                  </div>
                </div>

                <div className="mt-3 border-t border-terminal-line pt-3">
                  <SectionLabel right={<Badge tone="muted">{formatQuantity(computed.assumptions.monthlyUnits)} u/mo</Badge>}>
                    Monthly & annualised
                  </SectionLabel>
                  <MetricRow label="Monthly revenue" value={formatINR(computed.evaluation.expectedMonthlyRevenuePaise)} />
                  <MetricRow label="Monthly gross profit" value={formatINR(computed.evaluation.monthlyGrossProfitPaise)} />
                  <MetricRow label="Annualised revenue" value={formatINR(computed.evaluation.annualisedRevenuePaise)} />
                  <MetricRow label="Annualised gross profit" value={formatINR(computed.evaluation.annualisedGrossProfitPaise)} />
                  <MetricRow
                    label={selectedTender ? "Tender pipeline value" : "Default pipeline value"}
                    value={formatINR(selectedTender?.estimatedValuePaise ?? computed.evaluation.annualisedRevenuePaise)}
                  />
                </div>

                <button
                  type="button"
                  onClick={saveDeal}
                  disabled={saving || form.title.trim().length < 3}
                  className="btn-primary mt-4 w-full"
                >
                  <Save size={13} /> {saving ? "Saving…" : "Save deal to pipeline"}
                </button>
                {saved ? (
                  <div className="mt-2">
                    <Notice tone="accent" title="Saved to pipeline">
                      {saved.title} · score {saved.score}/100.{" "}
                      <Link href="/pipeline" className="link">
                        Open pipeline →
                      </Link>
                    </Notice>
                  </div>
                ) : null}
                {saveError ? (
                  <div className="mt-2">
                    <Notice tone="danger" title="Save failed">
                      {saveError}
                    </Notice>
                  </div>
                ) : null}
                <p className="mt-2 text-[9.5px] leading-relaxed text-terminal-faint">
                  Saving writes the deal, its financial snapshot and four derived-calculation evidence records to
                  SQLite. Reload-safe.
                </p>
              </Panel>
            ) : (
              <Panel title="Live evaluation">
                <Notice tone="danger" title="Input required">
                  {computed.error}
                </Notice>
              </Panel>
            )}

            <Panel
              title="Evidence preview"
              subtitle="Every saved opportunity carries these citations in evidence_records."
              actions={<Badge tone="blue"><BookOpenCheck size={10} /> audit</Badge>}
            >
              <ul className="space-y-2.5">
                <EvidenceLine
                  label="Landed cost"
                  text="CIF + BCD + SWS (10% of BCD) + port handling — integer paise engine."
                />
                <EvidenceLine label="Gross margin" text="Selling price − landed cost; margin % on sales." />
                <EvidenceLine
                  label="Working capital"
                  text="(Receivable + stock − payable) / 30 × monthly COGS."
                />
                <EvidenceLine label="Score" text="Weighted 8-factor calculation, one rounding step." />
                {selectedTender ? (
                  <li className="flex items-start gap-2">
                    <SourceTag type="TEST_FIXTURE" className="mt-0.5 shrink-0" />
                    <span className="text-[10.5px] leading-snug text-terminal-muted">
                      Tender {selectedTender.tenderRefNumber} citation is attached when this tender is linked.
                    </span>
                  </li>
                ) : null}
              </ul>
              {selectedProduct ? (
                <div className="mt-3 rounded border border-terminal-line bg-terminal-bg p-2.5 text-[10.5px] leading-relaxed text-terminal-muted">
                  <span className="font-mono text-[9px] uppercase tracking-wider text-terminal-faint">Product reference </span>
                  <br />
                  HS {selectedProduct.hsCode} · {selectedProduct.title}
                  <div className="mt-1 flex items-center gap-2">
                    <Badge tone={selectedProduct.isImportDependent ? "amber" : "muted"}>
                      {selectedProduct.isImportDependent ? "import dependent" : "domestic"}
                    </Badge>
                    <span>typical margin {formatPctBpPlain(selectedProduct.typicalMarginBp)}</span>
                  </div>
                </div>
              ) : null}
            </Panel>

            <div className="flex items-start gap-2 rounded border border-terminal-line bg-terminal-panel/60 px-3 py-2 text-[10px] leading-relaxed text-terminal-faint">
              <TriangleAlert size={12} className="mt-0.5 shrink-0 text-terminal-amber" />
              <span>
                Duty rates, prices and demand factors are analyst assumptions. BidZilla computes the consequences
                deterministically; it does not verify the assumptions. Attach source evidence before committing capital.
              </span>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

function MoneyField({
  id,
  label,
  value,
  onChange,
  hint,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  hint?: string;
}) {
  return (
    <div>
      <label className="field-label flex items-center justify-between gap-2" htmlFor={id}>
        <span>{label}</span>
        <span className="text-terminal-faint/70">INR</span>
      </label>
      <input
        id={id}
        className="input"
        inputMode="decimal"
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/[^\d.,]/g, ""))}
      />
      {hint ? <p className="mt-1 text-[10px] text-terminal-faint">{hint}</p> : null}
    </div>
  );
}

function DaySlider({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between gap-2">
        <span className="field-label mb-0">{label}</span>
        <span className="num text-[12px] text-terminal-text">{value}d</span>
      </div>
      <input
        type="range"
        min={0}
        max={180}
        step={1}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <div className="mt-1 flex justify-between font-mono text-[9px] text-terminal-faint">
        <span>0</span>
        <span>180</span>
      </div>
    </div>
  );
}

function EvidenceLine({ label, text }: { label: string; text: string }) {
  return (
    <li className="flex items-start gap-2">
      <SourceTag type="DERIVED_CALCULATION" className="mt-0.5 shrink-0" />
      <span className="text-[10.5px] leading-snug text-terminal-muted">
        <span className="font-medium text-terminal-text">{label}:</span> {text}
      </span>
    </li>
  );
}
