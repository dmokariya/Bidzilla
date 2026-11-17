import "server-only";

import { prisma } from "@/lib/db";
import {
  opportunityInclude,
  serializeOpportunity,
  serializeTender,
  serializeEvidence,
  safeUri,
  bigToNumber,
  type OpportunityDTO,
  type TenderDTO,
  type EvidenceDTO,
} from "@/lib/serializers";
import { aggregateTradeFlows, type TradeAggregate, type TradeFlowInput } from "@/lib/analytics/trade";
import { rankOpportunities } from "@/lib/math/engine";

export async function listOpportunities(): Promise<OpportunityDTO[]> {
  const records = await prisma.opportunity.findMany({
    include: opportunityInclude,
    orderBy: [{ overallScore: "desc" }, { createdAt: "desc" }],
  });
  return records.map(serializeOpportunity);
}

export async function getOpportunity(id: string): Promise<OpportunityDTO | null> {
  const record = await prisma.opportunity.findUnique({ where: { id }, include: opportunityInclude });
  return record ? serializeOpportunity(record) : null;
}

export async function listProducts() {
  return prisma.product.findMany({ orderBy: [{ category: "asc" }, { title: "asc" }] });
}

export async function listCompanies(query?: string, limit = 100) {
  const q = query?.trim();
  return prisma.company.findMany({
    where: q
      ? {
          OR: [
            { legalName: { contains: q } },
            { tradeName: { contains: q } },
            { gstin: { contains: q } },
            { city: { contains: q } },
            { state: { contains: q } },
          ],
        }
      : undefined,
    orderBy: { updatedAt: "desc" },
    take: limit,
  });
}

export interface CompanyDetailDTO {
  id: string;
  legalName: string;
  tradeName: string | null;
  cin: string | null;
  gstin: string | null;
  city: string | null;
  state: string | null;
  website: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  businessType: string | null;
  employeeEstimate: string | null;
  annualTurnoverBand: string | null;
  source: string | null;
  sourceUri: string | null;
  verified: boolean;
  isBuyer: boolean;
  isSupplier: boolean;
  notes: string | null;
  updatedAt: string;
  evidence: EvidenceDTO[];
  opportunities: Array<{
    id: string;
    title: string;
    status: string;
    opportunityType: string;
    overallScore: number;
    marginPctBp: number;
    hsCode: string | null;
    productTitle: string | null;
    tenderRef: string | null;
  }>;
  detectedProducts: Array<{ hsCode: string; title: string; category: string }>;
}

export async function getCompanyDetail(id: string): Promise<CompanyDetailDTO | null> {
  const company = await prisma.company.findUnique({
    where: { id },
    include: {
      evidence: { orderBy: { capturedAt: "desc" } },
      opportunities: {
        include: { product: true, tender: true },
        orderBy: { overallScore: "desc" },
      },
    },
  });
  if (!company) return null;

  const productMap = new Map<string, { hsCode: string; title: string; category: string }>();
  for (const opp of company.opportunities) {
    if (opp.product) {
      productMap.set(opp.product.id, {
        hsCode: opp.product.hsCode,
        title: opp.product.title,
        category: opp.product.category,
      });
    }
  }

  return {
    id: company.id,
    legalName: company.legalName,
    tradeName: company.tradeName,
    cin: company.cin,
    gstin: company.gstin,
    city: company.city,
    state: company.state,
    website: safeUri(company.website),
    phone: company.phone,
    email: company.email,
    address: company.address,
    businessType: company.businessType,
    employeeEstimate: company.employeeEstimate,
    annualTurnoverBand: company.annualTurnoverBand,
    source: company.source,
    sourceUri: safeUri(company.sourceUri),
    verified: company.verified,
    isBuyer: company.isBuyer,
    isSupplier: company.isSupplier,
    notes: company.notes,
    updatedAt: company.updatedAt.toISOString(),
    evidence: company.evidence.map(serializeEvidence),
    opportunities: company.opportunities.map((opp) => ({
      id: opp.id,
      title: opp.title,
      status: opp.status,
      opportunityType: opp.opportunityType,
      overallScore: opp.overallScore,
      marginPctBp: opp.marginPctBp,
      hsCode: opp.hsCode,
      productTitle: opp.product?.title ?? null,
      tenderRef: opp.tender?.tenderRefNumber ?? null,
    })),
    detectedProducts: Array.from(productMap.values()),
  };
}

export interface TenderFilters {
  keyword?: string;
  state?: string;
  category?: string;
  withinDays?: number;
  status?: string;
  limit?: number;
  excludeSources?: string[];
}

export async function listTenders(filters: TenderFilters = {}): Promise<TenderDTO[]> {
  const now = new Date();
  const deadlineFilter: { gte?: Date; lte?: Date } = {};
  if (filters.withinDays !== undefined) {
    deadlineFilter.gte = now;
    deadlineFilter.lte = new Date(now.getTime() + filters.withinDays * 86_400_000);
  }

  const keyword = filters.keyword?.trim();
  const records = await prisma.tender.findMany({
    where: {
      ...(filters.status ? { status: filters.status } : {}),
      ...(filters.excludeSources?.length ? { portalSource: { notIn: filters.excludeSources } } : {}),
      ...(filters.state ? { state: { contains: filters.state } } : {}),
      ...(filters.category ? { category: { contains: filters.category } } : {}),
      ...(filters.withinDays !== undefined ? { submissionDeadline: deadlineFilter } : {}),
      ...(keyword
        ? {
            OR: [
              { title: { contains: keyword } },
              { description: { contains: keyword } },
              { issuingAuthority: { contains: keyword } },
              { tenderRefNumber: { contains: keyword } },
              { category: { contains: keyword } },
              { state: { contains: keyword } },
            ],
          }
        : {}),
    },
    include: { opportunity: { select: { id: true } } },
    orderBy: [{ submissionDeadline: "asc" }],
    take: filters.limit ?? 100,
  });

  return records.map(serializeTender);
}

export async function getTender(id: string) {
  const record = await prisma.tender.findUnique({
    where: { id },
    include: { opportunity: { select: { id: true } } },
  });
  return record ? serializeTender(record) : null;
}

export async function getTradeAggregate(hsCode: string): Promise<TradeAggregate> {
  const flows = await prisma.tradeFlow.findMany({
    where: { hsCode },
    orderBy: [{ year: "asc" }],
  });
  return aggregateTradeFlows(
    hsCode,
    flows.map<TradeFlowInput>((f) => ({
      id: f.id,
      hsCode: f.hsCode,
      year: f.year,
      tradeType: f.tradeType,
      partnerCountryIso: f.partnerCountryIso,
      partnerCountryName: f.partnerCountryName,
      valueInrPaise: f.valueInrPaise,
      quantity: f.quantity,
      unit: f.unit,
      sourceName: f.sourceName,
      sourceUri: f.sourceUri,
      capturedAt: f.capturedAt,
    })),
  );
}

export async function listTradeHsCodes() {
  const rows = await prisma.tradeFlow.findMany({
    select: { hsCode: true },
    distinct: ["hsCode"],
    orderBy: { hsCode: "asc" },
  });
  return rows.map((r) => r.hsCode);
}

export interface DashboardData {
  activeOpportunities: OpportunityDTO[];
  allOpportunities: OpportunityDTO[];
  bestOpportunities: OpportunityDTO[];
  pipelineValuePaise: number;
  wonValuePaise: number;
  evidenceCount: number;
  stageCounts: Record<string, number>;
  urgentTenders: TenderDTO[];
  activeTenderCount: number;
  highMarginImports: OpportunityDTO[];
  tradeHsCodes: string[];
  companyCount: number;
  productCount: number;
  tradeFlowCount: number;
  lastTradeCapturedAt: string | null;
}

const ACTIVE_STAGES = new Set(["DISCOVERED", "RESEARCHING", "VALIDATING", "CONTACTING"]);

export async function getDashboardData(): Promise<DashboardData> {
  const now = new Date();
  const opportunities = await listOpportunities();

  const active = opportunities.filter((o) => ACTIVE_STAGES.has(o.status));
  const pipelineValuePaise = active.reduce(
    (sum, o) => sum + (o.pipelineValuePaise ?? o.annualisedValuePaise ?? 0),
    0,
  );
  const wonValuePaise = opportunities
    .filter((o) => o.status === "WON")
    .reduce((sum, o) => sum + (o.pipelineValuePaise ?? o.annualisedValuePaise ?? 0), 0);

  const stageCounts: Record<string, number> = {};
  for (const o of opportunities) stageCounts[o.status] = (stageCounts[o.status] ?? 0) + 1;

  const urgentTenders = await prisma.tender.findMany({
    where: {
      status: { in: ["ACTIVE", "CONVERTED"] },
      submissionDeadline: { gte: now, lte: new Date(now.getTime() + 7 * 86_400_000) },
    },
    include: { opportunity: { select: { id: true } } },
    orderBy: { submissionDeadline: "asc" },
    take: 8,
  });

  const highMarginImports = active.filter(
    (o) => o.opportunityType === "IMPORT_DISTRIBUTION" && o.marginPctBp >= 2_500,
  );

  const [activeTenderCount, evidenceCount, tradeHsCodes, companyCount, productCount, tradeFlowCount, lastTradeFlow] =
    await Promise.all([
      prisma.tender.count({ where: { status: { in: ["ACTIVE", "CONVERTED"] } } }),
      prisma.evidenceRecord.count(),
      listTradeHsCodes(),
      prisma.company.count(),
      prisma.product.count(),
      prisma.tradeFlow.count(),
      prisma.tradeFlow.findFirst({ orderBy: { capturedAt: "desc" }, select: { capturedAt: true } }),
    ]);

  return {
    activeOpportunities: active,
    allOpportunities: opportunities,
    bestOpportunities: rankOpportunities(active).slice(0, 5),
    pipelineValuePaise,
    wonValuePaise,
    evidenceCount,
    stageCounts,
    urgentTenders: urgentTenders.map(serializeTender),
    activeTenderCount,
    highMarginImports,
    tradeHsCodes,
    companyCount,
    productCount,
    tradeFlowCount,
    lastTradeCapturedAt: lastTradeFlow?.capturedAt.toISOString() ?? null,
  };
}

export async function getCompanyOptions() {
  const rows = await prisma.company.findMany({
    select: { id: true, legalName: true, tradeName: true, city: true, state: true, businessType: true },
    orderBy: { legalName: "asc" },
    take: 500,
  });
  return rows;
}

export async function getEvidenceForOpportunity(opportunityId: string) {
  const rows = await prisma.evidenceRecord.findMany({
    where: { opportunityId },
    orderBy: { capturedAt: "desc" },
  });
  return rows.map(serializeEvidence);
}

export { bigToNumber };
