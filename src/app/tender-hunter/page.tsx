import type { Metadata } from "next";
import { listTenders, type TenderFilters } from "@/lib/queries";
import { adapterStatuses, allowTestFixtures } from "@/lib/domain";
import Link from "next/link";
import { PageHeader, Badge } from "@/components/ui";
import { Activity, MapPin } from "lucide-react";
import { TenderHunterClient } from "./tender-client";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Tender Hunter" };

function parseFilters(params: Record<string, string | undefined>): TenderFilters {
  const within = params.within ? Number(params.within) : undefined;
  return {
    keyword: params.keyword?.slice(0, 120) || undefined,
    state: params.state?.slice(0, 80) || undefined,
    withinDays: Number.isFinite(within) && within !== undefined && within > 0 ? within : undefined,
    limit: 120,
    excludeSources: ["VMC Vadodara", "Gujarat nProcure"],
  };
}

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default async function TenderHunterPage({
  searchParams,
}: {
  searchParams: Record<string, string | string[] | undefined>;
}) {
  const filters = parseFilters({
    keyword: first(searchParams.keyword),
    state: first(searchParams.state),
    within: first(searchParams.within),
  });
  const [tenders, cppp, pipeworx] = await Promise.all([
    listTenders(filters),
    Promise.resolve(adapterStatuses().find((s) => s.id === "cppp") ?? null),
    Promise.resolve(adapterStatuses().find((s) => s.id === "pipeworx") ?? null),
  ]);

  const totalValuePaise = tenders.reduce((sum, t) => sum + (t.estimatedValuePaise ?? 0), 0);
  const withDeadline = tenders.filter((t) => t.submissionDeadline).length;

  return (
    <>
      <PageHeader
        kicker="Module B · tender & procurement hunter"
        title="Tender Hunter"
        description="Ingest public procurement notices through an authorised RSS/XML feed, validate every field, track deadlines and EMD, and convert a notice directly into a deterministic deal evaluation. No tender is fabricated when a feed is unavailable."
        actions={
          <>
            <Badge tone={pipeworx?.configured ? "blue" : "amber"}>
              <Activity size={10} /> {pipeworx?.configured ? "Pipeworx live" : "no live tender source"}
            </Badge>
            <Badge tone="muted">{tenders.length} notices</Badge>
            <Link href="/gujarat-tenders" className="btn-secondary">
              <MapPin size={11} /> Gujarat desk
            </Link>
          </>
        }
      />

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="panel p-3">
          <div className="kicker">Matched notices</div>
          <div className="num mt-1.5 text-[22px] font-semibold text-terminal-text">{tenders.length}</div>
          <div className="mt-1 font-mono text-[9px] text-terminal-faint">{withDeadline} with parsed deadlines</div>
        </div>
        <div className="panel p-3">
          <div className="kicker">Estimated value</div>
          <div className="num mt-1.5 text-[22px] font-semibold text-terminal-text">
            {new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(
              totalValuePaise / 100,
            )}
          </div>
          <div className="mt-1 font-mono text-[9px] text-terminal-faint">sum of published estimates</div>
        </div>
        <div className="panel p-3">
          <div className="kicker">Closing ≤ 7 days</div>
          <div className="num mt-1.5 text-[22px] font-semibold text-terminal-amber">
            {
              tenders.filter((t) => {
                if (!t.submissionDeadline) return false;
                const days = (new Date(t.submissionDeadline).getTime() - Date.now()) / 86_400_000;
                return days >= 0 && days <= 7;
              }).length
            }
          </div>
          <div className="mt-1 font-mono text-[9px] text-terminal-faint">urgency window</div>
        </div>
        <div className="panel p-3">
          <div className="kicker">Converted</div>
          <div className="num mt-1.5 text-[22px] font-semibold text-terminal-accent">
            {tenders.filter((t) => t.opportunityId).length}
          </div>
          <div className="mt-1 font-mono text-[9px] text-terminal-faint">linked to pipeline</div>
        </div>
      </div>

      <TenderHunterClient
        tenders={tenders}
        initialFilters={{
          keyword: filters.keyword ?? "",
          state: filters.state ?? "",
          within: filters.withinDays ? String(filters.withinDays) : "",
        }}
        feedConfigured={cppp?.configured ?? false}
        feedUrl={process.env.CPPP_RSS_URL ?? ""}
        feedNote={cppp?.note ?? ""}
        pipeworxConfigured={pipeworx?.configured ?? false}
        pipeworxNote={pipeworx?.note ?? ""}
        fixturesAllowed={allowTestFixtures()}
      />
    </>
  );
}
