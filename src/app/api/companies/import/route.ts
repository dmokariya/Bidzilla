import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError } from "@/lib/api-utils";
import { parseCompanyCsv } from "@/lib/companies/csv";
import { saveDiscoveredCompany } from "@/lib/services/companies";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  csv: z.string().min(10, "CSV is empty").max(2_000_000),
});

export async function POST(request: Request) {
  try {
    const { csv } = bodySchema.parse(await request.json());
    const parsed = parseCompanyCsv(csv);
    if (parsed.rows.length === 0) {
      return NextResponse.json(
        { error: "No valid company rows parsed.", issues: parsed.errors.slice(0, 50) },
        { status: 400 },
      );
    }

    let created = 0;
    let duplicates = 0;
    for (const row of parsed.rows) {
      const result = await saveDiscoveredCompany({
        legalName: row.legalName,
        tradeName: row.tradeName ?? undefined,
        gstin: row.gstin ?? undefined,
        cin: row.cin ?? undefined,
        city: row.city ?? undefined,
        state: row.state ?? undefined,
        website: row.website ?? undefined,
        phone: row.phone ?? undefined,
        email: row.email ?? undefined,
        address: row.address ?? undefined,
        businessType: row.businessType ?? undefined,
        employeeEstimate: row.employeeEstimate ?? undefined,
        annualTurnoverBand: row.annualTurnoverBand ?? undefined,
        isBuyer: row.isBuyer,
        isSupplier: row.isSupplier,
        source: row.source,
        sourceUri: row.sourceUri ?? undefined,
        searchContext: "Company CSV import",
        dataSourceType: "CSV_INGEST",
        confidenceLevel: "MEDIUM",
        confidenceScore: 55,
      });
      if (result.duplicate) duplicates += 1;
      else created += 1;
    }

    return NextResponse.json({
      created,
      duplicates,
      rejected: parsed.errors.length,
      issues: parsed.errors.slice(0, 50),
      totalRows: parsed.rows.length,
    });
  } catch (error) {
    return apiError(error);
  }
}
