import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError } from "@/lib/api-utils";
import { runBuyerSearch } from "@/lib/adapters/search";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  keyword: z.string().trim().min(2, "Enter a product or category keyword").max(200),
  city: z.string().trim().max(120).optional(),
  state: z.string().trim().max(120).optional(),
  maxResults: z.number().int().min(1).max(50).optional(),
});

export async function POST(request: Request) {
  try {
    const body = bodySchema.parse(await request.json());
    const result = await runBuyerSearch(body);
    return NextResponse.json(result);
  } catch (error) {
    return apiError(error);
  }
}
