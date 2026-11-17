import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError } from "@/lib/api-utils";
import { parseDgcisCsv } from "@/lib/adapters/trade";
import { persistTradeFlows } from "@/lib/services/trade";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  csv: z.string().min(10, "CSV is empty").max(5_000_000, "CSV exceeds the 5 MB local limit"),
});

export async function POST(request: Request) {
  try {
    const { csv } = bodySchema.parse(await request.json());
    const parsed = parseDgcisCsv(csv);

    if (parsed.rows.length === 0) {
      return NextResponse.json(
        {
          error: "No valid rows parsed. Nothing was written.",
          issues: parsed.errors.slice(0, 50),
          detectedColumns: parsed.detectedColumns,
        },
        { status: 400 },
      );
    }

    const persisted = await persistTradeFlows(parsed.rows, {
      dataSourceType: "CSV_INGEST",
      sourceName: "DGCIS CSV bulk ingest",
      sourceUri: "internal://ingest/dgcis",
      confidenceLevel: "MEDIUM",
      confidenceScore: 70,
      claimPrefix: "DGCIS CSV ingest:",
      rawSnippet: parsed.rows[0]?.rawSnippet ?? null,
    });

    return NextResponse.json({
      saved: persisted.saved,
      hsCodes: persisted.hsCodes,
      totalValuePaise: persisted.totalValuePaise,
      validRows: parsed.rows.length,
      rejectedRows: parsed.errors.length,
      issues: parsed.errors.slice(0, 50),
      detectedColumns: parsed.detectedColumns,
    });
  } catch (error) {
    return apiError(error);
  }
}
