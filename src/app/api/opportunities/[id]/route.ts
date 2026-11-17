import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError } from "@/lib/api-utils";
import { getOpportunity } from "@/lib/queries";
import { updateOpportunityStage } from "@/lib/services/opportunities";
import { isPipelineStage } from "@/lib/domain";

export const dynamic = "force-dynamic";

const patchSchema = z.object({
  status: z.string().refine(isPipelineStage, "Unknown pipeline stage"),
});

export async function GET(_request: Request, { params }: { params: { id: string } }) {
  try {
    const opportunity = await getOpportunity(params.id);
    if (!opportunity) return NextResponse.json({ error: "Opportunity not found" }, { status: 404 });
    return NextResponse.json({ opportunity });
  } catch (error) {
    return apiError(error);
  }
}

export async function PATCH(request: Request, { params }: { params: { id: string } }) {
  try {
    const body = await request.json();
    const { status } = patchSchema.parse(body);
    const opportunity = await updateOpportunityStage(params.id, status);
    return NextResponse.json({ opportunity });
  } catch (error) {
    return apiError(error);
  }
}
