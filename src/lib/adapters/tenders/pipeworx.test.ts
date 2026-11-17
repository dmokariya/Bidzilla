import { describe, expect, it } from "vitest";
import { mapPipeworxTender } from "./pipeworx";

describe("Pipeworx tender mapping", () => {
  it("maps a live CPPP summary plus detail into the tender schema", () => {
    const summary = {
      tender_id: "2026_AIMSD_934564_1",
      reference_number: "XX-116/SO(DO)/Anesth./26-27/ME",
      title: "Purchase of High End Intraoperative Ultrasound for Surgeries - 02 Nos.",
      organisation: "All India Institute of Medical Science-New Delhi",
      published_at: "2026-11-17T16:00:00+05:30",
      bid_submission_closes_at: "2026-12-21T15:00:00+05:30",
      portal: "central",
      source_url: "https://eprocure.gov.in/eprocure/app?page=FrontEndTendersByOrganisation&service=page",
    };
    const detail = {
      ...summary,
      details: {
        "Tender Reference Number": "XX-116/SO(DO)/Anesth./26-27/ME",
        "EMD Amount in (INR)": "90,000",
        "Tender Value in (INR)": "NA",
        "Work Description": "Purchase of High End Intraoperative Ultrasound",
        "Product Category": "Medical Equipments/Waste",
        "Location": "Ansari Nagar",
        "Pincode": "110029",
      },
    };

    const tender = mapPipeworxTender(summary, detail);
    expect(tender).not.toBeNull();
    expect(tender?.tenderRefNumber).toBe("XX-116/SO(DO)/Anesth./26-27/ME");
    expect(tender?.issuingAuthority).toContain("All India Institute");
    expect(tender?.emdPaise).toBe(9_000_000); // ₹90,000
    expect(tender?.estimatedValuePaise).toBeNull();
    expect(tender?.category).toContain("Medical");
    expect(tender?.state).toBe("Delhi");
    expect(tender?.submissionDeadline?.toISOString()).toBe("2026-12-21T09:30:00.000Z");
  });

  it("rejects incomplete notices rather than inventing fields", () => {
    expect(mapPipeworxTender({ tender_id: "X" }, null)).toBeNull();
    expect(
      mapPipeworxTender(
        { tender_id: "X", reference_number: "REF/1", title: "A tender" },
        null,
      ),
    ).toBeNull();
  });
});
