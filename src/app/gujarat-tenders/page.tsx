import type { Metadata } from "next";
import Link from "next/link";
import { MapPin, ArrowRight, ExternalLink } from "lucide-react";
import { prisma } from "@/lib/db";
import { serializeTender } from "@/lib/serializers";
import { adapterStatuses } from "@/lib/domain";
import { daysUntil, formatDate, formatDateTime, formatINR } from "@/lib/format";
import {
  Badge,
  DeadlineBadge,
  EmptyState,
  Notice,
  PageHeader,
  Panel,
} from "@/components/ui";
import { GujaratFetchPanel } from "./gujarat-client";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Gujarat & Vadodara Tenders" };

const PAGE_SIZE = 50;
const GUJARAT_SOURCES = ["VMC Vadodara", "Gujarat nProcure"];

function parseIntParam(value: string | undefined, fallback: number, min: number, max: number) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= min && parsed <= max ? parsed : fallback;
}

export default async function GujaratTendersPage({
  searchParams,
}: {
  searchParams: Record<string, string | string[] | undefined>;
}) {
  const first = (value: string | string[] | undefined) =>
    Array.isArray(value) ? value[0] : value;
  const keyword = first(searchParams.keyword)?.trim() ?? "";
  const authority = first(searchParams.authority)?.trim() ?? "";
  const source = first(searchParams.source) ?? "all";
  const vadodara = first(searchParams.vadodara) === "1";
  const page = parseIntParam(first(searchParams.page), 1, 1, 10_000);

  const sourceFilter =
    source === "vmc" ? ["VMC Vadodara"] : source === "nprocure" ? ["Gujarat nProcure"] : GUJARAT_SOURCES;

  const andFilters: Record<string, unknown>[] = [];
  if (keyword) {
    andFilters.push({
      OR: [
        { title: { contains: keyword } },
        { issuingAuthority: { contains: keyword } },
        { tenderRefNumber: { contains: keyword } },
        { description: { contains: keyword } },
      ],
    });
  }
  if (vadodara) {
    andFilters.push({
      OR: [
        { portalSource: "VMC Vadodara" },
        { issuingAuthority: { contains: "Vadodara" } },
        { title: { contains: "Vadodara" } },
      ],
    });
  }
  const where = {
    portalSource: { in: sourceFilter },
    ...(authority ? { issuingAuthority: { contains: authority } } : {}),
    ...(andFilters.length ? { AND: andFilters } : {}),
  };

  const [total, rows, vmcTotal, stateTotal, urgent, latest] = await Promise.all([
    prisma.tender.count({ where }),
    prisma.tender.findMany({
      where,
      orderBy: [{ submissionDeadline: "asc" }, { tenderRefNumber: "asc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    }),
    prisma.tender.count({ where: { portalSource: "VMC Vadodara" } }),
    prisma.tender.count({ where: { portalSource: "Gujarat nProcure" } }),
    prisma.tender.count({
      where: {
        portalSource: { in: GUJARAT_SOURCES },
        submissionDeadline: { gte: new Date(), lte: new Date(Date.now() + 7 * 86_400_000) },
      },
    }),
    prisma.tender.findFirst({
      where: { portalSource: { in: GUJARAT_SOURCES } },
      orderBy: { ingestedAt: "desc" },
      select: { ingestedAt: true },
    }),
  ]);

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const pageLink = (target: number) => {
    const params = new URLSearchParams();
    if (keyword) params.set("keyword", keyword);
    if (authority) params.set("authority", authority);
    if (source !== "all") params.set("source", source);
    if (vadodara) params.set("vadodara", "1");
    if (target > 1) params.set("page", String(target));
    const query = params.toString();
    return `/gujarat-tenders${query ? `?${query}` : ""}`;
  };

  const status = adapterStatuses().find((adapter) => adapter.id === "gujarat");

  return (
    <>
      <PageHeader
        kicker="Regional desk · Gujarat & Vadodara procurement"
        title="Gujarat Tenders"
        description="Live active notices from two official public sources: Vadodara Municipal Corporation's full tender table and Gujarat nProcure's public tender-closing reports. nProcure's public report does not publish titles, EMD or values; those stay blank and must be verified on the portal."
        actions={
          <>
            <Badge tone="blue"><MapPin size={10} /> Gujarat</Badge>
            <Badge tone="muted">{total} matched</Badge>
          </>
        }
      />

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="panel p-3">
          <div className="kicker">VMC Vadodara</div>
          <div className="num mt-1.5 text-[22px] font-semibold text-terminal-text">{vmcTotal}</div>
          <div className="mt-1 font-mono text-[9px] text-terminal-faint">full titles + PDFs</div>
        </div>
        <div className="panel p-3">
          <div className="kicker">Gujarat nProcure</div>
          <div className="num mt-1.5 text-[22px] font-semibold text-terminal-text">{stateTotal}</div>
          <div className="mt-1 font-mono text-[9px] text-terminal-faint">state closing reports</div>
        </div>
        <div className="panel p-3">
          <div className="kicker">Closing ≤ 7 days</div>
          <div className="num mt-1.5 text-[22px] font-semibold text-terminal-amber">{urgent}</div>
          <div className="mt-1 font-mono text-[9px] text-terminal-faint">urgent window</div>
        </div>
        <div className="panel p-3">
          <div className="kicker">Last ingest</div>
          <div className="num mt-1.5 text-[13px] text-terminal-text">{formatDateTime(latest?.ingestedAt)}</div>
          <div className="mt-1 font-mono text-[9px] text-terminal-faint">{status?.note.slice(0, 70)}…</div>
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-12">
        <div className="space-y-3 xl:col-span-8">
          <Panel title="Filter Gujarat tenders" subtitle="Search titles, authorities and references.">
            <form method="get" action="/gujarat-tenders" className="grid gap-2 sm:grid-cols-4">
              <input
                name="keyword"
                defaultValue={keyword}
                className="input sm:col-span-2"
                placeholder="Keyword, e.g. reagent, road, Vadodara…"
              />
              <input
                name="authority"
                defaultValue={authority}
                className="input"
                placeholder="Authority"
              />
              <select name="source" defaultValue={source} className="select">
                <option value="all">All sources</option>
                <option value="vmc">VMC Vadodara</option>
                <option value="nprocure">Gujarat nProcure</option>
              </select>
              <label className="flex items-center gap-2 text-[11px] text-terminal-muted">
                <input type="checkbox" name="vadodara" value="1" defaultChecked={vadodara} />
                Vadodara only
              </label>
              <button type="submit" className="btn-primary sm:col-span-3">Apply filters</button>
            </form>
          </Panel>

          {rows.length === 0 ? (
            <div className="panel">
              <EmptyState
                title="No Gujarat tenders loaded"
                description="Use the live pull panel to fetch official VMC and nProcure notices."
                icon={MapPin}
              />
            </div>
          ) : (
            <div className="panel overflow-hidden">
              <div className="overflow-x-auto">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Source</th>
                      <th>Tender</th>
                      <th>Authority</th>
                      <th>Deadline</th>
                      <th className="text-right">EMD</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => {
                      const tender = serializeTender(row);
                      const days = daysUntil(tender.submissionDeadline);
                      return (
                        <tr key={tender.id}>
                          <td>
                            <Badge tone={tender.portalSource === "VMC Vadodara" ? "violet" : "blue"}>
                              {tender.portalSource === "VMC Vadodara" ? "VMC" : "nProcure"}
                            </Badge>
                          </td>
                          <td className="max-w-[340px]">
                            <div className="font-mono text-[9px] text-terminal-accent">{tender.tenderRefNumber}</div>
                            <div className="mt-0.5 line-clamp-2 text-[11.5px] text-terminal-text">{tender.title}</div>
                            {tender.category ? (
                              <div className="mt-0.5 font-mono text-[9px] text-terminal-faint">{tender.category}</div>
                            ) : null}
                          </td>
                          <td className="max-w-[220px] text-[10.5px] text-terminal-muted">
                            <span className="line-clamp-2">{tender.issuingAuthority}</span>
                          </td>
                          <td>
                            <div className="num text-[10px] text-terminal-text">{formatDate(tender.submissionDeadline)}</div>
                            <DeadlineBadge days={days} />
                          </td>
                          <td className="num text-right text-[10.5px] text-terminal-amber">
                            {tender.emdPaise === null ? "not published" : formatINR(tender.emdPaise, { decimals: false })}
                          </td>
                          <td>
                            <div className="flex items-center gap-2 whitespace-nowrap">
                              {tender.sourceUri ? (
                                <a
                                  href={tender.sourceUri}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="link inline-flex items-center gap-1 font-mono text-[9px]"
                                >
                                  source <ExternalLink size={8} />
                                </a>
                              ) : null}
                              <Link href={`/evaluator?tenderId=${tender.id}`} className="btn-secondary">
                                Evaluate <ArrowRight size={9} />
                              </Link>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div className="flex items-center justify-between gap-2 border-t border-terminal-line px-3 py-2">
                <span className="font-mono text-[9px] text-terminal-faint">
                  page {page} / {pages} · {total} matched
                </span>
                <div className="flex gap-2">
                  {page > 1 ? <Link href={pageLink(page - 1)} className="btn-ghost">← Prev</Link> : null}
                  {page < pages ? <Link href={pageLink(page + 1)} className="btn-ghost">Next →</Link> : null}
                </div>
              </div>
            </div>
          )}

          <Notice tone="amber" title="Coverage & metadata limits">
            nProcure public closing reports expose tender ID, notice number, type, department and closing time —
            not titles, EMD or values. VMC exposes titles and PDFs. This page shows upstream facts only; always
            verify the official notice before bidding. The Gujarat state feed is a closing-date window, not the
            portal&apos;s entire historical archive.
          </Notice>
        </div>

        <div className="space-y-4 xl:col-span-4">
          <GujaratFetchPanel />

          <Panel title="What is loaded" subtitle="Current Gujarat/Vadodara records.">
            <div className="space-y-1 font-mono text-[10px] text-terminal-muted">
              <div className="flex justify-between border-b border-terminal-lineSoft py-1">
                <span>VMC rows</span><span className="text-terminal-text">{vmcTotal}</span>
              </div>
              <div className="flex justify-between border-b border-terminal-line py-1">
                <span>nProcure rows</span><span className="text-terminal-text">{stateTotal}</span>
              </div>
              <div className="flex justify-between py-1">
                <span>Filtered</span><span className="text-terminal-text">{total}</span>
              </div>
            </div>
            <p className="mt-2 text-[9.5px] leading-relaxed text-terminal-faint">
              Use a 1-day fetch for a quick refresh, 7/15 days for working coverage, and 30/60 days for a broad
              sweep. Large sweeps can take several minutes and create thousands of evidence rows.
            </p>
          </Panel>

          <Panel title="Official sources">
            <div className="space-y-2 text-[10.5px]">
              <a href="https://tender.nprocure.com/dashboard/getTenderClosingData" target="_blank" rel="noopener noreferrer" className="link flex items-center gap-1">
                Gujarat nProcure closing calendar <ExternalLink size={9} />
              </a>
              <a href="https://vmc.gov.in/TenderDetails.aspx" target="_blank" rel="noopener noreferrer" className="link flex items-center gap-1">
                Vadodara Municipal Corporation tenders <ExternalLink size={9} />
              </a>
            </div>
            <p className="mt-2 text-[9.5px] leading-relaxed text-terminal-faint">
              nProcure is the Gujarat Government e-procurement portal; VMC is the municipal corporation. Both are
              scraped only through their public pages, with no login or CAPTCHA bypass.
            </p>
          </Panel>
        </div>
      </div>
    </>
  );
}
