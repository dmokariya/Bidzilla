import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError } from "@/lib/api-utils";
import { fetchGujaratTenders } from "@/lib/adapters/tenders/gujarat";
import { persistTendersBulk } from "@/lib/services/tenders";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const bodySchema = z.object({
  days: z.number().int().min(1).max(60).optional(),
  vadodaraOnly: z.boolean().optional(),
  includeVmc: z.boolean().optional(),
  includeState: z.boolean().optional(),
});

export async function POST(request: Request) {
  try {
    const body = bodySchema.parse(await request.json().catch(() => ({})));
    const result = await fetchGujaratTenders(body);

    const persisted = await persistTendersBulk(result.tenders, {
      dataSourceType: "API_FEED",
      sourceLabel: "Gujarat official portals · VMC + nProcure",
      sourceUri: result.sourceUri,
      confidenceLevel: "MEDIUM",
      confidenceScore: 65,
    });

    const vmcCount = result.tenders.filter((t) => t.portalSource === "VMC Vadodara").length;
    const stateCount = result.tenders.length - vmcCount;

    return NextResponse.json({
      mode: "GUJARAT",
      fetchedAt: result.fetchedAt,
      fetched: result.tenders.length,
      vmcCount,
      stateCount,
      created: persisted.created,
      updated: persisted.updated,
      rejected: result.rejected,
      coverage: result.coverage,
      warnings: [...result.warnings, ...persisted.warnings],
    });
  } catch (error) {
    return apiError(error);
  }
}
