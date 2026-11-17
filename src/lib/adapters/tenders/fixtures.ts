/**
 * ISOLATED TEST FIXTURE ENGINE — NOT A DATA SOURCE.
 *
 * These notices are synthetic. They exist only to exercise the tender UI when
 * no authorised feed is configured. Every record is prefixed "[TEST_FIXTURE]"
 * and the API only activates them on an explicit user action. Never present
 * these as real procurement opportunities.
 */

import type { NormalizedTender, TenderFeedResult } from "./types";

const FIXTURE = "[TEST_FIXTURE]";

function daysFromNow(days: number): Date {
  return new Date(Date.now() + days * 86_400_000);
}

export function getTenderFixtures(): TenderFeedResult {
  const tenders: NormalizedTender[] = [
    {
      tenderRefNumber: `${FIXTURE} CPPP/2026/DEMO-IVC-001`,
      portalSource: `${FIXTURE} CPPP`,
      issuingAuthority: `${FIXTURE} AIIMS New Delhi — Central Procurement Cell`,
      title: "Supply of IV cannulae, central venous catheters and infusion sets",
      description:
        "Synthetic demonstration notice. Rate contract for sterile IV cannulae (18G–24G), CVC kits and infusion sets.",
      category: "Hospital consumables",
      state: "Delhi",
      estimatedValuePaise: 2_40_00_00_000,
      emdPaise: 4_80_00_000,
      submissionDeadline: daysFromNow(4),
      publishedAt: daysFromNow(-10),
      sourceUri: null,
      rawPayload: `${FIXTURE} synthetic tender record — not sourced from a live portal.`,
    },
    {
      tenderRefNumber: `${FIXTURE} GMSCL/2026/DEMO-REAG-002`,
      portalSource: `${FIXTURE} STATE_PORTAL`,
      issuingAuthority: `${FIXTURE} Gujarat Medical Services Corporation Ltd`,
      title: "Procurement of automated chemistry analyser reagents (Gujarat)",
      description:
        "Synthetic demonstration notice. Annual rate contract for clinical chemistry reagents and consumables.",
      category: "Reagents",
      state: "Gujarat",
      estimatedValuePaise: 5_75_00_00_000,
      emdPaise: 11_50_00_000,
      submissionDeadline: daysFromNow(6),
      publishedAt: daysFromNow(-13),
      sourceUri: null,
      rawPayload: `${FIXTURE} synthetic tender record — not sourced from a live portal.`,
    },
    {
      tenderRefNumber: `${FIXTURE} CPPP/2026/DEMO-RDT-003`,
      portalSource: `${FIXTURE} CPPP`,
      issuingAuthority: `${FIXTURE} Maharashtra Directorate of Health Services`,
      title: "Rate contract for rapid diagnostic test kits and ELISA reagents",
      description:
        "Synthetic demonstration notice. Two-week rate contract for RDT kits, ELISA reagents and lab consumables.",
      category: "Reagents",
      state: "Maharashtra",
      estimatedValuePaise: 3_20_00_00_000,
      emdPaise: 6_40_00_000,
      submissionDeadline: daysFromNow(11),
      publishedAt: daysFromNow(-7),
      sourceUri: null,
      rawPayload: `${FIXTURE} synthetic tender record — not sourced from a live portal.`,
    },
  ];

  return {
    providerId: "test-fixture",
    fetchedAt: new Date().toISOString(),
    feedShape: "test-fixture",
    tenders,
    rejected: [],
    warnings: ["[TEST_FIXTURE] Synthetic notices loaded. Do not act on these records."],
    sourceUri: "internal://fixtures/tenders",
  };
}
