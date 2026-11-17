import type { Metadata } from "next";
import Link from "next/link";
import { Plus } from "lucide-react";
import { listOpportunities } from "@/lib/queries";
import { PageHeader } from "@/components/ui";
import { PipelineBoard } from "./pipeline-board";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Opportunity Pipeline" };

export default async function PipelinePage({
  searchParams,
}: {
  searchParams: { opp?: string };
}) {
  const opportunities = await listOpportunities();
  const initialSelectedId =
    searchParams.opp && opportunities.some((o) => o.id === searchParams.opp) ? searchParams.opp : null;

  return (
    <>
      <PageHeader
        kicker="Module E · opportunity pipeline"
        title="Pipeline"
        description="Evidence-backed commercial leads moving from discovery to revenue. Stage changes are persisted with an audit citation. Click any card to inspect its financial snapshot, linked tender/trade data and all source evidence."
        actions={
          <Link href="/evaluator" className="btn-primary">
            <Plus size={12} /> New evaluation
          </Link>
        }
      />
      <PipelineBoard initialOpportunities={opportunities} initialSelectedId={initialSelectedId} />
    </>
  );
}
