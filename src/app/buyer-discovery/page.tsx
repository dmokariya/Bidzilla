import type { Metadata } from "next";
import { prisma } from "@/lib/db";
import { adapterStatuses, allowTestFixtures } from "@/lib/domain";
import { PageHeader, Badge } from "@/components/ui";
import { Crosshair, Database } from "lucide-react";
import { BuyerDiscoveryClient } from "./buyer-client";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Buyer Discovery" };

export default async function BuyerDiscoveryPage() {
  const local = await prisma.company.findMany({
    where: { isBuyer: true },
    orderBy: { updatedAt: "desc" },
    take: 30,
  });
  const statuses = adapterStatuses().filter(
    (s) => s.id === "places" || s.id === "cse" || s.id === "openstreetmap",
  );

  return (
    <>
      <PageHeader
        kicker="Module A · buyer discovery & prospecting"
        title="Buyer Discovery"
        description="Find real businesses that distribute, procure or manufacture a product category, with the contact channels their public listing exposes. Discovery is not proof of buying intent: qualify every prospect before making contact. No provider configured means zero results — never synthetic prospects."
        actions={
          <>
            <Badge tone={statuses.some((s) => s.configured) ? "accent" : "amber"}>
              <Crosshair size={10} /> {statuses.filter((s) => s.configured).length}/{statuses.length} sources ready
            </Badge>
            <Badge tone="muted">
              <Database size={10} /> {local.length} local buyers
            </Badge>
          </>
        }
      />

      <BuyerDiscoveryClient
        localCompanies={local.map((c) => ({
          id: c.id,
          legalName: c.legalName,
          tradeName: c.tradeName,
          city: c.city,
          state: c.state,
          businessType: c.businessType,
          gstin: c.gstin,
          phone: c.phone,
          website: c.website,
          source: c.source,
          verified: c.verified,
        }))}
        statuses={statuses}
        fixturesAllowed={allowTestFixtures()}
      />
    </>
  );
}
