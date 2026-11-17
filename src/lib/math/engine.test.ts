import { describe, expect, it } from "vitest";
import {
  BP_DENOMINATOR,
  EngineInputError,
  SCORE_WEIGHTS_BP,
  computeCagrBp,
  computeCif,
  computeGrossMargin,
  computeLandedCost,
  computeWorkingCapital,
  deriveScoringFactors,
  evaluateDeal,
  mulDivRound,
  rankOpportunities,
  rupeesToPaise,
  scoreOpportunity,
  shareBp,
} from "./engine";

/**
 * All expected values below are hand-computed integers (paise / basis points).
 * No test uses approximate equality for money or percentages: the engine must
 * be bit-exact.
 */
describe("integer primitives", () => {
  it("rounds half away from zero exactly", () => {
    expect(mulDivRound(5, 1, 2)).toBe(3);
    expect(mulDivRound(-5, 1, 2)).toBe(-3);
    expect(mulDivRound(4, 1, 2)).toBe(2);
    expect(mulDivRound(999, 1, 30)).toBe(33);
    expect(mulDivRound(1_000_000_000, 1850, 10_000)).toBe(185_000_000);
  });

  it("rejects non-integer and negative money inputs", () => {
    expect(() => mulDivRound(1.5, 2, 3)).toThrow(EngineInputError);
    expect(() => computeLandedCost({ cifPaise: 100.5, bcdRateBp: 1000 })).toThrow(/integer/);
    expect(() => computeLandedCost({ cifPaise: -1, bcdRateBp: 1000 })).toThrow(/>= 0/);
  });

  it("converts rupees to paise without drift", () => {
    expect(rupeesToPaise(0.1)).toBe(10);
    expect(rupeesToPaise(1234.56)).toBe(123456);
    expect(rupeesToPaise(1e9)).toBe(100_000_000_000);
  });
});

describe("landed cost", () => {
  it("computes CIF + BCD + SWS(10% of BCD) + port handling", () => {
    const result = computeLandedCost({
      cifPaise: 100_000, // ₹1,000
      bcdRateBp: 1_000, // 10%
      portHandlingPaise: 5_000, // ₹50
    });

    expect(result.bcdPaise).toBe(10_000);
    expect(result.swsPaise).toBe(1_000);
    expect(result.landedCostPaise).toBe(116_000);
    expect(result.effectiveDutyBp).toBe(1_600); // 16% on CIF
  });

  it("rounds each duty component exactly once", () => {
    const result = computeLandedCost({
      cifPaise: 33_333,
      bcdRateBp: 1_250, // 12.5%
    });
    // 33_333 * 0.125 = 4_166.625 -> 4_167
    expect(result.bcdPaise).toBe(4_167);
    // 4_167 * 0.10 = 416.7 -> 417
    expect(result.swsPaise).toBe(417);
    // No hidden float residue.
    expect(result.landedCostPaise).toBe(33_333 + 4_167 + 417);
  });

  it("supports custom SWS rates and additional duty", () => {
    const result = computeLandedCost({
      cifPaise: 1_000_000,
      bcdRateBp: 2_000,
      swsRateBpOfBcd: 0,
      portHandlingPaise: 25_000,
      additionalDutyPaise: 90_000,
    });
    expect(result.bcdPaise).toBe(200_000);
    expect(result.swsPaise).toBe(0);
    expect(result.landedCostPaise).toBe(1_000_000 + 200_000 + 25_000 + 90_000);
  });

  it("stays exact for large nine-figure CIF values", () => {
    const result = computeLandedCost({
      cifPaise: 10_000_000_000, // ₹10 crore
      bcdRateBp: 1_850, // 18.5%
      portHandlingPaise: 2_500_000,
    });
    expect(result.bcdPaise).toBe(1_850_000_000);
    expect(result.swsPaise).toBe(185_000_000);
    expect(result.landedCostPaise).toBe(12_037_500_000);
  });

  it("derives CIF from FOB + freight + insurance", () => {
    const cif = computeCif(80_000, 15_000, 5_000);
    expect(cif.cifPaise).toBe(100_000);
  });
});

describe("gross operating margin", () => {
  it("computes margin on selling price and markup on cost", () => {
    const margin = computeGrossMargin({ sellingPricePaise: 150_000, landedCostPaise: 116_000 });
    expect(margin.grossMarginPaise).toBe(34_000);
    // 34_000 / 150_000 = 22.666...% -> 2_267 bp
    expect(margin.marginPctBp).toBe(2_267);
    // 34_000 / 116_000 = 29.310...% -> 2_931 bp
    expect(margin.markupPctBp).toBe(2_931);
  });

  it("handles loss-making deals without hiding the sign", () => {
    const margin = computeGrossMargin({ sellingPricePaise: 90_000, landedCostPaise: 100_000 });
    expect(margin.grossMarginPaise).toBe(-10_000);
    expect(margin.marginPctBp).toBe(-1_111); // -11.111...%
  });
});

describe("working capital / cash conversion cycle", () => {
  it("applies (AR + stock - AP) / 30 * monthly COGS", () => {
    const wc = computeWorkingCapital({
      receivableDays: 45,
      stockDays: 30,
      payableDays: 15,
      monthlyCogsPaise: 5_000_000,
    });
    expect(wc.cashConversionCycleDays).toBe(60);
    expect(wc.workingCapitalPaise).toBe(10_000_000);
  });

  it("supports negative cycles (supplier-funded working capital)", () => {
    const wc = computeWorkingCapital({
      receivableDays: 30,
      stockDays: 15,
      payableDays: 90,
      monthlyCogsPaise: 5_000_000,
    });
    expect(wc.cashConversionCycleDays).toBe(-45);
    expect(wc.workingCapitalPaise).toBe(-7_500_000);
  });

  it("rounds paise half away from zero", () => {
    const wc = computeWorkingCapital({
      receivableDays: 1,
      stockDays: 0,
      payableDays: 0,
      monthlyCogsPaise: 999,
    });
    expect(wc.workingCapitalPaise).toBe(33); // 33.3
  });
});

describe("multi-factor opportunity scoring", () => {
  it("weights sum to exactly 100%", () => {
    const total = Object.values(SCORE_WEIGHTS_BP).reduce((a, b) => a + b, 0);
    expect(total).toBe(BP_DENOMINATOR);
  });

  it("scores the extremes correctly", () => {
    const all = (v: number) =>
      scoreOpportunity({
        demand: v,
        revenue: v,
        margin: v,
        competition: v,
        entry: v,
        capital: v,
        repeat: v,
        risk: v,
      });
    expect(all(100).overall).toBe(100);
    expect(all(0).overall).toBe(0);
    expect(all(100).band).toBe("PRIORITY");
    expect(all(0).band).toBe("PASS");
  });

  it("applies the documented weights with one rounding step", () => {
    const result = scoreOpportunity({
      demand: 90, // 18.00
      revenue: 80, // 12.00
      margin: 70, // 10.50
      competition: 60, // 6.00
      entry: 50, // 5.00
      capital: 40, // 4.00
      repeat: 30, // 3.00
      risk: 20, // 2.00
    });
    // Sum = 60.50 -> 61
    expect(result.overall).toBe(61);
    expect(result.band).toBe("WATCH");
    expect(result.contributionsHundredths.demand).toBe(1_800);
    expect(result.contributionsHundredths.margin).toBe(1_050);
    const totalHundredths = Object.values(result.contributionsHundredths).reduce((a, b) => a + b, 0);
    expect(totalHundredths).toBe(6_050);
  });

  it("clamps out-of-range factors before weighting", () => {
    const result = scoreOpportunity({
      demand: 140,
      revenue: 100,
      margin: 100,
      competition: 100,
      entry: 100,
      capital: 100,
      repeat: 100,
      risk: -20,
    });
    expect(result.factors.demand).toBe(100);
    expect(result.factors.risk).toBe(0);
  });

  it("derives margin, revenue and capital factors from financials", () => {
    const derivation = deriveScoringFactors({
      marginPctBp: 2_250, // 22.5% -> 23
      monthlyRevenuePaise: 5_000_000, // ₹50k -> tier 20
      workingCapitalPaise: 1_000_000, // 20% of revenue -> capital 80
      overrides: { demand: 88, risk: 72 },
    });
    expect(derivation.factors.margin).toBe(23);
    expect(derivation.factors.revenue).toBe(20);
    expect(derivation.factors.capital).toBe(80);
    expect(derivation.factors.demand).toBe(88);
    expect(derivation.factors.competition).toBe(50);
    expect(derivation.derived.margin).toBe(true);
    expect(derivation.derived.demand).toBe(false);
  });
});

describe("full deal evaluation", () => {
  it("is deterministic and internally consistent", () => {
    const deal = evaluateDeal({
      unitCifPaise: 100_000,
      bcdRateBp: 1_000,
      portHandlingPerUnitPaise: 5_000,
      sellingPricePerUnitPaise: 150_000,
      monthlyUnits: 100,
      receivableDays: 45,
      stockDays: 30,
      payableDays: 15,
    });

    expect(deal.landedCost.landedCostPaise).toBe(116_000);
    expect(deal.margin.grossMarginPaise).toBe(34_000);
    expect(deal.monthlyCogsPaise).toBe(11_600_000);
    expect(deal.workingCapital.workingCapitalPaise).toBe(23_200_000);
    expect(deal.expectedMonthlyRevenuePaise).toBe(15_000_000);
    expect(deal.monthlyGrossProfitPaise).toBe(3_400_000);
    expect(deal.annualisedRevenuePaise).toBe(180_000_000);
    expect(deal.annualisedGrossProfitPaise).toBe(40_800_000);

    // demand 50 + revenue 35 (₹15L/mo tier) + margin 23 + competition 50
    // + entry 50 + capital 0 (WC = 155% of monthly revenue) + repeat 50 + risk 50
    // = 0.2*50 + 0.15*35 + 0.15*23 + 0.1*50 + 0.1*50 + 0.1*0 + 0.1*50 + 0.1*50 = 38.70 -> 39
    expect(deal.score.overall).toBe(39);

    // Running the exact same inputs must return an identical object.
    const again = evaluateDeal({
      unitCifPaise: 100_000,
      bcdRateBp: 1_000,
      portHandlingPerUnitPaise: 5_000,
      sellingPricePerUnitPaise: 150_000,
      monthlyUnits: 100,
      receivableDays: 45,
      stockDays: 30,
      payableDays: 15,
    });
    expect(again).toEqual(deal);
  });

  it("refuses deals whose integer products would overflow", () => {
    expect(() =>
      evaluateDeal({
        unitCifPaise: 9_000_000_000_000,
        bcdRateBp: 0,
        portHandlingPerUnitPaise: 0,
        sellingPricePerUnitPaise: 9_000_000_000_000,
        monthlyUnits: 100_000_000,
        receivableDays: 30,
        stockDays: 30,
        payableDays: 30,
      }),
    ).toThrow(/safe integer range/);
  });

  it("keeps integer invariants across a sweep of realistic deals", () => {
    for (let cif = 50_000; cif <= 5_000_000; cif += 37_777) {
      for (const rate of [0, 750, 1_000, 1_250, 1_850, 2_800]) {
        const deal = evaluateDeal({
          unitCifPaise: cif,
          bcdRateBp: rate,
          portHandlingPerUnitPaise: 12_345,
          sellingPricePerUnitPaise: Math.round(cif * 1.65),
          monthlyUnits: 137,
          receivableDays: 60,
          stockDays: 45,
          payableDays: 30,
        });
        expect(Number.isInteger(deal.landedCost.landedCostPaise)).toBe(true);
        expect(deal.landedCost.landedCostPaise).toBe(
          deal.landedCost.cifPaise +
            deal.landedCost.bcdPaise +
            deal.landedCost.swsPaise +
            deal.landedCost.portHandlingPaise +
            deal.landedCost.additionalDutyPaise,
        );
        expect(deal.margin.grossMarginPaise).toBe(
          deal.margin.sellingPricePaise - deal.margin.landedCostPaise,
        );
        expect(deal.score.overall).toBeGreaterThanOrEqual(0);
        expect(deal.score.overall).toBeLessThanOrEqual(100);
      }
    }
  });
});

describe("ranking and analytics", () => {
  it("ranks by score, margin, revenue then id", () => {
    const ranked = rankOpportunities([
      { id: "b", overallScore: 70, marginPctBp: 2_000 },
      { id: "a", overallScore: 70, marginPctBp: 2_500 },
      { id: "c", overallScore: 90, marginPctBp: 1_000 },
      { id: "d", overallScore: 70, marginPctBp: 2_000 },
    ]);
    expect(ranked.map((r) => r.id)).toEqual(["c", "a", "b", "d"]);
  });

  it("computes 3-year CAGR in basis points", () => {
    expect(computeCagrBp(100, 133.1, 3)).toBe(1_000);
    expect(computeCagrBp(0, 100, 3)).toBeNull();
    expect(computeCagrBp(100, 50, 0)).toBeNull();
  });

  it("computes exact shares", () => {
    expect(shareBp(1, 3)).toBe(3_333);
    expect(shareBp(0, 0)).toBe(0);
  });
});
