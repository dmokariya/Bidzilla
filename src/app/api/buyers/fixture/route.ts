import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError } from "@/lib/api-utils";
import { getBuyerFixtures } from "@/lib/adapters/search";
import { allowTestFixtures } from "@/lib/domain";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  keyword: z.string().trim().min(2).max(200),
  city: z.string().trim().max(120).optional(),
  state: z.string().trim().max(120).optional(),
  maxResults: z.number().int().min(1).max(50).optional(),
});

export async function POST(request: Request) {
  try {
    const body = bodySchema.parse(await request.json());
    if (!allowTestFixtures()) {
      return NextResponse.json(
        { error: "Test fixtures are disabled (ALLOW_TEST_FIXTURES=false)." },
        { status: 403 },
      );
    }
    const result = getBuyerFixtures(body.keyword, body.city, body.state);
    return NextResponse.json({
      configured: true,
      fixture: true,
      candidates: result.candidates,
      providers: [
        {
          id: "test-fixture",
          label: result.providerLabel,
          configured: true,
          error: null,
          count: result.candidates.length,
        },
      ],
      warnings: result.warnings,
      query: body,
    });
  } catch (error) {
    return apiError(error);
  }
}
