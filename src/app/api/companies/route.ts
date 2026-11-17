import { NextResponse } from "next/server";
import { apiError } from "@/lib/api-utils";
import { listCompanies } from "@/lib/queries";
import { companyInputSchema, saveDiscoveredCompany } from "@/lib/services/companies";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const q = url.searchParams.get("q") ?? undefined;
    const companies = await listCompanies(q, 200);
    return NextResponse.json({ companies });
  } catch (error) {
    return apiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const input = companyInputSchema.parse(body);
    const result = await saveDiscoveredCompany(input);
    return NextResponse.json(result, { status: result.duplicate ? 200 : 201 });
  } catch (error) {
    return apiError(error);
  }
}
