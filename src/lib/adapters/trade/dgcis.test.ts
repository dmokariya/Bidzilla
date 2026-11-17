import { describe, expect, it } from "vitest";
import { parseCsvRows, parseDgcisCsv, parseMoneyToPaise } from "./dgcis";

describe("DGCIS CSV ingest", () => {
  it("parses quoted rows and 8-digit HS codes to HS-6", () => {
    const csv = `hs_code,year,trade_type,partner_country_iso,partner_country_name,value_inr,quantity,unit,source_name
90183990,2024,IMPORT,CN,China,"1,25,00,000",1910000,kg,"DGCIS, bulk extract"
38220000,2024,IMPORT,DE,Germany,8600000,88000,kg,DGCIS bulk extract`;

    const result = parseDgcisCsv(csv);
    expect(result.errors).toEqual([]);
    expect(result.rows).toHaveLength(2);
    expect(result.rows[0].hsCode).toBe("901839");
    expect(result.rows[0].valueInrPaise).toBe(1_250_000_000);
    expect(result.rows[0].partnerCountryIso).toBe("CN");
    expect(result.rows[0].sourceName).toBe("DGCIS, bulk extract");
    expect(result.rows[1].hsCode).toBe("382200");
  });

  it("accepts explicit paise and rejects >2 decimal rupee values", () => {
    const valid = parseDgcisCsv(
      `hs_code,year,trade_type,partner_country_iso,value_inr_paise\n30049090,2024,EXPORT,US,12345`,
    );
    expect(valid.rows[0].valueInrPaise).toBe(12345);

    const invalid = parseDgcisCsv(
      `hs_code,year,trade_type,partner_country_iso,value_inr\n30049090,2024,EXPORT,US,12.345`,
    );
    expect(invalid.rows).toHaveLength(0);
    expect(invalid.errors[0].message).toMatch(/Invalid value/);
  });

  it("reports every invalid row without writing partial garbage", () => {
    const csv = `hs_code,year,trade_type,partner_country_iso,value_inr
12345,2024,IMPORT,CN,1000
90183990,1800,IMPORT,CN,1000
90183990,2024,TRANSFER,CN,1000
90183990,2024,IMPORT,CHINA,1000
90183990,2024,IMPORT,CN,-5`;
    const result = parseDgcisCsv(csv);
    expect(result.rows).toHaveLength(0);
    expect(result.errors).toHaveLength(5);
    expect(result.errors.map((e) => e.line)).toEqual([2, 3, 4, 5, 6]);
  });

  it("fails clearly when required columns are missing", () => {
    const result = parseDgcisCsv("foo,bar\n1,2");
    expect(result.rows).toHaveLength(0);
    expect(result.errors[0].message).toMatch(/Missing required column/);
  });

  it("handles CRLF, BOM and escaped quotes", () => {
    const rows = parseCsvRows('\uFEFFa,b\r\n"x, y","he said ""hi"""\r\n');
    expect(rows).toEqual([
      ["a", "b"],
      ["x, y", 'he said "hi"'],
    ]);
  });

  it("parses money exactly", () => {
    expect(parseMoneyToPaise("1,25,00,000.50")).toBe(1_250_000_050);
    expect(parseMoneyToPaise("₹0.01")).toBe(1);
    expect(parseMoneyToPaise("1.001")).toBeNull();
    expect(parseMoneyToPaise("abc")).toBeNull();
  });
});
