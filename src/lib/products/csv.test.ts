import { describe, expect, it } from "vitest";
import { parseProductCsv } from "./csv";

describe("product master CSV", () => {
  it("parses valid products, aggregates HS-8 and converts margin percent to bp", () => {
    const csv = `hs_code,title,category,typical_margin_pct,is_import_dependent,unit,description,domestic_consumption_trend
90183990,"Needles, catheters & IV sets",Medical devices,23.5,yes,unit,HS 9018.39,GROWING
300490,Formulated medicaments,Pharmaceuticals,18,no,pack,,STABLE`;
    const result = parseProductCsv(csv);
    expect(result.errors).toEqual([]);
    expect(result.rows).toHaveLength(2);
    expect(result.rows[0].hsCode).toBe("901839");
    expect(result.rows[0].title).toContain("Needles, catheters");
    expect(result.rows[0].typicalMarginBp).toBe(2350);
    expect(result.rows[0].isImportDependent).toBe(true);
    expect(result.rows[1].isImportDependent).toBe(false);
  });

  it("rejects invalid HS codes, margins and trends with line numbers", () => {
    const csv = `hs_code,title,category,typical_margin_pct,is_import_dependent,domestic_consumption_trend
123,Too short,Test,10,no,GROWING
901839,Valid,Test,150,no,GROWING
901890,Valid,Test,20,no,EXPLODING`;
    const result = parseProductCsv(csv);
    expect(result.rows).toHaveLength(0);
    expect(result.errors.map((e) => e.line)).toEqual([2, 3, 4]);
  });

  it("fails when required columns are missing", () => {
    const result = parseProductCsv("hs_code,title\n901839,Test");
    expect(result.rows).toHaveLength(0);
    expect(result.errors[0].message).toMatch(/Missing required column/);
  });
});
