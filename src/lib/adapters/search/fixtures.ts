/**
 * ISOLATED BUYER TEST FIXTURE ENGINE — NOT A DISCOVERY SOURCE.
 *
 * Used only when the operator explicitly clicks "Load [TEST_FIXTURE]".
 * Names, contact fields and size bands are synthetic. Domains use the reserved
 * example.com namespace. Never treat these as real prospects.
 */

import type { BuyerCandidate, BuyerProviderResult } from "./types";

const FIXTURE = "[TEST_FIXTURE]";

export function getBuyerFixtures(keyword: string, city?: string, state?: string): BuyerProviderResult {
  const location = [city, state].filter(Boolean).join(", ") || "India";
  const candidates: BuyerCandidate[] = [
    {
      externalId: "fixture-buyer-1",
      name: `${FIXTURE} Meridian Medical Distributors Pvt Ltd`,
      address: `${FIXTURE} Industrial Estate, ${location}`,
      city: city || "Ahmedabad",
      state: state || "Gujarat",
      phone: null,
      website: "https://meridian-medical.fixture.example.com",
      domain: "meridian-medical.fixture.example.com",
      businessType: "DISTRIBUTOR",
      employeeEstimate: "51–200 (fixture)",
      turnoverBand: "₹25–50 Cr (fixture)",
      rating: null,
      reviewCount: null,
      snippet: `Synthetic distributor record for "${keyword}". Not a real company.`,
      source: FIXTURE,
      sourceUri: "internal://fixtures/buyers/meridian",
      confidence: "LOW",
    },
    {
      externalId: "fixture-buyer-2",
      name: `${FIXTURE} Coastal Surgicals & Diagnostics LLP`,
      address: `${FIXTURE} Harbour Road, ${location}`,
      city: city || "Chennai",
      state: state || "Tamil Nadu",
      phone: null,
      website: "https://coastal-surgicals.fixture.example.com",
      domain: "coastal-surgicals.fixture.example.com",
      businessType: "DISTRIBUTOR",
      employeeEstimate: "11–50 (fixture)",
      turnoverBand: "₹10–25 Cr (fixture)",
      rating: null,
      reviewCount: null,
      snippet: `Synthetic distributor record for "${keyword}". Not a real company.`,
      source: FIXTURE,
      sourceUri: "internal://fixtures/buyers/coastal",
      confidence: "LOW",
    },
    {
      externalId: "fixture-buyer-3",
      name: `${FIXTURE} Northline Hospital Procurement Services`,
      address: `${FIXTURE} Ring Road, ${location}`,
      city: city || "New Delhi",
      state: state || "Delhi",
      phone: null,
      website: "https://northline-procurement.fixture.example.com",
      domain: "northline-procurement.fixture.example.com",
      businessType: "HOSPITAL",
      employeeEstimate: "201–500 (fixture)",
      turnoverBand: "₹100–250 Cr (fixture)",
      rating: null,
      reviewCount: null,
      snippet: `Synthetic hospital procurement record for "${keyword}". Not a real organization.`,
      source: FIXTURE,
      sourceUri: "internal://fixtures/buyers/northline",
      confidence: "LOW",
    },
    {
      externalId: "fixture-buyer-4",
      name: `${FIXTURE} Deccan Lab Supply House`,
      address: `${FIXTURE} Research Park, ${location}`,
      city: city || "Hyderabad",
      state: state || "Telangana",
      phone: null,
      website: "https://deccan-lab.fixture.example.com",
      domain: "deccan-lab.fixture.example.com",
      businessType: "DISTRIBUTOR",
      employeeEstimate: "11–50 (fixture)",
      turnoverBand: "₹5–10 Cr (fixture)",
      rating: null,
      reviewCount: null,
      snippet: `Synthetic lab-supply record for "${keyword}". Not a real company.`,
      source: FIXTURE,
      sourceUri: "internal://fixtures/buyers/deccan",
      confidence: "LOW",
    },
  ];

  return {
    providerId: "test-fixture",
    providerLabel: "[TEST_FIXTURE] isolated buyer engine",
    candidates,
    warnings: ["[TEST_FIXTURE] Synthetic buyer records — no real contact details or intent data."],
    sourceUri: "internal://fixtures/buyers",
  };
}
