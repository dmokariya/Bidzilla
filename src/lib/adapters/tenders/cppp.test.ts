import { describe, expect, it } from "vitest";
import { parseCpppFeed, parsePortalDate, stripHtml } from "./cppp";

const RSS_SAMPLE = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel><title>Active Tenders</title>
<item>
  <title>Supply of laboratory reagents for district hospitals</title>
  <link>https://eprocure.gov.in/cppp/tendersfullview/77</link>
  <description><![CDATA[<b>Tender Ref. No.</b>: SAMPLE/2026/REAG-77<br/>
Organisation: Sample State Health Department<br/>
Closing Date: 30/11/2026 15:00<br/>
EMD: Rs. 2,50,000<br/>
Estimated Value: Rs. 1,25,00,000<br/>
Location: Gujarat]]></description>
  <pubDate>Mon, 10 Nov 2026 10:00:00 +0530</pubDate>
</item>
<item>
  <title>Incomplete notice</title>
  <link>https://eprocure.gov.in/cppp/tendersfullview/78</link>
  <description>No reference or authority here.</description>
</item>
</channel></rss>`;

const STRUCTURED_SAMPLE = `<?xml version="1.0"?>
<tenders>
  <tender>
    <tender_ref_number>GMSCL/2026/REAG-447</tender_ref_number>
    <portal_source>STATE_PORTAL</portal_source>
    <issuing_authority>Gujarat Medical Services Corporation Ltd</issuing_authority>
    <title>Procurement of automated chemistry analyser reagents</title>
    <description>Annual rate contract for clinical chemistry reagents.</description>
    <category>Reagents</category>
    <state>Gujarat</state>
    <estimated_value_inr>5,75,00,000</estimated_value_inr>
    <emd_inr>11,50,000</emd_inr>
    <submission_deadline>2026-12-05T17:00:00+05:30</submission_deadline>
    <published_at>2026-11-12</published_at>
    <source_uri>https://gmscl.gujarat.gov.in/tender/447</source_uri>
  </tender>
</tenders>`;

describe("CPPP tender feed parser", () => {
  it("parses RSS items, validates fields and rejects incomplete notices", () => {
    const result = parseCpppFeed(RSS_SAMPLE, "https://eprocure.gov.in/cppp/rss");
    expect(result.feedShape).toBe("rss");
    expect(result.tenders).toHaveLength(1);
    expect(result.rejected).toHaveLength(1);
    expect(result.rejected[0].reason).toMatch(/tenderRefNumber|issuingAuthority/);

    const tender = result.tenders[0];
    expect(tender.tenderRefNumber).toBe("SAMPLE/2026/REAG-77");
    expect(tender.issuingAuthority).toBe("Sample State Health Department");
    expect(tender.estimatedValuePaise).toBe(1_250_000_000); // ₹1.25 crore
    expect(tender.emdPaise).toBe(25_000_000); // ₹2.5 lakh
    expect(tender.state).toBe("Gujarat");
    expect(tender.portalSource).toBe("CPPP");
    // 30 Nov 2026 15:00 IST -> 09:30 UTC
    expect(tender.submissionDeadline?.toISOString()).toBe("2026-11-30T09:30:00.000Z");
    expect(tender.sourceUri).toContain("eprocure.gov.in");
  });

  it("parses the structured <tenders> XML contract exactly", () => {
    const result = parseCpppFeed(STRUCTURED_SAMPLE, "https://gmscl.gujarat.gov.in/feed");
    expect(result.feedShape).toBe("structured-xml:tenders/tender");
    expect(result.tenders).toHaveLength(1);
    const tender = result.tenders[0];
    expect(tender.tenderRefNumber).toBe("GMSCL/2026/REAG-447");
    expect(tender.estimatedValuePaise).toBe(5_750_000_000);
    expect(tender.emdPaise).toBe(115_000_000);
    expect(tender.submissionDeadline?.toISOString()).toBe("2026-12-05T11:30:00.000Z");
    expect(tender.publishedAt?.toISOString()).toBe("2026-11-12T18:29:00.000Z"); // ISO date -> end of day IST
    expect(tender.state).toBe("Gujarat");
    expect(tender.portalSource).toBe("STATE_PORTAL");
  });

  it("rejects unsupported feed shapes instead of guessing", () => {
    expect(() => parseCpppFeed("<html><body>maintenance</body></html>", "https://example.com")).toThrow(
      /Unsupported feed shape/i,
    );
  });

  it("parses Indian dates as IST, including textual months", () => {
    expect(parsePortalDate("30/11/2026 15:00")?.toISOString()).toBe("2026-11-30T09:30:00.000Z");
    expect(parsePortalDate("30-11-2026")?.toISOString()).toBe("2026-11-30T18:29:00.000Z");
    expect(parsePortalDate("23 Dec 2026 12:00 PM")?.toISOString()).toBe("2026-12-23T06:30:00.000Z");
    expect(parsePortalDate("30/11/2026 15:00 hrs")?.toISOString()).toBe("2026-11-30T09:30:00.000Z");
    expect(parsePortalDate("not a date")).toBeNull();
  });

  it("strips HTML entities and tags", () => {
    expect(stripHtml("<b>A &amp; B</b>&nbsp;Ltd.")).toBe("A & B Ltd.");
  });
});
