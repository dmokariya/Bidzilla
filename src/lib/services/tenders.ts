import "server-only";

import { prisma } from "@/lib/db";
import type { NormalizedTender } from "@/lib/adapters/tenders/types";

export interface PersistTenderSource {
  dataSourceType: "API_FEED" | "MANUAL" | "TEST_FIXTURE";
  sourceLabel: string;
  sourceUri: string | null;
  confidenceLevel: "HIGH" | "MEDIUM" | "LOW";
  confidenceScore: number;
}

export interface PersistTenderResult {
  created: number;
  updated: number;
  tenderIds: string[];
  warnings: string[];
}

export async function persistTenders(
  tenders: NormalizedTender[],
  source: PersistTenderSource,
): Promise<PersistTenderResult> {
  let created = 0;
  let updated = 0;
  const tenderIds: string[] = [];
  const warnings: string[] = [];

  for (const tender of tenders) {
    const existing = await prisma.tender.findUnique({
      where: { tenderRefNumber: tender.tenderRefNumber },
    });

    const record = await prisma.tender.upsert({
      where: { tenderRefNumber: tender.tenderRefNumber },
      create: {
        tenderRefNumber: tender.tenderRefNumber,
        portalSource: tender.portalSource,
        issuingAuthority: tender.issuingAuthority,
        title: tender.title,
        description: tender.description,
        category: tender.category,
        state: tender.state,
        estimatedValuePaise:
          tender.estimatedValuePaise === null ? null : BigInt(tender.estimatedValuePaise),
        emdPaise: tender.emdPaise === null ? null : BigInt(tender.emdPaise),
        submissionDeadline: tender.submissionDeadline,
        publishedAt: tender.publishedAt,
        status: "ACTIVE",
        sourceUri: tender.sourceUri,
        rawPayload: tender.rawPayload,
      },
      update: {
        title: tender.title,
        description: tender.description,
        issuingAuthority: tender.issuingAuthority,
        category: tender.category,
        state: tender.state,
        estimatedValuePaise:
          tender.estimatedValuePaise === null ? null : BigInt(tender.estimatedValuePaise),
        emdPaise: tender.emdPaise === null ? null : BigInt(tender.emdPaise),
        submissionDeadline: tender.submissionDeadline,
        sourceUri: tender.sourceUri,
        rawPayload: tender.rawPayload,
        // Never resurrect a converted/closed notice or erase its link.
        ...(existing?.status === "ACTIVE" || !existing ? { status: "ACTIVE" } : {}),
      },
    });

    tenderIds.push(record.id);
    if (existing) updated += 1;
    else created += 1;

    if (!tender.submissionDeadline) {
      warnings.push(`Tender ${tender.tenderRefNumber} has no submission deadline.`);
    }

    // One primary citation per tender+source. Do not duplicate on re-ingest.
    const duplicateEvidence = await prisma.evidenceRecord.findFirst({
      where: {
        tenderId: record.id,
        dataSourceType: source.dataSourceType,
        sourceName: source.sourceLabel,
      },
    });
    if (!duplicateEvidence) {
      await prisma.evidenceRecord.create({
        data: {
          tenderId: record.id,
          claimText: `${tender.tenderRefNumber} — "${tender.title}" issued by ${tender.issuingAuthority}; deadline ${
            tender.submissionDeadline?.toISOString() ?? "not published"
          }.`,
          dataSourceType: source.dataSourceType,
          sourceName: source.sourceLabel,
          sourceUri: source.sourceUri ?? tender.sourceUri,
          rawSnippet: tender.rawPayload.slice(0, 20_000),
          confidenceLevel: source.confidenceLevel,
          confidenceScore: source.confidenceScore,
        },
      });
    }
  }

  return { created, updated, tenderIds, warnings };
}

/**
 * Bulk tender persistence for multi-thousand-notice state reports.
 * Deduplicates refs, bulk-creates new records, updates existing ones and
 * writes one citation per newly created tender (skipping existing citations).
 */
export async function persistTendersBulk(
  tenders: NormalizedTender[],
  source: PersistTenderSource,
): Promise<PersistTenderResult> {
  const unique = new Map<string, NormalizedTender>();
  for (const tender of tenders) unique.set(tender.tenderRefNumber, tender);
  const input = Array.from(unique.values());

  const existingMap = new Map<string, { id: string; status: string }>();
  for (let i = 0; i < input.length; i += 400) {
    const chunk = input.slice(i, i + 400);
    const rows = await prisma.tender.findMany({
      where: { tenderRefNumber: { in: chunk.map((t) => t.tenderRefNumber) } },
      select: { id: true, tenderRefNumber: true, status: true },
    });
    for (const row of rows) existingMap.set(row.tenderRefNumber, { id: row.id, status: row.status });
  }

  const toCreate = input.filter((t) => !existingMap.has(t.tenderRefNumber));
  const toUpdate = input.filter((t) => existingMap.has(t.tenderRefNumber));

  const dataFor = (tender: NormalizedTender) => ({
    tenderRefNumber: tender.tenderRefNumber,
    portalSource: tender.portalSource,
    issuingAuthority: tender.issuingAuthority,
    title: tender.title,
    description: tender.description,
    category: tender.category,
    state: tender.state,
    estimatedValuePaise:
      tender.estimatedValuePaise === null ? null : BigInt(tender.estimatedValuePaise),
    emdPaise: tender.emdPaise === null ? null : BigInt(tender.emdPaise),
    submissionDeadline: tender.submissionDeadline,
    publishedAt: tender.publishedAt,
    status: "ACTIVE",
    sourceUri: tender.sourceUri,
    rawPayload: tender.rawPayload,
  });

  let created = 0;
  for (let i = 0; i < toCreate.length; i += 200) {
    const chunk = toCreate.slice(i, i + 200);
    const result = await prisma.tender.createMany({ data: chunk.map(dataFor) });
    created += result.count;
  }

  for (let i = 0; i < toUpdate.length; i += 100) {
    const chunk = toUpdate.slice(i, i + 100);
    await prisma.$transaction(
      chunk.map((tender) => {
        const existing = existingMap.get(tender.tenderRefNumber)!;
        return prisma.tender.update({
          where: { id: existing.id },
          data: {
            title: tender.title,
            description: tender.description,
            issuingAuthority: tender.issuingAuthority,
            category: tender.category,
            state: tender.state,
            estimatedValuePaise:
              tender.estimatedValuePaise === null ? null : BigInt(tender.estimatedValuePaise),
            emdPaise: tender.emdPaise === null ? null : BigInt(tender.emdPaise),
            submissionDeadline: tender.submissionDeadline,
            sourceUri: tender.sourceUri,
            rawPayload: tender.rawPayload,
            ...(existing.status === "ACTIVE" ? { status: "ACTIVE" } : {}),
          },
        });
      }),
    );
  }

  // Map refs -> ids for evidence.
  const idMap = new Map<string, string>();
  for (let i = 0; i < input.length; i += 400) {
    const chunk = input.slice(i, i + 400);
    const rows = await prisma.tender.findMany({
      where: { tenderRefNumber: { in: chunk.map((t) => t.tenderRefNumber) } },
      select: { id: true, tenderRefNumber: true },
    });
    for (const row of rows) idMap.set(row.tenderRefNumber, row.id);
  }

  const ids = Array.from(idMap.values());
  const cited = new Set<string>();
  for (let i = 0; i < ids.length; i += 400) {
    const chunk = ids.slice(i, i + 400);
    const rows = await prisma.evidenceRecord.findMany({
      where: { tenderId: { in: chunk }, sourceName: source.sourceLabel },
      select: { tenderId: true },
    });
    for (const row of rows) if (row.tenderId) cited.add(row.tenderId);
  }

  const evidenceData = input
    .map((tender) => {
      const id = idMap.get(tender.tenderRefNumber);
      if (!id || cited.has(id)) return null;
      return {
        tenderId: id,
        claimText: `${tender.tenderRefNumber} — "${tender.title}" issued by ${tender.issuingAuthority}; deadline ${
          tender.submissionDeadline?.toISOString() ?? "not published"
        }.`,
        dataSourceType: source.dataSourceType,
        sourceName: source.sourceLabel,
        sourceUri: source.sourceUri ?? tender.sourceUri,
        rawSnippet: tender.rawPayload.slice(0, 20_000),
        confidenceLevel: source.confidenceLevel,
        confidenceScore: source.confidenceScore,
      };
    })
    .filter((row): row is NonNullable<typeof row> => row !== null);

  for (let i = 0; i < evidenceData.length; i += 200) {
    await prisma.evidenceRecord.createMany({ data: evidenceData.slice(i, i + 200) });
  }

  return {
    created,
    updated: toUpdate.length,
    tenderIds: ids,
    warnings: [],
  };
}
