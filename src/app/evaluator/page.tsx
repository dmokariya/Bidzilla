import type { Metadata } from "next";
import { prisma } from "@/lib/db";
import { getTender, listCompanies, listProducts, listTenders } from "@/lib/queries";
import { EvaluatorClient, type EvaluatorPrefill } from "./evaluator-client";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Deal Evaluator" };

export default async function EvaluatorPage({
  searchParams,
}: {
  searchParams: { tenderId?: string; productId?: string; companyId?: string; hsCode?: string };
}) {
  const [companies, products, tenders] = await Promise.all([
    listCompanies(undefined, 500),
    listProducts(),
    listTenders({ limit: 100 }),
  ]);

  const tender = searchParams.tenderId ? await getTender(searchParams.tenderId) : null;
  const product = searchParams.hsCode
    ? await prisma.product.findFirst({ where: { hsCode: searchParams.hsCode } })
    : searchParams.productId
      ? await prisma.product.findUnique({ where: { id: searchParams.productId } })
      : null;

  const prefill: EvaluatorPrefill = {
    tenderId: tender?.id ?? null,
    tenderTitle: tender?.title ?? null,
    tenderAuthority: tender?.issuingAuthority ?? null,
    tenderValuePaise: tender?.estimatedValuePaise ?? null,
    tenderDeadline: tender?.submissionDeadline ?? null,
    productId: product?.id ?? null,
    hsCode: product?.hsCode ?? searchParams.hsCode ?? null,
    companyId: searchParams.companyId ?? null,
  };

  return (
    <EvaluatorClient
      companies={companies.map((c) => ({
        id: c.id,
        legalName: c.legalName,
        tradeName: c.tradeName,
        city: c.city,
        state: c.state,
        businessType: c.businessType,
      }))}
      products={products.map((p) => ({
        id: p.id,
        hsCode: p.hsCode,
        title: p.title,
        category: p.category,
        typicalMarginBp: p.typicalMarginBp,
        isImportDependent: p.isImportDependent,
      }))}
      tenders={tenders.map((t) => ({
        id: t.id,
        tenderRefNumber: t.tenderRefNumber,
        title: t.title,
        issuingAuthority: t.issuingAuthority,
        estimatedValuePaise: t.estimatedValuePaise,
        submissionDeadline: t.submissionDeadline,
      }))}
      prefill={prefill}
    />
  );
}
