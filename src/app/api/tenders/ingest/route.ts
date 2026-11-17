import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError } from "@/lib/api-utils";
import {
  getTenderFixtures,
  getTenderProviders,
  parseCpppFeed,
} from "@/lib/adapters/tenders";
import { AdapterError } from "@/lib/adapters/tenders/types";
import { persistTenders } from "@/lib/services/tenders";
import { allowTestFixtures } from "@/lib/domain";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  xml: z.string().min(20, "XML payload is too short").max(10_000_000).optional(),
  sourceUri: z.string().max(2_000).optional(),
  fixture: z.boolean().optional(),
});

export async function POST(request: Request) {
  try {
    const raw = await request.json().catch(() => ({}));
    const body = bodySchema.parse(raw);

    if (body.fixture) {
      if (!allowTestFixtures()) {
        return NextResponse.json(
          { error: "Test fixtures are disabled (ALLOW_TEST_FIXTURES=false)." },
          { status: 403 },
        );
      }
      const fixture = getTenderFixtures();
      const persisted = await persistTenders(fixture.tenders, {
        dataSourceType: "TEST_FIXTURE",
        sourceLabel: "[TEST_FIXTURE] isolated tender fixture engine",
        sourceUri: fixture.sourceUri,
        confidenceLevel: "LOW",
        confidenceScore: 25,
      });
      return NextResponse.json({
        mode: "TEST_FIXTURE",
        ...persisted,
        rejected: fixture.rejected,
        warnings: [...fixture.warnings, ...persisted.warnings],
      });
    }

    if (body.xml) {
      let parsed;
      try {
        parsed = parseCpppFeed(body.xml, body.sourceUri ?? "internal://upload/tender-feed.xml");
      } catch (error) {
        if (error instanceof AdapterError) {
          return NextResponse.json({ error: error.message }, { status: 400 });
        }
        throw error;
      }
      const persisted = await persistTenders(parsed.tenders, {
        dataSourceType: "MANUAL",
        sourceLabel: "Uploaded procurement XML",
        sourceUri: body.sourceUri ?? "internal://upload/tender-feed.xml",
        confidenceLevel: "MEDIUM",
        confidenceScore: 55,
      });
      return NextResponse.json({
        mode: "XML_UPLOAD",
        feedShape: parsed.feedShape,
        ...persisted,
        rejected: parsed.rejected,
        warnings: [...parsed.warnings, ...persisted.warnings],
      });
    }

    const provider = getTenderProviders()[0];
    const result = await provider.fetchActiveTenders();
    const persisted = await persistTenders(result.tenders, {
      dataSourceType: "API_FEED",
      sourceLabel: `Procurement feed · ${result.feedShape}`,
      sourceUri: result.sourceUri,
      confidenceLevel: "MEDIUM",
      confidenceScore: 65,
    });

    return NextResponse.json({
      mode: "LIVE_FEED",
      feedShape: result.feedShape,
      fetchedAt: result.fetchedAt,
      sourceUri: result.sourceUri,
      ...persisted,
      rejected: result.rejected,
      warnings: [...result.warnings, ...persisted.warnings],
    });
  } catch (error) {
    return apiError(error);
  }
}
