import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError } from "@/lib/api-utils";
import { PipeworxTenderProvider } from "@/lib/adapters/tenders/pipeworx";
import { persistTenders } from "@/lib/services/tenders";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  keyword: z.string().trim().min(2).max(120).optional(),
  state: z.string().trim().max(80).optional(),
  limit: z.number().int().min(1).max(20).optional(),
});

export async function POST(request: Request) {
  try {
    const body = bodySchema.parse(await request.json().catch(() => ({})));
    const provider = new PipeworxTenderProvider();
    if (!provider.isConfigured()) {
      return NextResponse.json(
        { error: "Pipeworx is disabled (PIPEWORX_ENABLED=false)." },
        { status: 412 },
      );
    }

    const result = await provider.search({
      keyword: body.keyword,
      state: body.state,
      limit: body.limit,
    });

    const persisted = await persistTenders(result.tenders, {
      dataSourceType: "API_FEED",
      sourceLabel: "Pipeworx India Tenders · CPPP/GePNIC",
      sourceUri: result.sourceUri,
      confidenceLevel: "MEDIUM",
      confidenceScore: 60,
    });

    return NextResponse.json({
      mode: "PIPEWORX",
      feedShape: result.feedShape,
      fetchedAt: result.fetchedAt,
      ...persisted,
      rejected: result.rejected,
      warnings: [...result.warnings, ...persisted.warnings],
    });
  } catch (error) {
    return apiError(error);
  }
}
