import { describe, expect, it } from "vitest";
import { parseCompanyCsv } from "./csv";

describe("company CSV import", () => {
  it("parses real buyer rows and booleans", () => {
    const csv = `legal_name,trade_name,gstin,city,state,website,phone,business_type,is_buyer,is_supplier,source
"Acme Medical Distributors Pvt Ltd",Acme Medical,24AAACM1234A1Z5,Ahmedabad,Gujarat,https://example.com,+91 79 0000 0000,DISTRIBUTOR,yes,no,CSV_IMPORT
Surgical Supplies LLP,,,Pune,Maharashtra,,,DISTRIBUTOR,no,yes,CSV_IMPORT`;
    const result = parseCompanyCsv(csv);
    expect(result.errors).toEqual([]);
    expect(result.rows).toHaveLength(2);
    expect(result.rows[0].legalName).toBe("Acme Medical Distributors Pvt Ltd");
    expect(result.rows[0].isBuyer).toBe(true);
    expect(result.rows[1].isBuyer).toBe(false);
    expect(result.rows[1].isSupplier).toBe(true);
  });

  it("rejects invalid GSTIN and missing legal names", () => {
    const csv = `legal_name,gstin
Short GSTIN,ABC
,24AAACM1234A1Z5`;
    const result = parseCompanyCsv(csv);
    expect(result.rows).toHaveLength(0);
    expect(result.errors).toHaveLength(2);
    expect(result.errors[0].message).toMatch(/GSTIN/);
    expect(result.errors[1].message).toMatch(/legal_name/);
  });

  it("requires a legal_name column", () => {
    const result = parseCompanyCsv("company,state\nAcme,Gujarat");
    expect(result.rows).toHaveLength(0);
    expect(result.errors[0].message).toMatch(/legal_name/);
  });
});
