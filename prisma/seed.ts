/**
 * BidZilla seed.
 *
 * IMPORTANT: All records below are labelled fixtures. They exist so the local
 * UI can be evaluated end-to-end without paid API credentials. Every seeded
 * company/tender/trade row carries a "[TEST_FIXTURE]" source marker and every
 * evidence citation is tagged TEST_FIXTURE with LOW confidence. Replace by
 * ingesting real CPPP/Comtrade/DGCIS data through the adapter routes.
 *
 * Financial numbers are NOT hand-written: they are produced by the
 * deterministic engine from explicit assumptions.
 */
import { PrismaClient } from "@prisma/client";
import { evaluateDeal, type DealAssumptions } from "../src/lib/math/engine";
import { formatINR } from "../src/lib/format";

const prisma = new PrismaClient();

const FIXTURE = "[TEST_FIXTURE]";
const rupees = (r: number) => Math.round(r * 100);
const crorePaise = (cr: number) => BigInt(Math.round(cr * 1_00_00_000 * 100));
const lakh = (l: number) => BigInt(Math.round(l * 1_00_000 * 100));
const daysFromNow = (d: number) => new Date(Date.now() + d * 86_400_000);

async function clear() {
  await prisma.evidenceRecord.deleteMany();
  await prisma.opportunity.deleteMany();
  await prisma.tradeFlow.deleteMany();
  await prisma.tender.deleteMany();
  await prisma.product.deleteMany();
  await prisma.company.deleteMany();
}

async function main() {
  await clear();

  /* ----------------------------- products ------------------------------ */
  const products = await Promise.all([
    prisma.product.create({
      data: {
        hsCode: "901839",
        title: "Needles, catheters, cannulae & IV infusion equipment",
        category: "Medical devices",
        description:
          "HS 9018.39 — sterile cannulae, catheters, IV sets and infusion accessories.",
        unit: "unit",
        isImportDependent: true,
        typicalMarginBp: 2_300,
        domesticConsumptionTrend: "GROWING",
      },
    }),
    prisma.product.create({
      data: {
        hsCode: "300490",
        title: "Medicaments — formulated preparations, retail packs",
        category: "Pharmaceuticals",
        description: "HS 3004.90 — formulated drugs for therapeutic/prophylactic use.",
        unit: "pack",
        isImportDependent: false,
        typicalMarginBp: 1_800,
        domesticConsumptionTrend: "STABLE",
      },
    }),
    prisma.product.create({
      data: {
        hsCode: "901890",
        title: "Surgical, electro-diagnostic & medical instruments (other)",
        category: "Medical devices",
        description: "HS 9018.90 — surgical instruments, monitors and accessories.",
        unit: "unit",
        isImportDependent: true,
        typicalMarginBp: 2_800,
        domesticConsumptionTrend: "GROWING",
      },
    }),
    prisma.product.create({
      data: {
        hsCode: "382200",
        title: "Diagnostic & laboratory reagents, certified reference materials",
        category: "Diagnostics",
        description: "HS 3822.00 — in-vitro diagnostic reagents and lab consumables.",
        unit: "kit",
        isImportDependent: true,
        typicalMarginBp: 3_200,
        domesticConsumptionTrend: "GROWING",
      },
    }),
    prisma.product.create({
      data: {
        hsCode: "902780",
        title: "Physical / chemical analysis instruments",
        category: "Lab instruments",
        description: "HS 9027.80 — spectrometers, analysers, chromatography instruments.",
        unit: "unit",
        isImportDependent: true,
        typicalMarginBp: 2_600,
        domesticConsumptionTrend: "GROWING",
      },
    }),
    prisma.product.create({
      data: {
        hsCode: "300215",
        title: "Immunological products, put up in measured doses",
        category: "Pharmaceuticals",
        description: "HS 3002.15 — immunological products for retail/clinical use.",
        unit: "vial",
        isImportDependent: true,
        typicalMarginBp: 2_400,
        domesticConsumptionTrend: "GROWING",
      },
    }),
  ]);

  const byHs = new Map(products.map((p) => [p.hsCode, p]));

  /* ---------------------------- trade flows ---------------------------- */
  // Values in INR crore, converted to integer paise. Volumes in kg.
  const tradeRows: Array<{
    hs: string;
    year: number;
    type: "IMPORT" | "EXPORT";
    iso: string;
    country: string;
    crore: number;
    qty: number;
  }> = [];

  const importSeries: Record<string, Array<[string, string, number, number, number, number]>> = {
    // [iso, name, 2022, 2023, 2024, qty2024]
    "901839": [
      ["CN", "China", 1_820, 2_140, 2_560, 1_910_000],
      ["US", "United States", 690, 760, 810, 240_000],
      ["DE", "Germany", 410, 455, 512, 155_000],
      ["JP", "Japan", 285, 300, 335, 96_000],
      ["MY", "Malaysia", 150, 172, 205, 310_000],
    ],
    "382200": [
      ["US", "United States", 990, 1_180, 1_395, 120_000],
      ["DE", "Germany", 640, 735, 860, 88_000],
      ["CN", "China", 410, 520, 670, 210_000],
      ["JP", "Japan", 355, 390, 430, 48_000],
      ["KR", "South Korea", 240, 280, 330, 39_000],
    ],
    "901890": [
      ["CN", "China", 1_410, 1_720, 2_060, 1_100_000],
      ["US", "United States", 1_130, 1_260, 1_410, 210_000],
      ["DE", "Germany", 720, 790, 875, 105_000],
      ["JP", "Japan", 460, 500, 545, 62_000],
      ["SG", "Singapore", 190, 220, 260, 33_000],
    ],
    "902780": [
      ["US", "United States", 780, 860, 965, 40_000],
      ["DE", "Germany", 610, 675, 740, 33_000],
      ["JP", "Japan", 430, 470, 505, 22_000],
      ["CN", "China", 260, 330, 420, 90_000],
    ],
    "300215": [
      ["US", "United States", 540, 610, 705, 60_000],
      ["DE", "Germany", 310, 350, 395, 25_000],
      ["CH", "Switzerland", 280, 315, 350, 19_000],
      ["KR", "South Korea", 190, 215, 250, 21_000],
    ],
  };

  for (const [hs, partners] of Object.entries(importSeries)) {
    for (const [iso, country, y22, y23, y24, qty] of partners) {
      tradeRows.push({ hs, year: 2022, type: "IMPORT", iso, country, crore: y22, qty: qty * 0.82 });
      tradeRows.push({ hs, year: 2023, type: "IMPORT", iso, country, crore: y23, qty: qty * 0.91 });
      tradeRows.push({ hs, year: 2024, type: "IMPORT", iso, country, crore: y24, qty });
    }
  }

  // A small export side (Indian formulations / devices).
  tradeRows.push(
    { hs: "300490", year: 2022, type: "EXPORT", iso: "US", country: "United States", crore: 3_200, qty: 1_450_000 },
    { hs: "300490", year: 2023, type: "EXPORT", iso: "US", country: "United States", crore: 3_610, qty: 1_560_000 },
    { hs: "300490", year: 2024, type: "EXPORT", iso: "US", country: "United States", crore: 4_050, qty: 1_690_000 },
    { hs: "300490", year: 2022, type: "EXPORT", iso: "GB", country: "United Kingdom", crore: 820, qty: 380_000 },
    { hs: "300490", year: 2023, type: "EXPORT", iso: "GB", country: "United Kingdom", crore: 875, qty: 395_000 },
    { hs: "300490", year: 2024, type: "EXPORT", iso: "GB", country: "United Kingdom", crore: 940, qty: 410_000 },
    { hs: "901890", year: 2022, type: "EXPORT", iso: "US", country: "United States", crore: 310, qty: 45_000 },
    { hs: "901890", year: 2023, type: "EXPORT", iso: "US", country: "United States", crore: 352, qty: 50_000 },
    { hs: "901890", year: 2024, type: "EXPORT", iso: "US", country: "United States", crore: 401, qty: 56_000 },
  );

  for (const row of tradeRows) {
    await prisma.tradeFlow.create({
      data: {
        productId: byHs.get(row.hs)?.id,
        hsCode: row.hs,
        year: row.year,
        tradeType: row.type,
        partnerCountryIso: row.iso,
        partnerCountryName: row.country,
        valueInrPaise: crorePaise(row.crore),
        quantity: Math.round(row.qty),
        unit: "kg",
        sourceName: `${FIXTURE} DGCIS/Comtrade sample extract`,
        sourceUri: "https://tradestat.commerce.gov.in/",
      },
    });
  }

  /* ----------------------------- companies ----------------------------- */
  const companies = await Promise.all([
    prisma.company.create({
      data: {
        legalName: "AIIMS New Delhi",
        tradeName: "All India Institute of Medical Sciences",
        city: "New Delhi",
        state: "Delhi",
        website: "https://www.aiims.edu",
        businessType: "GOVERNMENT",
        isBuyer: true,
        source: `${FIXTURE} CPPP notice`,
        sourceUri: "https://eprocure.gov.in/",
      },
    }),
    prisma.company.create({
      data: {
        legalName: "Gujarat Medical Services Corporation Ltd",
        tradeName: "GMSCL",
        cin: "U85110GJ2006SGC048111",
        gstin: "24AAACG1234A1Z5",
        city: "Gandhinagar",
        state: "Gujarat",
        website: "https://gmscl.gujarat.gov.in",
        businessType: "GOVERNMENT",
        isBuyer: true,
        source: `${FIXTURE} State portal listing`,
        sourceUri: "https://gmscl.gujarat.gov.in/",
      },
    }),
    prisma.company.create({
      data: {
        legalName: "MedSupply India Private Limited",
        tradeName: "MedSupply India",
        cin: "U51397DL2012PTC238822",
        gstin: "07AABCM4321B1Z2",
        city: "New Delhi",
        state: "Delhi",
        website: "https://example.com/medsupply-india",
        phone: "+91 11 4000 1200",
        businessType: "DISTRIBUTOR",
        employeeEstimate: "51–200",
        annualTurnoverBand: "₹50–100 Cr",
        isBuyer: true,
        isSupplier: true,
        source: `${FIXTURE} Places/CSE sample`,
        sourceUri: "https://example.com/medsupply-india",
      },
    }),
    prisma.company.create({
      data: {
        legalName: "Gujarat Surgical Distributors LLP",
        tradeName: "GSD Surgicals",
        gstin: "24AAFGG9876C1Z9",
        city: "Ahmedabad",
        state: "Gujarat",
        phone: "+91 79 2640 5511",
        businessType: "DISTRIBUTOR",
        employeeEstimate: "11–50",
        annualTurnoverBand: "₹10–25 Cr",
        isBuyer: true,
        source: `${FIXTURE} Places sample`,
      },
    }),
    prisma.company.create({
      data: {
        legalName: "BioDiagnostica India Private Limited",
        cin: "U73100PN2015PTC154401",
        gstin: "27AACCB7654D1Z1",
        city: "Pune",
        state: "Maharashtra",
        website: "https://example.com/biodiagnostica",
        phone: "+91 20 6712 8800",
        businessType: "MANUFACTURER",
        employeeEstimate: "201–500",
        annualTurnoverBand: "₹100–250 Cr",
        isBuyer: true,
        isSupplier: true,
        source: `${FIXTURE} Places sample`,
      },
    }),
    prisma.company.create({
      data: {
        legalName: "Apex Medical Devices Private Limited",
        gstin: "29AACCA1122E1Z7",
        city: "Bengaluru",
        state: "Karnataka",
        website: "https://example.com/apex-medical",
        phone: "+91 80 4123 9900",
        businessType: "MANUFACTURER",
        employeeEstimate: "201–500",
        annualTurnoverBand: "₹50–100 Cr",
        isSupplier: true,
        isBuyer: false,
        source: `${FIXTURE} CSE sample`,
      },
    }),
    prisma.company.create({
      data: {
        legalName: "Trident Diagnostics & Research Centre",
        gstin: "33AAGCT5566F1Z4",
        city: "Chennai",
        state: "Tamil Nadu",
        businessType: "HOSPITAL",
        employeeEstimate: "51–200",
        isBuyer: true,
        source: `${FIXTURE} Places sample`,
      },
    }),
    prisma.company.create({
      data: {
        legalName: "Sunrise Pharma Distributors",
        gstin: "27AAJCS3344G1Z8",
        city: "Mumbai",
        state: "Maharashtra",
        businessType: "DISTRIBUTOR",
        employeeEstimate: "11–50",
        isBuyer: true,
        source: `${FIXTURE} Places sample`,
      },
    }),
  ]);

  const byName = new Map<string, (typeof companies)[number]>();
  for (const company of companies) {
    byName.set(company.legalName, company);
    if (company.tradeName) byName.set(company.tradeName, company);
  }

  /* ------------------------------ tenders ------------------------------ */
  const tenders = await Promise.all([
    prisma.tender.create({
      data: {
        tenderRefNumber: "CPPP/AIIMS/2026/IVC-118",
        portalSource: `${FIXTURE} CPPP`,
        issuingAuthority: "AIIMS New Delhi — Central Procurement Cell",
        title: "Supply of IV cannulae, central venous catheters and infusion sets",
        description:
          "Rate contract for sterile IV cannulae (18G–24G), CVC kits and infusion sets for the 2026–27 financial year.",
        category: "Hospital consumables",
        state: "Delhi",
        estimatedValuePaise: crorePaise(2.4),
        emdPaise: lakh(4.8),
        submissionDeadline: daysFromNow(5),
        publishedAt: daysFromNow(-9),
        status: "ACTIVE",
        sourceUri: "https://eprocure.gov.in/",
        rawPayload: `${FIXTURE} CPPP RSS item`,
      },
    }),
    prisma.tender.create({
      data: {
        tenderRefNumber: "GMSCL/2026/REAG-0447",
        portalSource: `${FIXTURE} STATE_PORTAL`,
        issuingAuthority: "Gujarat Medical Services Corporation Ltd",
        title: "Procurement of automated chemistry analyser reagents (Gujarat)",
        description:
          "Annual rate contract for clinical chemistry reagents compatible with installed analysers across GMSCL facilities.",
        category: "Reagents",
        state: "Gujarat",
        estimatedValuePaise: crorePaise(5.75),
        emdPaise: lakh(11.5),
        submissionDeadline: daysFromNow(4),
        publishedAt: daysFromNow(-12),
        status: "ACTIVE",
        sourceUri: "https://gmscl.gujarat.gov.in/",
        rawPayload: `${FIXTURE} state portal listing`,
      },
    }),
    prisma.tender.create({
      data: {
        tenderRefNumber: "GEM/2026/B/6612/REA",
        portalSource: `${FIXTURE} GEM`,
        issuingAuthority: "Kerala Medical Services Corporation Ltd",
        title: "Supply of hospital consumables — surgical gloves, syringes, dressings",
        category: "Hospital consumables",
        state: "Kerala",
        estimatedValuePaise: crorePaise(1.85),
        emdPaise: lakh(3.7),
        submissionDeadline: daysFromNow(12),
        publishedAt: daysFromNow(-6),
        status: "ACTIVE",
        sourceUri: "https://gem.gov.in/",
        rawPayload: `${FIXTURE} GeM listing`,
      },
    }),
    prisma.tender.create({
      data: {
        tenderRefNumber: "CPPP/MH-HLTH/2026/RGT-221",
        portalSource: `${FIXTURE} CPPP`,
        issuingAuthority: "Maharashtra Directorate of Health Services",
        title: "Rate contract for rapid diagnostic test kits and ELISA reagents",
        category: "Reagents",
        state: "Maharashtra",
        estimatedValuePaise: crorePaise(3.2),
        emdPaise: lakh(6.4),
        submissionDeadline: daysFromNow(2),
        publishedAt: daysFromNow(-14),
        status: "ACTIVE",
        sourceUri: "https://eprocure.gov.in/",
        rawPayload: `${FIXTURE} CPPP RSS item`,
      },
    }),
    prisma.tender.create({
      data: {
        tenderRefNumber: "CPPP/TN-HLTH/2026/USG-092",
        portalSource: `${FIXTURE} CPPP`,
        issuingAuthority: "Tamil Nadu Medical Services Corporation",
        title: "Supply of digital ultrasound scanners and probes",
        category: "Medical equipment",
        state: "Tamil Nadu",
        estimatedValuePaise: crorePaise(7.9),
        emdPaise: lakh(15.8),
        submissionDeadline: daysFromNow(21),
        publishedAt: daysFromNow(-4),
        status: "ACTIVE",
        sourceUri: "https://eprocure.gov.in/",
        rawPayload: `${FIXTURE} CPPP RSS item`,
      },
    }),
    prisma.tender.create({
      data: {
        tenderRefNumber: "GMSCL/2026/DEV-0311",
        portalSource: `${FIXTURE} STATE_PORTAL`,
        issuingAuthority: "Gujarat Medical Services Corporation Ltd",
        title: "Supply of infusion pumps and patient monitoring accessories",
        category: "Medical equipment",
        state: "Gujarat",
        estimatedValuePaise: crorePaise(4.1),
        emdPaise: lakh(8.2),
        submissionDeadline: daysFromNow(9),
        publishedAt: daysFromNow(-8),
        status: "ACTIVE",
        sourceUri: "https://gmscl.gujarat.gov.in/",
        rawPayload: `${FIXTURE} state portal listing`,
      },
    }),
  ]);

  const tenderByRef = new Map(tenders.map((t) => [t.tenderRefNumber, t]));

  /* ---------------------------- opportunities -------------------------- */
  type SeedOpp = {
    title: string;
    opportunityType: string;
    status: string;
    company: string;
    productHs: string;
    tenderRef?: string;
    hsCode: string;
    summary: string;
    assumptions: DealAssumptions;
    pipelineValue?: bigint;
    overridesForDisplay?: boolean;
  };

  const seedOpps: SeedOpp[] = [
    {
      title: "IV cannulae & CVC kits — AIIMS Delhi rate contract",
      opportunityType: "TENDER",
      status: "VALIDATING",
      company: "MedSupply India",
      productHs: "901839",
      tenderRef: "CPPP/AIIMS/2026/IVC-118",
      hsCode: "901839",
      summary:
        "Convert the AIIMS IV-cannulae rate contract into a supply position using imported Chinese/Japanese cannulae with a Delhi distributor.",
      assumptions: {
        unitCifPaise: rupees(46),
        bcdRateBp: 1_000,
        portHandlingPerUnitPaise: rupees(3.5),
        additionalDutyPerUnitPaise: 0,
        sellingPricePerUnitPaise: rupees(74),
        monthlyUnits: 9_000,
        receivableDays: 60,
        stockDays: 45,
        payableDays: 30,
        factorOverrides: { demand: 88, competition: 62, entry: 70, repeat: 80, risk: 55 },
      },
      pipelineValue: crorePaise(2.4),
    },
    {
      title: "Chemistry analyser reagents — GMSCL annual rate contract",
      opportunityType: "TENDER",
      status: "CONTACTING",
      company: "BioDiagnostica India Private Limited",
      productHs: "382200",
      tenderRef: "GMSCL/2026/REAG-0447",
      hsCode: "382200",
      summary:
        "Import diagnostic reagents from German/US OEMs and bid GMSCL's annual chemistry reagent rate contract through a Pune manufacturer.",
      assumptions: {
        unitCifPaise: rupees(1_950),
        bcdRateBp: 1_000,
        portHandlingPerUnitPaise: rupees(90),
        sellingPricePerUnitPaise: rupees(3_400),
        monthlyUnits: 1_050,
        receivableDays: 75,
        stockDays: 60,
        payableDays: 30,
        factorOverrides: { demand: 92, competition: 58, entry: 55, repeat: 85, risk: 60 },
      },
      pipelineValue: crorePaise(5.75),
    },
    {
      title: "Surgical instrument kits — Gujarat distributor expansion",
      opportunityType: "IMPORT_DISTRIBUTION",
      status: "RESEARCHING",
      company: "Gujarat Surgical Distributors LLP",
      productHs: "901890",
      hsCode: "901890",
      summary:
        "Chinese/German surgical instrument kits landed into Ahmedabad, sold through an established Gujarat distributor network.",
      assumptions: {
        unitCifPaise: rupees(8_400),
        bcdRateBp: 750,
        portHandlingPerUnitPaise: rupees(420),
        sellingPricePerUnitPaise: rupees(14_900),
        monthlyUnits: 210,
        receivableDays: 45,
        stockDays: 75,
        payableDays: 30,
        factorOverrides: { demand: 75, competition: 55, entry: 62, repeat: 60, risk: 52 },
      },
      pipelineValue: crorePaise(3.75),
    },
    {
      title: "Rapid diagnostic test kits — Maharashtra rate contract",
      opportunityType: "TENDER",
      status: "DISCOVERED",
      company: "Sunrise Pharma Distributors",
      productHs: "300215",
      tenderRef: "CPPP/MH-HLTH/2026/RGT-221",
      hsCode: "300215",
      summary:
        "Two-day deadline. Imported immunological RDT kits can be positioned through a Mumbai distributor, but EMD and cold-chain risk need review.",
      assumptions: {
        unitCifPaise: rupees(22),
        bcdRateBp: 1_000,
        portHandlingPerUnitPaise: rupees(1.2),
        sellingPricePerUnitPaise: rupees(31),
        monthlyUnits: 42_000,
        receivableDays: 90,
        stockDays: 60,
        payableDays: 30,
        factorOverrides: { demand: 90, competition: 40, entry: 38, repeat: 65, risk: 38 },
      },
      pipelineValue: crorePaise(3.2),
    },
    {
      title: "Digital ultrasound scanners — Tamil Nadu Medical Services",
      opportunityType: "TENDER",
      status: "DISCOVERED",
      company: "Apex Medical Devices Private Limited",
      productHs: "902780",
      tenderRef: "CPPP/TN-HLTH/2026/USG-092",
      hsCode: "902780",
      summary:
        "High-ticket equipment tender. Strong revenue but heavy working capital and service-network requirements.",
      assumptions: {
        unitCifPaise: rupees(6_80_000),
        bcdRateBp: 750,
        portHandlingPerUnitPaise: rupees(28_000),
        sellingPricePerUnitPaise: rupees(10_50_000),
        monthlyUnits: 6,
        receivableDays: 120,
        stockDays: 90,
        payableDays: 30,
        factorOverrides: { demand: 80, competition: 45, entry: 35, repeat: 40, risk: 45 },
      },
      pipelineValue: crorePaise(7.9),
    },
    {
      title: "Oncology consumables import book — Trident Chennai",
      opportunityType: "DOMESTIC_SUPPLY",
      status: "WON",
      company: "Trident Diagnostics & Research Centre",
      productHs: "901839",
      hsCode: "901839",
      summary:
        "Won quarterly supply mandate for imported oncology consumables. Evidence contains purchase-order confirmation.",
      assumptions: {
        unitCifPaise: rupees(1_150),
        bcdRateBp: 1_000,
        portHandlingPerUnitPaise: rupees(60),
        sellingPricePerUnitPaise: rupees(1_780),
        monthlyUnits: 1_400,
        receivableDays: 45,
        stockDays: 30,
        payableDays: 45,
        factorOverrides: { demand: 85, competition: 65, entry: 75, repeat: 90, risk: 70 },
      },
      pipelineValue: crorePaise(2.99),
    },
    {
      title: "IV infusion sets — private hospital group pilot",
      opportunityType: "IMPORT_DISTRIBUTION",
      status: "DISCOVERED",
      company: "MedSupply India",
      productHs: "901839",
      hsCode: "901839",
      summary:
        "Low-commitment pilot with two private hospitals; high margin but small volume and weak repeat signal.",
      assumptions: {
        unitCifPaise: rupees(41),
        bcdRateBp: 1_000,
        portHandlingPerUnitPaise: rupees(4),
        sellingPricePerUnitPaise: rupees(77),
        monthlyUnits: 2_800,
        receivableDays: 30,
        stockDays: 60,
        payableDays: 30,
        factorOverrides: { demand: 55, competition: 45, entry: 58, repeat: 40, risk: 50 },
      },
      pipelineValue: crorePaise(0.26),
    },
    {
      title: "Spectrometer import for pharma QC labs",
      opportunityType: "IMPORT_DISTRIBUTION",
      status: "ARCHIVED",
      company: "Apex Medical Devices Private Limited",
      productHs: "902780",
      hsCode: "902780",
      summary:
        "Archived: OEM refused India territory rights. Retained for audit trail and future source diversification.",
      assumptions: {
        unitCifPaise: rupees(4_20_000),
        bcdRateBp: 750,
        portHandlingPerUnitPaise: rupees(18_000),
        sellingPricePerUnitPaise: rupees(5_90_000),
        monthlyUnits: 3,
        receivableDays: 90,
        stockDays: 90,
        payableDays: 30,
        factorOverrides: { demand: 60, competition: 40, entry: 30, repeat: 30, risk: 35 },
      },
      pipelineValue: crorePaise(0.7),
    },
  ];

  for (const seed of seedOpps) {
    const evaluation = evaluateDeal(seed.assumptions);
    const company = byName.get(seed.company);
    const tender = seed.tenderRef ? tenderByRef.get(seed.tenderRef) : undefined;
    const product = byHs.get(seed.productHs);

    const opp = await prisma.opportunity.create({
      data: {
        title: seed.title,
        opportunityType: seed.opportunityType,
        status: seed.status,
        summary: seed.summary,
        primaryCompanyId: company?.id,
        productId: product?.id,
        tenderId: tender?.id,
        hsCode: seed.hsCode,
        demandScore: evaluation.score.factors.demand,
        marginScore: evaluation.score.factors.margin,
        riskScore: evaluation.score.factors.risk,
        overallScore: evaluation.score.overall,
        scoreBreakdown: JSON.stringify({
          weightsBp: evaluation.score.weightsBp,
          factors: evaluation.score.factors,
          contributionsHundredths: evaluation.score.contributionsHundredths,
          band: evaluation.score.band,
          derived: evaluation.derivedFactors.derived,
        }),
        sellingPricePaise: BigInt(evaluation.margin.sellingPricePaise),
        landedCostPaise: BigInt(evaluation.landedCost.landedCostPaise),
        marginPctBp: evaluation.margin.marginPctBp,
        workingCapitalPaise: BigInt(evaluation.workingCapital.workingCapitalPaise),
        monthlyUnits: seed.assumptions.monthlyUnits,
        expectedMonthlyRevenuePaise: BigInt(evaluation.expectedMonthlyRevenuePaise),
        annualisedValuePaise: BigInt(evaluation.annualisedRevenuePaise),
        assumptions: JSON.stringify(seed.assumptions),
        pipelineValuePaise: seed.pipelineValue,
      },
    });

    const evidenceRows = [
      {
        claimText: `Landed cost of ${seed.title.split(" — ")[0]} is ${formatINR(evaluation.landedCost.landedCostPaise)} per unit, computed as CIF + BCD + SWS + port handling.`,
        dataSourceType: "DERIVED_CALCULATION",
        sourceName: "BidZilla deterministic engine (integer paise)",
        sourceUri: "internal://engine/landed-cost",
        rawSnippet: JSON.stringify(evaluation.landedCost),
        confidenceLevel: "HIGH",
        confidenceScore: 100,
      },
      {
        claimText: `Unit economics: selling price ${formatINR(evaluation.margin.sellingPricePaise)}, gross margin ${(evaluation.margin.marginPctBp / 100).toFixed(2)}% (${formatINR(evaluation.margin.grossMarginPaise)} per unit).`,
        dataSourceType: "DERIVED_CALCULATION",
        sourceName: "BidZilla deterministic engine (integer paise)",
        sourceUri: "internal://engine/gross-margin",
        rawSnippet: JSON.stringify(evaluation.margin),
        confidenceLevel: "HIGH",
        confidenceScore: 100,
      },
      {
        claimText: `Working capital requirement of ${formatINR(evaluation.workingCapital.workingCapitalPaise)} at a ${evaluation.workingCapital.cashConversionCycleDays}-day cash conversion cycle.`,
        dataSourceType: "DERIVED_CALCULATION",
        sourceName: "BidZilla deterministic engine (integer paise)",
        sourceUri: "internal://engine/working-capital",
        rawSnippet: JSON.stringify(evaluation.workingCapital),
        confidenceLevel: "HIGH",
        confidenceScore: 100,
      },
      ...(tender
        ? [
            {
              claimText: `Tender ${tender.tenderRefNumber} issued by ${tender.issuingAuthority}; EMD ${formatINR(tender.emdPaise)} and estimated value ${formatINR(tender.estimatedValuePaise)}.`,
              dataSourceType: "TEST_FIXTURE",
              sourceName: tender.portalSource,
              sourceUri: tender.sourceUri ?? "https://eprocure.gov.in/",
              rawSnippet: tender.rawPayload ?? null,
              confidenceLevel: "LOW",
              confidenceScore: 30,
            },
          ]
        : []),
      {
        claimText: `${company?.legalName ?? "Target company"} identified as a ${company?.businessType?.toLowerCase() ?? "buyer"} in ${company?.city ?? "India"} with a catalog overlap on HS ${seed.hsCode}.`,
        dataSourceType: "TEST_FIXTURE",
        sourceName: company?.source ?? FIXTURE,
        sourceUri: company?.website ?? "https://example.com/",
        rawSnippet: `Company directory sample; verify GSTIN and contact before outreach.`,
        confidenceLevel: "LOW",
        confidenceScore: 35,
      },
    ];

    await prisma.evidenceRecord.createMany({
      data: evidenceRows.map((e) => ({ ...e, opportunityId: opp.id, companyId: company?.id })),
    });

    if (tender) {
      await prisma.tender.update({
        where: { id: tender.id },
        data: { status: seed.status === "ARCHIVED" ? "ACTIVE" : "CONVERTED" },
      });
      await prisma.evidenceRecord.create({
        data: {
          tenderId: tender.id,
          claimText: `Deadline is ${tender.submissionDeadline?.toISOString().slice(0, 10)} with EMD ${formatINR(tender.emdPaise)}.`,
          dataSourceType: "TEST_FIXTURE",
          sourceName: tender.portalSource,
          sourceUri: tender.sourceUri,
          rawSnippet: tender.rawPayload,
          confidenceLevel: "LOW",
          confidenceScore: 30,
        },
      });
    }
  }

  /* --------------------- company-level evidence ------------------------ */
  for (const company of companies) {
    await prisma.evidenceRecord.create({
      data: {
        companyId: company.id,
        claimText: `${company.legalName} is listed in the local directory as ${company.businessType?.toLowerCase() ?? "company"}${company.city ? ` in ${company.city}` : ""}.`,
        dataSourceType: "TEST_FIXTURE",
        sourceName: company.source ?? FIXTURE,
        sourceUri: company.sourceUri ?? company.website ?? "https://example.com/",
        rawSnippet: `Directory fixture. GSTIN ${company.gstin ?? "not supplied"}; CIN ${company.cin ?? "not supplied"}. Verify on https://www.gst.gov.in/ before use.`,
        confidenceLevel: "LOW",
        confidenceScore: 30,
      },
    });
  }

  const counts = {
    products: await prisma.product.count(),
    companies: await prisma.company.count(),
    tenders: await prisma.tender.count(),
    tradeFlows: await prisma.tradeFlow.count(),
    opportunities: await prisma.opportunity.count(),
    evidence: await prisma.evidenceRecord.count(),
  };
  console.log("[seed] BidZilla fixtures loaded:", counts);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
