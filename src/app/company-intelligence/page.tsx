import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  BadgeCheck,
  Building2,
  ExternalLink as ExternalLinkIcon,
  FileText,
  Globe2,
  Mail,
  MapPin,
  Phone,
  Search,
  ShieldAlert,
  ShieldQuestion,
  UserRoundSearch,
} from "lucide-react";
import { getCompanyDetail, listCompanies } from "@/lib/queries";
import { formatDate, formatPctBpPlain, cn } from "@/lib/format";
import { CompanyEnrichment } from "@/components/company-enrichment";
import {
  Badge,
  ConfidenceBadge,
  EmptyState,
  ExternalLink,
  KeyValueGrid,
  Notice,
  PageHeader,
  Panel,
  ScoreBadge,
  SourceTag,
} from "@/components/ui";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Company Intelligence" };

export default async function CompanyIntelligencePage({
  searchParams,
}: {
  searchParams: { q?: string; companyId?: string };
}) {
  const q = searchParams.q?.trim() ?? "";
  const companyId = searchParams.companyId;
  const selected = companyId ? await getCompanyDetail(companyId) : null;
  const matches = await listCompanies(q || undefined, 24);

  return (
    <>
      <PageHeader
        kicker="Module D · company intelligence"
        title="Company Intelligence"
        description="A dossier for every company in the local directory: provenance, detected product overlap, linked opportunities and the exact evidence records behind every claim. Registry status is shown honestly — no MCA/GST lookup is configured, so nothing is asserted as verified."
        actions={
          <Link href="/buyer-discovery" className="btn-secondary">
            <UserRoundSearch size={12} /> Discover more buyers
          </Link>
        }
      />

      <form method="get" action="/company-intelligence" className="mb-4 flex max-w-xl gap-2">
        <div className="relative flex-1">
          <Search size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-terminal-faint" />
          <input
            name="q"
            defaultValue={q}
            className="input pl-8"
            placeholder="Search legal name, GSTIN, city or state…"
            aria-label="Search companies"
          />
        </div>
        <button type="submit" className="btn-primary">
          Search directory
        </button>
      </form>

      {!selected && q && matches.length === 0 ? (
        <Notice tone="amber" title="No directory match">
          No company in the local directory matches “{q}”. Discover and save prospects from Buyer Discovery; BidZilla
          cannot search a company registry it is not connected to.
        </Notice>
      ) : null}

      <div className="grid gap-4 xl:grid-cols-12">
        <div className={cn("space-y-4", selected ? "xl:col-span-8" : "xl:col-span-12")}>
          {selected ? (
            <>
              <div className="panel p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge tone="blue">
                        <Building2 size={9} /> {selected.businessType ?? "company"}
                      </Badge>
                      {selected.isBuyer ? <Badge tone="accent">buyer</Badge> : null}
                      {selected.isSupplier ? <Badge tone="violet">supplier</Badge> : null}
                      {selected.verified ? (
                        <Badge tone="accent">
                          <BadgeCheck size={9} /> analyst-verified
                        </Badge>
                      ) : (
                        <Badge tone="amber">
                          <ShieldQuestion size={9} /> unverified directory record
                        </Badge>
                      )}
                      {selected.source?.includes("TEST_FIXTURE") ? <SourceTag type="TEST_FIXTURE" /> : null}
                    </div>
                    <h2 className="mt-1.5 text-xl font-semibold text-terminal-text">{selected.legalName}</h2>
                    {selected.tradeName ? (
                      <p className="text-[12px] text-terminal-muted">Trading as {selected.tradeName}</p>
                    ) : null}
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-terminal-muted">
                      <span className="flex items-center gap-1">
                        <MapPin size={11} /> {[selected.city, selected.state].filter(Boolean).join(", ") || "Location unknown"}
                      </span>
                      {selected.phone ? (
                        <a href={`tel:${selected.phone}`} className="flex items-center gap-1 hover:text-terminal-accent">
                          <Phone size={11} /> {selected.phone}
                        </a>
                      ) : null}
                      {selected.website ? (
                        <a
                          href={selected.website}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="link flex items-center gap-1 break-all"
                        >
                          <Globe2 size={11} /> {selected.website}
                        </a>
                      ) : null}
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-wrap gap-2">
                    <Link href={`/evaluator?companyId=${selected.id}`} className="btn-primary">
                      Evaluate deal <ArrowRight size={11} />
                    </Link>
                    <Link href="/pipeline" className="btn-secondary">
                      Pipeline
                    </Link>
                  </div>
                </div>

                <div className="mt-3 rounded border border-terminal-line bg-terminal-bg p-3">
                  <div className="mb-2 flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-wider text-terminal-amber">
                    <ShieldAlert size={11} /> operational status: unknown
                  </div>
                  <p className="text-[10.5px] leading-relaxed text-terminal-muted">
                    BidZilla has no MCA21 or GST registry integration configured, so incorporation status, GST filing
                    status and active/shell status cannot be confirmed. Verify independently at{" "}
                    <a href="https://www.mca.gov.in/mcafoportal/viewCompanyMasterData.do" target="_blank" rel="noopener noreferrer" className="link">
                      MCA21
                    </a>{" "}
                    and{" "}
                    <a href="https://www.gst.gov.in/offline-utilities/search-taxpayer" target="_blank" rel="noopener noreferrer" className="link">
                      GST taxpayer search
                    </a>{" "}
                    before contracting.
                  </p>
                </div>

                <div className="mt-4">
                  <KeyValueGrid
                    items={[
                      { label: "CIN", value: selected.cin ?? "not recorded", mono: true },
                      { label: "GSTIN", value: selected.gstin ?? "not recorded", mono: true },
                      { label: "Employee estimate", value: selected.employeeEstimate ?? "not available" },
                      { label: "Turnover band", value: selected.annualTurnoverBand ?? "not available" },
                      { label: "Source", value: selected.source ?? "unspecified" },
                      { label: "Directory updated", value: formatDate(selected.updatedAt) },
                      {
                        label: "Address",
                        value: <span className="whitespace-normal">{selected.address ?? "not recorded"}</span>,
                      },
                      { label: "Email", value: selected.email ?? "not recorded" },
                    ]}
                  />
                </div>
                {selected.sourceUri ? (
                  <div className="mt-2 font-mono text-[9px] text-terminal-faint">
                    source: <ExternalLink href={selected.sourceUri}>{selected.sourceUri}</ExternalLink>
                  </div>
                ) : null}
              </div>

              <Panel
                title="Qualification & evidence"
                subtitle="Notes, analyst verification and manual citations for this company."
              >
                <CompanyEnrichment
                  companyId={selected.id}
                  initialNotes={selected.notes}
                  initialVerified={selected.verified}
                />
              </Panel>

              <div className="grid gap-3 sm:grid-cols-2">
                <Panel title="Detected product overlap" subtitle="Derived from linked opportunities, not a purchase history.">
                  {selected.detectedProducts.length === 0 ? (
                    <p className="text-[11px] text-terminal-faint">
                      No products linked yet. Evaluate a deal with this company to build the overlap map.
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {selected.detectedProducts.map((product) => (
                        <Link
                          key={product.hsCode}
                          href={`/trade-intelligence?hsCode=${product.hsCode}`}
                          className="block rounded border border-terminal-line bg-terminal-bg px-2.5 py-2 transition hover:border-terminal-faint"
                        >
                          <div className="font-mono text-[10px] text-terminal-accent">HS {product.hsCode}</div>
                          <div className="text-[11px] text-terminal-text">{product.title}</div>
                          <div className="font-mono text-[9px] text-terminal-faint">{product.category}</div>
                        </Link>
                      ))}
                    </div>
                  )}
                </Panel>

                <Panel title="Linked opportunities" subtitle="Pipeline records with this counterparty.">
                  {selected.opportunities.length === 0 ? (
                    <p className="text-[11px] text-terminal-faint">No opportunities linked.</p>
                  ) : (
                    <div className="space-y-1.5">
                      {selected.opportunities.map((opp) => (
                        <Link
                          key={opp.id}
                          href={`/pipeline?opp=${opp.id}`}
                          className="block rounded border border-terminal-line bg-terminal-bg px-2.5 py-2 transition hover:border-terminal-faint"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="text-[11px] leading-snug text-terminal-text">{opp.title}</span>
                            <ScoreBadge score={opp.overallScore} />
                          </div>
                          <div className="mt-0.5 flex flex-wrap gap-x-2 font-mono text-[9px] text-terminal-faint">
                            <span>{opp.status}</span>
                            <span>margin {formatPctBpPlain(opp.marginPctBp)}</span>
                            {opp.tenderRef ? <span>{opp.tenderRef}</span> : null}
                          </div>
                        </Link>
                      ))}
                    </div>
                  )}
                </Panel>
              </div>

              <Panel
                title="Evidence & citations"
                subtitle={`${selected.evidence.length} records backing this dossier.`}
                actions={<Badge tone="blue"><FileText size={9} /> traceable</Badge>}
              >
                {selected.evidence.length === 0 ? (
                  <EmptyState
                    title="No evidence attached"
                    description="This record has no citations. Add a source before acting on it."
                  />
                ) : (
                  <div className="divide-y divide-terminal-lineSoft">
                    {selected.evidence.map((evidence) => (
                      <div key={evidence.id} className="py-2.5 first:pt-0 last:pb-0">
                        <div className="mb-1 flex flex-wrap items-center gap-1.5">
                          <SourceTag type={evidence.dataSourceType} />
                          <ConfidenceBadge level={evidence.confidenceLevel} />
                          <span className="ml-auto font-mono text-[9px] text-terminal-faint">
                            {formatDate(evidence.capturedAt)}
                          </span>
                        </div>
                        <p className="text-[11px] leading-relaxed text-terminal-text">{evidence.claimText}</p>
                        <div className="mt-0.5 flex flex-wrap gap-x-3 font-mono text-[9px] text-terminal-faint">
                          <span>{evidence.sourceName ?? "unspecified"}</span>
                          {evidence.sourceUri ? (
                            evidence.sourceUri.startsWith("internal://") ? (
                              <span>{evidence.sourceUri}</span>
                            ) : (
                              <ExternalLink href={evidence.sourceUri}>{evidence.sourceUri}</ExternalLink>
                            )
                          ) : null}
                          <span>confidence {evidence.confidenceScore}/100</span>
                        </div>
                        {evidence.rawSnippet ? (
                          <details className="mt-1">
                            <summary className="cursor-pointer font-mono text-[9px] text-terminal-faint hover:text-terminal-muted">
                              raw capture
                            </summary>
                            <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap break-all rounded border border-terminal-line bg-terminal-bg p-2 font-mono text-[9px] leading-relaxed text-terminal-faint">
                              {evidence.rawSnippet.slice(0, 4_000)}
                            </pre>
                          </details>
                        ) : null}
                      </div>
                    ))}
                  </div>
                )}
              </Panel>
            </>
          ) : (
            <div className="panel">
              <EmptyState
                title={q ? `${matches.length} companies match “${q}”` : "Select a company"}
                description="Search the local directory or open a company from Buyer Discovery. Registry lookups are not configured, so BidZilla only shows what it has captured with a source."
                icon={Building2}
              />
            </div>
          )}
        </div>

        <div className="space-y-4 xl:col-span-4">
          <Panel
            title="Directory matches"
            subtitle={q ? `Query: “${q}”` : "Most recently updated records."}
            actions={<Badge tone="muted">{matches.length}</Badge>}
          >
            {matches.length === 0 ? (
              <p className="text-[11px] text-terminal-faint">No matches.</p>
            ) : (
              <div className="max-h-[420px] space-y-1.5 overflow-y-auto pr-0.5">
                {matches.map((company) => (
                  <Link
                    key={company.id}
                    href={`/company-intelligence?companyId=${company.id}${q ? `&q=${encodeURIComponent(q)}` : ""}`}
                    className={cn(
                      "block rounded border px-2.5 py-2 transition",
                      selected?.id === company.id
                        ? "border-terminal-accent/40 bg-terminal-accent/5"
                        : "border-terminal-line bg-terminal-bg hover:border-terminal-faint",
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-[11px] font-medium leading-snug text-terminal-text">{company.legalName}</span>
                      {company.verified ? (
                        <BadgeCheck size={11} className="shrink-0 text-terminal-accent" />
                      ) : (
                        <ShieldQuestion size={11} className="shrink-0 text-terminal-faint" />
                      )}
                    </div>
                    <div className="mt-0.5 flex flex-wrap gap-x-1.5 font-mono text-[9px] text-terminal-faint">
                      <span>{[company.city, company.state].filter(Boolean).join(", ") || "location unknown"}</span>
                      {company.businessType ? <span>· {company.businessType}</span> : null}
                      {company.source?.includes("TEST_FIXTURE") ? <span className="text-terminal-amber">· fixture</span> : null}
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </Panel>

          <Panel title="Data provenance" subtitle="What this dossier can and cannot prove.">
            <div className="space-y-2 text-[10.5px] leading-relaxed text-terminal-muted">
              <div className="flex items-start gap-2">
                <BadgeCheck size={12} className="mt-0.5 shrink-0 text-terminal-accent" />
                <span>Derived financials and scores are deterministic and fully reproducible.</span>
              </div>
              <div className="flex items-start gap-2">
                <ShieldAlert size={12} className="mt-0.5 shrink-0 text-terminal-amber" />
                <span>
                  Company identity, GSTIN, contacts and buying intent are captured from external sources and remain
                  unverified until checked.
                </span>
              </div>
              <div className="flex items-start gap-2">
                <FileText size={12} className="mt-0.5 shrink-0 text-terminal-blue" />
                <span>Each row above links to the evidence record with source URI and capture timestamp.</span>
              </div>
            </div>
          </Panel>

          <Panel title="External verification" subtitle="Manual checks this build does not automate.">
            <div className="space-y-1.5 text-[10.5px]">
              <a
                href="https://www.mca.gov.in/mcafoportal/viewCompanyMasterData.do"
                target="_blank"
                rel="noopener noreferrer"
                className="link flex items-center gap-1.5"
              >
                MCA21 company master data <ExternalLinkIcon size={9} />
              </a>
              <a
                href="https://www.gst.gov.in/offline-utilities/search-taxpayer"
                target="_blank"
                rel="noopener noreferrer"
                className="link flex items-center gap-1.5"
              >
                GST taxpayer search <ExternalLinkIcon size={9} />
              </a>
              <a
                href="https://ipindia.gov.in/"
                target="_blank"
                rel="noopener noreferrer"
                className="link flex items-center gap-1.5"
              >
                IP India (brand/trademark checks) <ExternalLinkIcon size={9} />
              </a>
            </div>
          </Panel>
        </div>
      </div>
    </>
  );
}
