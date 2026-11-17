import { NextResponse } from "next/server";
import { apiError } from "@/lib/api-utils";
import { getTradeAggregate } from "@/lib/queries";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const hsCode = url.searchParams.get("hsCode");
    if (!hsCode || !/^\d{2,8}$/.test(hsCode)) {
      return NextResponse.json({ error: "hsCode must contain 2–8 digits" }, { status: 400 });
    }
    const aggregate = await getTradeAggregate(hsCode);
    return NextResponse.json({ aggregate });
  } catch (error) {
    return apiError(error);
  }
}
