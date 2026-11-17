import { describe, expect, it } from "vitest";
import { parseNprocureClosingReport, parseVmcTenders } from "./gujarat";

const VMC_SAMPLE = `<table>
<tr class="P-content">
  <td><span>2627_999-1</span></td>
  <td><span>ward-08 engineering west zone</span></td>
  <td><a href='https://vmc.gov.in/TenderNew\\2099\\Jan\\01-01\\2627_999\\2627_999.pdf'>Supply of medical consumables for ward hospitals</a></td>
  <td><span>01-Jan-2099</span></td>
  <td><span>15-Jan-2099</span></td>
  <td><span>14-Jan-2099</span></td>
  <td></td>
</tr></table>`;

const NPROCURE_SAMPLE = `<table>
<tr><td colspan="5">Vadodara Municipal Corporation-Urban Development-WORKS</td></tr>
<tr><td>1</td><td>999001</td><td>VMC/2099/REAG-01</td><td>GOODS</td><td>15-01-2099 18:00</td></tr>
<tr><td>2</td><td>999002</td><td>VMC/2099/ROAD-02</td><td>WORKS</td><td>16-01-2099 18:00</td></tr>
</table>`;

describe("Gujarat/Vadodara tender parsers", () => {
  it("parses VMC rows with title, department, deadline and PDF source", () => {
    const result = parseVmcTenders(VMC_SAMPLE);
    expect(result.tenders).toHaveLength(1);
    const tender = result.tenders[0];
    expect(tender.tenderRefNumber).toBe("VMC/2627_999-1");
    expect(tender.portalSource).toBe("VMC Vadodara");
    expect(tender.title).toContain("medical consumables");
    expect(tender.issuingAuthority).toContain("Vadodara Municipal Corporation");
    expect(tender.state).toBe("Gujarat");
    expect(tender.sourceUri).toContain("vmc.gov.in");
    expect(tender.submissionDeadline?.toISOString()).toBe("2099-01-15T18:29:00.000Z");
  });

  it("parses nProcure closing reports with department groups and no invented EMD/title", () => {
    const result = parseNprocureClosingReport(NPROCURE_SAMPLE, "2099-01-10");
    expect(result.tenders).toHaveLength(2);
    const first = result.tenders[0];
    expect(first.tenderRefNumber).toBe("GJ/999001");
    expect(first.portalSource).toBe("Gujarat nProcure");
    expect(first.issuingAuthority).toContain("Vadodara Municipal Corporation");
    expect(first.category).toBe("Goods");
    expect(first.emdPaise).toBeNull();
    expect(first.estimatedValuePaise).toBeNull();
    expect(first.title).toContain("VMC/2099/REAG-01");
    expect(first.submissionDeadline?.toISOString()).toBe("2099-01-15T12:30:00.000Z");
  });

  it("does not fabricate rows from an empty report", () => {
    const result = parseNprocureClosingReport("<table><tr><td>Total Closing</td><td>0</td></tr></table>", "2099-01-10");
    expect(result.tenders).toHaveLength(0);
  });
});
