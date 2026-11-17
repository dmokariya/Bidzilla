import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError } from "@/lib/api-utils";
import { importProductsCsv } from "@/lib/services/products";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  csv: z.string().min(10, "CSV is empty").max(2_000_000),
});

export async function POST(request: Request) {
  try {
    const { csv } = bodySchema.parse(await request.json());
    const result = await importProductsCsv(csv);
    if (result.created + result.updated === 0) {
      return NextResponse.json(
        { error: "No valid product rows parsed.", issues: result.issues },
        { status: 400 },
      );
    }
    return NextResponse.json(result);
  } catch (error) {
    return apiError(error);
  }
}
