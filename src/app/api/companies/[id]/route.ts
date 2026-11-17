import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { apiError } from "@/lib/api-utils";
import { safeUri } from "@/lib/serializers";

export const dynamic = "force-dynamic";

const patchSchema = z.object({
  notes: z.string().max(10_000).optional(),
  verified: z.boolean().optional(),
  phone: z.string().trim().max(60).optional(),
  email: z.string().trim().max(200).optional(),
  website: z.string().trim().max(2_000).optional(),
  businessType: z.string().trim().max(60).optional(),
  employeeEstimate: z.string().trim().max(60).optional(),
  annualTurnoverBand: z.string().trim().max(60).optional(),
  isBuyer: z.boolean().optional(),
  isSupplier: z.boolean().optional(),
});

export async function PATCH(request: Request, { params }: { params: { id: string } }) {
  try {
    const input = patchSchema.parse(await request.json());
    const existing = await prisma.company.findUnique({ where: { id: params.id } });
    if (!existing) return NextResponse.json({ error: "Company not found" }, { status: 404 });

    const company = await prisma.company.update({
      where: { id: params.id },
      data: {
        notes: input.notes,
        verified: input.verified,
        phone: input.phone,
        email: input.email,
        website: input.website,
        businessType: input.businessType,
        employeeEstimate: input.employeeEstimate,
        annualTurnoverBand: input.annualTurnoverBand,
        isBuyer: input.isBuyer,
        isSupplier: input.isSupplier,
      },
    });

    if (input.verified === true && existing.verified !== true) {
      await prisma.evidenceRecord.create({
        data: {
          companyId: company.id,
          claimText: `Analyst marked ${company.legalName} as verified in the local directory. This is an analyst attestation, not a registry lookup.`,
          dataSourceType: "MANUAL",
          sourceName: "Analyst verification",
          sourceUri: "internal://company/verify",
          confidenceLevel: "HIGH",
          confidenceScore: 90,
        },
      });
    }

    return NextResponse.json({
      company: {
        id: company.id,
        legalName: company.legalName,
        tradeName: company.tradeName,
        city: company.city,
        state: company.state,
        website: safeUri(company.website),
        phone: company.phone,
        email: company.email,
        notes: company.notes,
        verified: company.verified,
        businessType: company.businessType,
        employeeEstimate: company.employeeEstimate,
        annualTurnoverBand: company.annualTurnoverBand,
        isBuyer: company.isBuyer,
        isSupplier: company.isSupplier,
      },
    });
  } catch (error) {
    return apiError(error);
  }
}
