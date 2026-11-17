import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { apiError } from "@/lib/api-utils";
import { listOpportunities } from "@/lib/queries";
import {
  createOpportunity,
  createOpportunitySchema,
} from "@/lib/services/opportunities";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const opportunities = await listOpportunities();
    return NextResponse.json({ opportunities });
  } catch (error) {
    return apiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const input = createOpportunitySchema.parse(body);
    const opportunity = await createOpportunity(input);
    return NextResponse.json({ opportunity }, { status: 201 });
  } catch (error) {
    return apiError(error);
  }
}

export async function DELETE(request: Request) {
  try {
    const url = new URL(request.url);
    const id = url.searchParams.get("id");
    if (!id) return NextResponse.json({ error: "id query parameter is required" }, { status: 400 });
    const existing = await prisma.opportunity.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ error: "Opportunity not found" }, { status: 404 });
    await prisma.opportunity.delete({ where: { id } });
    return NextResponse.json({ deleted: true, id });
  } catch (error) {
    return apiError(error);
  }
}
