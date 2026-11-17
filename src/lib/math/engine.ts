/**
 * BidZilla deterministic financial engine.
 *
 * DESIGN RULES
 * - All monetary values are integer **paise** (1 INR = 100 paise).
 * - All percentages are integer **basis points** (1% = 100 bp).
 * - Intermediate products use BigInt, then are narrowed to safe integers.
 *   There is therefore no floating-point accumulation anywhere in the
 *   landed-cost, margin, working-capital or scoring formulas.
 * - Every function is pure and framework-free so it can run in the browser
 *   for live recalculation and on the server for persistence/ranking.
 */

export const BP_DENOMINATOR = 10_000;
/** Social Welfare Surcharge default: 10% of Basic Customs Duty. */
export const SWS_DEFAULT_BP_OF_BCD = 1_000;
export const DAYS_PER_MONTH = 30;

export class EngineInputError extends Error {
  readonly field: string;
  constructor(field: string, message: string) {
    super(`${field}: ${message}`);
    this.name = "EngineInputError";
    this.field = field;
  }
}

/* -------------------------------------------------------------------------- */
/* Integer primitives                                                         */
/* -------------------------------------------------------------------------- */

function assertSafeInt(value: number, field: string, min = 0): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new EngineInputError(field, "must be a finite number");
  }
  if (!Number.isInteger(value)) {
    throw new EngineInputError(
      field,
      "must be an integer (paise for money, basis points for percentages). Round at the UI boundary.",
    );
  }
  if (!Number.isSafeInteger(value)) {
    throw new EngineInputError(field, "exceeds safe integer range");
  }
  if (value < min) {
    throw new EngineInputError(field, `must be >= ${min}`);
  }
  return value;
}

/** Divide BigInt half-away-from-zero, exactly. */
function divRoundBig(numerator: bigint, denominator: bigint): bigint {
  if (denominator === 0n) {
    throw new EngineInputError("denominator", "division by zero");
  }
  const negative = numerator < 0n !== denominator < 0n;
  const n = numerator < 0n ? -numerator : numerator;
  const d = denominator < 0n ? -denominator : denominator;
  const quotient = (n + d / 2n) / d;
  return negative ? -quotient : quotient;
}

/**
 * Exact `round(a * b / d)` half-away-from-zero using BigInt intermediates.
 * This is the only rounding primitive used by the financial formulas.
 */
export function mulDivRound(a: number, b: number, d: number): number {
  if (!Number.isFinite(a) || !Number.isFinite(b) || !Number.isFinite(d)) {
    throw new EngineInputError("mulDivRound", "arguments must be finite");
  }
  if (!Number.isSafeInteger(a) || !Number.isSafeInteger(b)) {
    throw new EngineInputError("mulDivRound", "arguments must be safe integers");
  }
  if (d === 0) throw new EngineInputError("mulDivRound", "division by zero");
  if (!Number.isSafeInteger(d)) throw new EngineInputError("mulDivRound", "divisor must be a safe integer");
  const result = divRoundBig(BigInt(a) * BigInt(b), BigInt(d));
  const asNumber = Number(result);
  if (!Number.isSafeInteger(asNumber)) {
    throw new EngineInputError("mulDivRound", "result exceeds safe integer range");
  }
  return asNumber;
}

/** Exact integer multiplication with a safe-integer guard. */
function safeMul(a: number, b: number, field: string): number {
  const result = a * b;
  if (!Number.isSafeInteger(result)) {
    throw new EngineInputError(field, "exceeds safe integer range");
  }
  return result;
}

export function clampInt(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, Math.round(value)));
}

/** Convert a rupee amount (allow 2 decimals) to integer paise without float drift. */
export function rupeesToPaise(rupees: number): number {
  if (!Number.isFinite(rupees)) throw new EngineInputError("rupees", "must be finite");
  return Math.round(rupees * 100);
}

export function paiseToRupees(paise: number): number {
  return paise / 100;
}

/* -------------------------------------------------------------------------- */
/* Landed cost                                                                */
/* -------------------------------------------------------------------------- */

export interface LandedCostInput {
  /** Cost, insurance and freight, in paise per unit. */
  cifPaise: number;
  /** Basic Customs Duty rate in basis points (e.g. 10% = 1000). */
  bcdRateBp: number;
  /** Social Welfare Surcharge as % of BCD, in bp. Defaults to 10%. */
  swsRateBpOfBcd?: number;
  /** Port / clearing / handling charges per unit, in paise. */
  portHandlingPaise?: number;
  /** Any additional duty (e.g. IGST cash-out) per unit, in paise. */
  additionalDutyPaise?: number;
}

export interface LandedCostResult {
  cifPaise: number;
  bcdRateBp: number;
  swsRateBpOfBcd: number;
  bcdPaise: number;
  swsPaise: number;
  portHandlingPaise: number;
  additionalDutyPaise: number;
  /** CIF + BCD + SWS + port/handling + additional duty. */
  landedCostPaise: number;
  /** Total duties + charges as a percentage of CIF, in bp. */
  effectiveDutyBp: number;
}

/**
 * Landed cost = CIF + BCD + SWS (10% of BCD by default) + Port/Clearing Handling.
 */
export function computeLandedCost(input: LandedCostInput): LandedCostResult {
  const cif = assertSafeInt(input.cifPaise, "cifPaise");
  const bcdRate = assertSafeInt(input.bcdRateBp, "bcdRateBp");
  const swsRate = assertSafeInt(input.swsRateBpOfBcd ?? SWS_DEFAULT_BP_OF_BCD, "swsRateBpOfBcd");
  const portHandling = assertSafeInt(input.portHandlingPaise ?? 0, "portHandlingPaise");
  const additionalDuty = assertSafeInt(input.additionalDutyPaise ?? 0, "additionalDutyPaise");

  const bcdPaise = mulDivRound(cif, bcdRate, BP_DENOMINATOR);
  const swsPaise = mulDivRound(bcdPaise, swsRate, BP_DENOMINATOR);
  const landedCostPaise = cif + bcdPaise + swsPaise + portHandling + additionalDuty;
  const effectiveDutyBp = cif === 0 ? 0 : mulDivRound(landedCostPaise - cif, BP_DENOMINATOR, cif);

  return {
    cifPaise: cif,
    bcdRateBp: bcdRate,
    swsRateBpOfBcd: swsRate,
    bcdPaise,
    swsPaise,
    portHandlingPaise: portHandling,
    additionalDutyPaise: additionalDuty,
    landedCostPaise,
    effectiveDutyBp,
  };
}

/** Derive CIF from FOB + freight + insurance (all paise). */
export function computeCif(
  fobPaise: number,
  freightPaise = 0,
  insurancePaise = 0,
): { cifPaise: number; fobPaise: number; freightPaise: number; insurancePaise: number } {
  const fob = assertSafeInt(fobPaise, "fobPaise");
  const freight = assertSafeInt(freightPaise, "freightPaise");
  const insurance = assertSafeInt(insurancePaise, "insurancePaise");
  return { fobPaise: fob, freightPaise: freight, insurancePaise: insurance, cifPaise: fob + freight + insurance };
}

/* -------------------------------------------------------------------------- */
/* Gross margin                                                               */
/* -------------------------------------------------------------------------- */

export interface MarginInput {
  sellingPricePaise: number;
  landedCostPaise: number;
}

export interface MarginResult {
  sellingPricePaise: number;
  landedCostPaise: number;
  /** Selling price - landed cost. */
  grossMarginPaise: number;
  /** Gross margin as % of selling price, in bp. */
  marginPctBp: number;
  /** Markup as % of landed cost, in bp. */
  markupPctBp: number;
}

export function computeGrossMargin(input: MarginInput): MarginResult {
  const selling = assertSafeInt(input.sellingPricePaise, "sellingPricePaise");
  const landed = assertSafeInt(input.landedCostPaise, "landedCostPaise");
  const grossMarginPaise = selling - landed;
  const marginPctBp = selling === 0 ? 0 : mulDivRound(grossMarginPaise, BP_DENOMINATOR, selling);
  const markupPctBp = landed === 0 ? 0 : mulDivRound(grossMarginPaise, BP_DENOMINATOR, landed);
  return { sellingPricePaise: selling, landedCostPaise: landed, grossMarginPaise, marginPctBp, markupPctBp };
}

/* -------------------------------------------------------------------------- */
/* Cash conversion cycle & working capital                                    */
/* -------------------------------------------------------------------------- */

export interface WorkingCapitalInput {
  receivableDays: number;
  stockDays: number;
  payableDays: number;
  /** Cost of goods sold per 30-day month, in paise. */
  monthlyCogsPaise: number;
}

export interface WorkingCapitalResult {
  receivableDays: number;
  stockDays: number;
  payableDays: number;
  /** Receivable days + stock days - payable days. May be negative (cash-positive). */
  cashConversionCycleDays: number;
  monthlyCogsPaise: number;
  /** (CCC / 30) * monthly COGS, rounded to the nearest paise, half away from zero. */
  workingCapitalPaise: number;
}

/**
 * Working capital = (Receivable Days + Stock Days - Payable Days) / 30 * Monthly COGS
 */
export function computeWorkingCapital(input: WorkingCapitalInput): WorkingCapitalResult {
  const receivableDays = assertSafeInt(input.receivableDays, "receivableDays");
  const stockDays = assertSafeInt(input.stockDays, "stockDays");
  const payableDays = assertSafeInt(input.payableDays, "payableDays");
  const monthlyCogs = assertSafeInt(input.monthlyCogsPaise, "monthlyCogsPaise");

  const cashConversionCycleDays = receivableDays + stockDays - payableDays;
  const workingCapitalPaise = mulDivRound(cashConversionCycleDays, monthlyCogs, DAYS_PER_MONTH);

  return {
    receivableDays,
    stockDays,
    payableDays,
    cashConversionCycleDays,
    monthlyCogsPaise: monthlyCogs,
    workingCapitalPaise,
  };
}

/* -------------------------------------------------------------------------- */
/* Multi-factor opportunity scoring                                           */
/* -------------------------------------------------------------------------- */

export const SCORE_FACTORS = [
  "demand",
  "revenue",
  "margin",
  "competition",
  "entry",
  "capital",
  "repeat",
  "risk",
] as const;

export type ScoreFactor = (typeof SCORE_FACTORS)[number];
export type ScoringFactors = Record<ScoreFactor, number>;

/**
 * Weights from the BidZilla scorecard (must sum to 10,000 bp = 100%).
 * Polarity: every factor is 0..100 where 100 is most favourable.
 *  - competition: 100 = least competitive pressure
 *  - entry:       100 = easiest market entry
 *  - capital:     100 = lowest working-capital burden
 *  - risk:        100 = lowest commercial/regulatory risk
 */
export const SCORE_WEIGHTS_BP: Record<ScoreFactor, number> = {
  demand: 2_000,
  revenue: 1_500,
  margin: 1_500,
  competition: 1_000,
  entry: 1_000,
  capital: 1_000,
  repeat: 1_000,
  risk: 1_000,
};

export type ScoreBand = "PRIORITY" | "STRONG" | "WATCH" | "PASS";

export interface OpportunityScore {
  overall: number;
  band: ScoreBand;
  factors: ScoringFactors;
  /** Weighted contribution to the overall score, in hundredths of a point. */
  contributionsHundredths: Record<ScoreFactor, number>;
  weightsBp: Record<ScoreFactor, number>;
}

export function bandForScore(overall: number): ScoreBand {
  if (overall >= 80) return "PRIORITY";
  if (overall >= 65) return "STRONG";
  if (overall >= 50) return "WATCH";
  return "PASS";
}

/**
 * Weighted sum with a single rounding step:
 *   overall = Σ(factor × weight) / 100
 * Contributions are kept in hundredths so the UI can display 2 decimals with
 * no drift, and the returned `overall` is an integer 0..100.
 */
export function scoreOpportunity(factors: ScoringFactors): OpportunityScore {
  const contributionsHundredths = {} as Record<ScoreFactor, number>;
  const normalizedFactors = {} as ScoringFactors;
  let totalHundredths = 0;

  for (const factor of SCORE_FACTORS) {
    const raw = factors[factor];
    if (typeof raw !== "number" || !Number.isFinite(raw)) {
      throw new EngineInputError(factor, "score factor must be a finite number");
    }
    const normalized = clampInt(raw, 0, 100);
    normalizedFactors[factor] = normalized;
    // weightBp / 100 = weight in hundredths of a point per factor point.
    const hundredths = normalized * (SCORE_WEIGHTS_BP[factor] / 100);
    contributionsHundredths[factor] = hundredths;
    totalHundredths += hundredths;
  }

  if (!Number.isSafeInteger(totalHundredths)) {
    throw new EngineInputError("scoreOpportunity", "score overflow");
  }

  const overall = Math.round(totalHundredths / 100);

  return {
    overall,
    band: bandForScore(overall),
    factors: normalizedFactors,
    contributionsHundredths,
    weightsBp: { ...SCORE_WEIGHTS_BP },
  };
}

export interface FactorOverrides {
  demand?: number;
  revenue?: number;
  competition?: number;
  entry?: number;
  repeat?: number;
  risk?: number;
}

export interface FactorDerivationInput {
  marginPctBp: number;
  monthlyRevenuePaise: number;
  workingCapitalPaise: number;
  overrides?: FactorOverrides;
}

export interface FactorDerivation {
  factors: ScoringFactors;
  /** Explains which factors were derived vs analyst-supplied (for the UI/audit trail). */
  derived: Record<ScoreFactor, boolean>;
}

const NEUTRAL_FACTOR = 50;
const REVENUE_TIERS_PAISE: Array<{ max: number; score: number }> = [
  { max: 1_00_00_000, score: 20 }, // < ₹1 lakh / month
  { max: 5_00_00_000, score: 35 }, // < ₹5 lakh
  { max: 25_00_00_000, score: 50 }, // < ₹25 lakh
  { max: 1_00_00_00_000, score: 65 }, // < ₹1 crore
  { max: 5_00_00_00_000, score: 80 }, // < ₹5 crore
  { max: Number.MAX_SAFE_INTEGER, score: 95 },
];

function revenueTierScore(monthlyRevenuePaise: number): number {
  for (const tier of REVENUE_TIERS_PAISE) {
    if (monthlyRevenuePaise < tier.max) return tier.score;
  }
  return 95;
}

/**
 * Deterministically derives scorecard factors from deal economics.
 * Analyst may override competitive/entry/repeat/demand/risk factors, but
 * margin, revenue and capital factors always come from computed financials.
 */
export function deriveScoringFactors(input: FactorDerivationInput): FactorDerivation {
  const marginFactor = clampInt(input.marginPctBp / 100, 0, 100);
  const revenueFactor = revenueTierScore(Math.max(0, input.monthlyRevenuePaise));

  const capitalFactor =
    input.monthlyRevenuePaise > 0
      ? clampInt(
          100 -
            Math.round(
              (Math.abs(input.workingCapitalPaise) * 100) / input.monthlyRevenuePaise,
            ),
          0,
          100,
        )
      : 0;

  const o = input.overrides ?? {};
  const factors: ScoringFactors = {
    demand: clampInt(o.demand ?? NEUTRAL_FACTOR, 0, 100),
    revenue: clampInt(o.revenue ?? revenueFactor, 0, 100),
    margin: clampInt(marginFactor, 0, 100),
    competition: clampInt(o.competition ?? NEUTRAL_FACTOR, 0, 100),
    entry: clampInt(o.entry ?? NEUTRAL_FACTOR, 0, 100),
    capital: clampInt(capitalFactor, 0, 100),
    repeat: clampInt(o.repeat ?? NEUTRAL_FACTOR, 0, 100),
    risk: clampInt(o.risk ?? NEUTRAL_FACTOR, 0, 100),
  };

  return {
    factors,
    derived: {
      demand: o.demand === undefined,
      revenue: o.revenue === undefined,
      margin: true,
      competition: o.competition === undefined,
      entry: o.entry === undefined,
      capital: true,
      repeat: o.repeat === undefined,
      risk: o.risk === undefined,
    },
  };
}

/* -------------------------------------------------------------------------- */
/* Full deal evaluation                                                       */
/* -------------------------------------------------------------------------- */

export interface DealAssumptions {
  unitCifPaise: number;
  bcdRateBp: number;
  swsRateBpOfBcd?: number;
  portHandlingPerUnitPaise: number;
  additionalDutyPerUnitPaise?: number;
  sellingPricePerUnitPaise: number;
  monthlyUnits: number;
  receivableDays: number;
  stockDays: number;
  payableDays: number;
  factorOverrides?: FactorOverrides;
}

export interface DealEvaluation {
  landedCost: LandedCostResult;
  margin: MarginResult;
  workingCapital: WorkingCapitalResult;
  score: OpportunityScore;
  derivedFactors: FactorDerivation;
  /** Selling price × monthly units. */
  expectedMonthlyRevenuePaise: number;
  /** Gross margin × monthly units. */
  monthlyGrossProfitPaise: number;
  /** Expected monthly revenue × 12. */
  annualisedRevenuePaise: number;
  /** Gross margin × monthly units × 12. */
  annualisedGrossProfitPaise: number;
  /** Landed cost × monthly units. */
  monthlyCogsPaise: number;
}

/**
 * Single deterministic entry point used by the evaluator UI, the API and the
 * seeding/ranking jobs. No LLM involvement, no hidden state.
 */
export function evaluateDeal(input: DealAssumptions): DealEvaluation {
  const monthlyUnits = assertSafeInt(input.monthlyUnits, "monthlyUnits");
  const selling = assertSafeInt(input.sellingPricePerUnitPaise, "sellingPricePerUnitPaise");

  const landedCost = computeLandedCost({
    cifPaise: input.unitCifPaise,
    bcdRateBp: input.bcdRateBp,
    swsRateBpOfBcd: input.swsRateBpOfBcd,
    portHandlingPaise: input.portHandlingPerUnitPaise,
    additionalDutyPaise: input.additionalDutyPerUnitPaise,
  });

  const margin = computeGrossMargin({
    sellingPricePaise: selling,
    landedCostPaise: landedCost.landedCostPaise,
  });

  const monthlyCogsPaise = safeMul(landedCost.landedCostPaise, monthlyUnits, "monthlyCogsPaise");
  const workingCapital = computeWorkingCapital({
    receivableDays: input.receivableDays,
    stockDays: input.stockDays,
    payableDays: input.payableDays,
    monthlyCogsPaise,
  });

  const expectedMonthlyRevenuePaise = safeMul(selling, monthlyUnits, "expectedMonthlyRevenuePaise");
  const monthlyGrossProfitPaise = safeMul(margin.grossMarginPaise, monthlyUnits, "monthlyGrossProfitPaise");

  const derivedFactors = deriveScoringFactors({
    marginPctBp: margin.marginPctBp,
    monthlyRevenuePaise: expectedMonthlyRevenuePaise,
    workingCapitalPaise: workingCapital.workingCapitalPaise,
    overrides: input.factorOverrides,
  });

  return {
    landedCost,
    margin,
    workingCapital,
    score: scoreOpportunity(derivedFactors.factors),
    derivedFactors,
    expectedMonthlyRevenuePaise,
    monthlyGrossProfitPaise,
    annualisedRevenuePaise: safeMul(expectedMonthlyRevenuePaise, 12, "annualisedRevenuePaise"),
    annualisedGrossProfitPaise: safeMul(monthlyGrossProfitPaise, 12, "annualisedGrossProfitPaise"),
    monthlyCogsPaise,
  };
}

/* -------------------------------------------------------------------------- */
/* Ranking helpers                                                            */
/* -------------------------------------------------------------------------- */

export interface RankableOpportunity {
  id: string;
  overallScore?: number;
  marginPctBp?: number;
  expectedMonthlyRevenuePaise?: number | bigint | null;
  status?: string;
}

/**
 * Ranks opportunities by overall score, then margin, then revenue.
 * Fully deterministic (stable tie-break on id).
 */
export function rankOpportunities<T extends RankableOpportunity>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const scoreDiff = (b.overallScore ?? 0) - (a.overallScore ?? 0);
    if (scoreDiff !== 0) return scoreDiff;
    const marginDiff = (b.marginPctBp ?? 0) - (a.marginPctBp ?? 0);
    if (marginDiff !== 0) return marginDiff;
    const aRev = Number(a.expectedMonthlyRevenuePaise ?? 0);
    const bRev = Number(b.expectedMonthlyRevenuePaise ?? 0);
    if (bRev !== aRev) return bRev - aRev;
    return a.id.localeCompare(b.id);
  });
}

/* -------------------------------------------------------------------------- */
/* Growth analytics (display-only; single float operation)                    */
/* -------------------------------------------------------------------------- */

/** Compound annual growth rate in bp. Returns null for non-positive base/periods. */
export function computeCagrBp(
  startValue: number,
  endValue: number,
  periods: number,
): number | null {
  if (startValue <= 0 || endValue < 0 || periods <= 0) return null;
  if (!Number.isFinite(startValue) || !Number.isFinite(endValue)) return null;
  const growth = Math.pow(endValue / startValue, 1 / periods) - 1;
  return Math.round(growth * BP_DENOMINATOR);
}

/** Share of a total in bp, exact integer division with half-up rounding. */
export function shareBp(part: number, total: number): number {
  if (total <= 0) return 0;
  return mulDivRound(part, BP_DENOMINATOR, total);
}
