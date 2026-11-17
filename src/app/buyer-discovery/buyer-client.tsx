"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowRight,
  Building2,
  Check,
  Database,
  ExternalLink,
  FlaskConical,
  Globe2,
  Loader2,
  MapPin,
  Phone,
  Search,
  ShieldAlert,
  ShieldCheck,
  Target,
  UserRoundSearch,
} from "lucide-react";
import type { AdapterStatus } from "@/lib/domain";
import type { BuyerCandidate, BuyerSearchResponse } from "@/lib/adapters/search/types";
import { cn } from "@/lib/format";
import { CompanyIntake } from "@/components/company-intake";
import {
  Badge,
  ConfidenceBadge,
  EmptyState,
  Notice,
  Panel,
  SourceTag,
} from "@/components/ui";

interface LocalCompany {
  id: string;
  legalName: string;
  tradeName: string | null;
  city: string | null;
  state: string | null;
  businessType: string | null;
  gstin: string | null;
  phone: string | null;
  website: string | null;
  source: string | null;
  verified: boolean;
}

type SaveState = { status: "saving" | "saved" | "error"; companyId?: string; duplicate?: boolean; message?: string };

export function BuyerDiscoveryClient({
  localCompanies,
  statuses,
  fixturesAllowed,
}: {
  localCompanies: LocalCompany[];
  statuses: AdapterStatus[];
  fixturesAllowed: boolean;
}) {
  const router = useRouter();
  const [keyword, setKeyword] = useState("medical consumables distributor");
  const [city, setCity] = useState("Ahmedabad");
  const [state, setState] = useState("Gujarat");
  const [maxResults, setMaxResults] = useState(20);
  const [loading, setLoading] = useState<"search" | "fixture" | null>(null);
  const [response, setResponse] = useState<BuyerSearchResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saves, setSaves] = useState<Record<string, SaveState>>({});
  const [localQuery, setLocalQuery] = useState("");

  const configuredCount = statuses.filter((s) => s.configured).length;

  const visibleLocal = useMemo(() => {
    const q = localQuery.trim().toLowerCase();
    if (!q) return localCompanies;
    return localCompanies.filter((c) =>
      [c.legalName, c.tradeName, c.city, c.state, c.businessType, c.gstin]
        .filter(Boolean)
        .some((value) => (value as string).toLowerCase().includes(q)),
    );
  }, [localCompanies, localQuery]);

  async function runSearch(mode: "search" | "fixture") {
    setLoading(mode);
    setError(null);
    setResponse(null);
    setSaves({});
    try {
      const endpoint = mode === "fixture" ? "/api/buyers/fixture" : "/api/buyers/search";
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ keyword, city, state, maxResults }),
      });
      const payload = (await res.json()) as BuyerSearchResponse & { error?: string };
      if (!res.ok) throw new Error(payload.error ?? `Search failed (HTTP ${res.status})`);
      setResponse(payload);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Search failed");
    } finally {
      setLoading(null);
    }
  }

  async function saveCandidate(candidate: BuyerCandidate, index: number) {
    const key = candidate.domain ?? `${candidate.name}-${index}`;
    setSaves((current) => ({ ...current, [key]: { status: "saving" } }));
    try {
      const res = await fetch("/api/companies", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          legalName: candidate.name,
          city: candidate.city ?? undefined,
          state: candidate.state ?? undefined,
          website: candidate.website ?? undefined,
          phone: candidate.phone ?? undefined,
          address: candidate.address ?? undefined,
          businessType: candidate.businessType ?? undefined,
          employeeEstimate: candidate.employeeEstimate ?? undefined,
          annualTurnoverBand: candidate.turnoverBand ?? undefined,
          isBuyer: true,
          source: candidate.source,
          sourceUri: candidate.sourceUri ?? undefined,
          searchContext: `${keyword}${city ? `, ${city}` : ""}${state ? `, ${state}` : ""}`,
          dataSourceType: candidate.source.includes("TEST_FIXTURE") ? "TEST_FIXTURE" : "API_FEED",
          confidenceLevel: candidate.confidence,
          confidenceScore: candidate.confidence === "MEDIUM" ? 60 : candidate.confidence === "HIGH" ? 85 : 30,
        }),
      });
      const payload = (await res.json()) as {
        error?: string;
        duplicate?: boolean;
        company?: { id: string };
      };
      if (!res.ok || !payload.company) throw new Error(payload.error ?? `Save failed (HTTP ${res.status})`);
      setSaves((current) => ({
        ...current,
        [key]: {
          status: "saved",
          companyId: payload.company!.id,
          duplicate: payload.duplicate,
        },
      }));
      router.refresh();
    } catch (err) {
      setSaves((current) => ({
        ...current,
        [key]: { status: "error", message: err instanceof Error ? err.message : "Save failed" },
      }));
    }
  }

  return (
    <div className="grid gap-4 xl:grid-cols-12">
      <div className="space-y-4 xl:col-span-8">
        <Panel
          title="Discover buyers"
          subtitle="Search public business listings by product category and geography."
          actions={<Badge tone={configuredCount ? "accent" : "amber"}>{configuredCount ? "live sources" : "no live source"}</Badge>}
        >
          <form
            className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
            onSubmit={(event) => {
              event.preventDefault();
              runSearch("search");
            }}
          >
            <div className="lg:col-span-2">
              <label className="field-label" htmlFor="buyer-keyword">
                Product / category keyword
              </label>
              <input
                id="buyer-keyword"
                className="input"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="e.g. diagnostic reagents distributor"
              />
            </div>
            <div>
              <label className="field-label" htmlFor="buyer-city">
                City
              </label>
              <input id="buyer-city" className="input" value={city} onChange={(e) => setCity(e.target.value)} placeholder="Ahmedabad" />
            </div>
            <div>
              <label className="field-label" htmlFor="buyer-state">
                State
              </label>
              <input id="buyer-state" className="input" value={state} onChange={(e) => setState(e.target.value)} placeholder="Gujarat" />
            </div>
            <div>
              <label className="field-label" htmlFor="buyer-max">
                Max results
              </label>
              <select
                id="buyer-max"
                className="select"
                value={maxResults}
                onChange={(e) => setMaxResults(Number(e.target.value))}
              >
                {[10, 20, 30, 50].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-3">
              <button type="submit" className="btn-primary flex-1" disabled={loading !== null || keyword.trim().length < 2}>
                {loading === "search" ? <Loader2 size={12} className="animate-spin" /> : <Search size={12} />}
                {loading === "search" ? "Searching live sources…" : "Find buyers"}
              </button>
              {fixturesAllowed ? (
                <button
                  type="button"
                  className="btn border-terminal-amber/30 bg-terminal-amber/5 text-terminal-amber hover:bg-terminal-amber/10"
                  onClick={() => runSearch("fixture")}
                  disabled={loading !== null}
                  title="Load synthetic records explicitly labelled [TEST_FIXTURE]"
                >
                  {loading === "fixture" ? <Loader2 size={12} className="animate-spin" /> : <FlaskConical size={12} />}
                  Fixture
                </button>
              ) : null}
            </div>
          </form>

          {configuredCount === 0 ? (
            <div className="mt-3">
              <Notice tone="amber" title="No live discovery provider configured">
                Add <code className="text-terminal-text">GOOGLE_PLACES_API_KEY</code> (Places API New) and/or{" "}
                <code className="text-terminal-text">GOOGLE_CSE_API_KEY</code> +{" "}
                <code className="text-terminal-text">GOOGLE_CSE_ID</code> to <code className="text-terminal-text">.env</code>,
                then restart the dev server. Places Text Search costs roughly USD 32 per 1,000 requests (verify current
                pricing). The fixture button exists only to test the UI and is labelled as synthetic.
              </Notice>
            </div>
          ) : (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {statuses.map((status) => (
                <Badge key={status.id} tone={status.configured ? "accent" : "muted"}>
                  {status.configured ? <Check size={9} /> : <ShieldAlert size={9} />}
                  {status.name}
                </Badge>
              ))}
            </div>
          )}
        </Panel>

        {error ? (
          <Notice tone="danger" title="Discovery failed">
            {error}
          </Notice>
        ) : null}

        {response ? (
          <>
            {response.warnings.length > 0 ? (
              <Notice tone={response.candidates.length ? "blue" : "amber"} title="Provider notes">
                <ul className="space-y-0.5">
                  {response.warnings.map((warning, index) => (
                    <li key={index}>• {warning}</li>
                  ))}
                </ul>
              </Notice>
            ) : null}

            {response.candidates.length === 0 ? (
              <div className="panel">
                <EmptyState
                  title="No candidates returned"
                  description={
                    response.configured
                      ? "The configured providers returned no matching businesses. Try a broader category keyword or a different city. BidZilla will not pad results with invented companies."
                      : "No provider is configured, so no search was executed."
                  }
                  icon={UserRoundSearch}
                />
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="kicker">
                    {response.candidates.length} discovery leads · max {response.query.maxResults}
                  </span>
                  <span className="font-mono text-[9px] text-terminal-faint">
                    review → qualify → save → evaluate
                  </span>
                </div>
                {response.candidates.some((candidate) => candidate.source === "OPENSTREETMAP") ? (
                  <div className="rounded border border-terminal-line bg-terminal-panel px-2.5 py-1.5 font-mono text-[9px] text-terminal-faint">
                    Partial buyer data © OpenStreetMap contributors, available under the Open Database Licence (ODbL).
                  </div>
                ) : null}
                {response.candidates.map((candidate, index) => {
                  const key = candidate.domain ?? `${candidate.name}-${index}`;
                  const save = saves[key];
                  return (
                    <article key={key} className="panel p-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <SourceTag type={candidate.source} />
                            <ConfidenceBadge level={candidate.confidence} />
                            {candidate.businessType ? <Badge tone="violet">{candidate.businessType}</Badge> : null}
                            {candidate.source.includes("TEST_FIXTURE") ? (
                              <span className="font-mono text-[9px] text-terminal-amber">synthetic</span>
                            ) : null}
                          </div>
                          <h3 className="mt-1 text-[13.5px] font-medium leading-snug text-terminal-text">{candidate.name}</h3>
                          {candidate.snippet ? (
                            <p className="mt-0.5 line-clamp-2 text-[10.5px] leading-relaxed text-terminal-faint">
                              {candidate.snippet}
                            </p>
                          ) : null}
                        </div>
                        <span className="shrink-0 rounded border border-terminal-line bg-terminal-bg px-2 py-1 font-mono text-[9px] text-terminal-faint">
                          {candidate.confidence === "MEDIUM" ? "listing" : "web lead"}
                        </span>
                      </div>

                      <div className="mt-2 grid gap-1.5 text-[10.5px] text-terminal-muted sm:grid-cols-2">
                        <div className="flex items-start gap-1.5">
                          <MapPin size={11} className="mt-0.5 shrink-0 text-terminal-faint" />
                          <span>
                            {[candidate.address, candidate.city, candidate.state].filter(Boolean).join(", ") ||
                              "Address not published"}
                          </span>
                        </div>
                        <div className="flex items-start gap-1.5">
                          <Phone size={11} className="mt-0.5 shrink-0 text-terminal-faint" />
                          <span>
                            {candidate.phone ? (
                              <a href={`tel:${candidate.phone}`} className="link">
                                {candidate.phone}
                              </a>
                            ) : (
                              <span className="text-terminal-faint">Phone not published by source</span>
                            )}
                          </span>
                        </div>
                        <div className="flex items-start gap-1.5">
                          <Globe2 size={11} className="mt-0.5 shrink-0 text-terminal-faint" />
                          {candidate.website ? (
                            <a
                              href={candidate.website}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="link inline-flex items-center gap-1 break-all"
                            >
                              {candidate.domain ?? candidate.website} <ExternalLink size={9} />
                            </a>
                          ) : (
                            <span className="text-terminal-faint">Website not published</span>
                          )}
                        </div>
                        <div className="flex items-start gap-1.5">
                          <Building2 size={11} className="mt-0.5 shrink-0 text-terminal-faint" />
                          <span>
                            Size: {candidate.employeeEstimate ?? "not provided by source"}
                            {candidate.turnoverBand ? ` · ${candidate.turnoverBand}` : ""}
                            {candidate.reviewCount !== null ? ` · ${candidate.reviewCount} reviews` : ""}
                          </span>
                        </div>
                      </div>

                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-terminal-lineSoft pt-2">
                        <div className="flex items-center gap-2 font-mono text-[9px] text-terminal-faint">
                          {candidate.sourceUri ? (
                            <a
                              href={candidate.sourceUri}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="link inline-flex items-center gap-0.5"
                            >
                              source listing <ExternalLink size={8} />
                            </a>
                          ) : (
                            <span>no external source</span>
                          )}
                          <span>· unverified contact</span>
                        </div>
                        {save?.status === "saved" ? (
                          <div className="flex items-center gap-1.5">
                            <Badge tone="accent">
                              <Check size={9} /> {save.duplicate ? "already saved" : "saved"}
                            </Badge>
                            <Link href={`/company-intelligence?companyId=${save.companyId}`} className="btn-secondary">
                              Dossier
                            </Link>
                            <Link
                              href={`/evaluator?companyId=${save.companyId}`}
                              className="btn-primary"
                            >
                              Evaluate <ArrowRight size={10} />
                            </Link>
                          </div>
                        ) : save?.status === "error" ? (
                          <div className="flex items-center gap-2">
                            <span className="text-[10px] text-terminal-danger">{save.message}</span>
                            <button type="button" className="btn-secondary" onClick={() => saveCandidate(candidate, index)}>
                              Retry
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            className="btn-secondary"
                            disabled={save?.status === "saving"}
                            onClick={() => saveCandidate(candidate, index)}
                          >
                            {save?.status === "saving" ? <Loader2 size={11} className="animate-spin" /> : <Target size={11} />}
                            Save prospect
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </>
        ) : (
          <div className="panel">
            <EmptyState
              title="Run a discovery search"
              description="Enter a product category and geography. Results will include the source, a confidence rating and only the contact channels the provider actually publishes."
              icon={Search}
            />
          </div>
        )}
      </div>

      <div className="space-y-4 xl:col-span-4">
        <Panel title="Discovery providers" subtitle="Independent, replaceable adapters.">
          <div className="space-y-2.5">
            {statuses.map((status) => (
              <div key={status.id} className="rounded border border-terminal-line bg-terminal-bg p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] text-terminal-text">{status.name}</span>
                  <Badge tone={status.configured ? "accent" : "amber"}>
                    {status.configured ? <ShieldCheck size={9} /> : <ShieldAlert size={9} />}
                    {status.configured ? "configured" : "missing key"}
                  </Badge>
                </div>
                <p className="mt-1 text-[10px] leading-snug text-terminal-faint">{status.note}</p>
                <div className="mt-1 font-mono text-[9px] text-terminal-faint/80">
                  {status.requiredEnv.length ? status.requiredEnv.join(" · ") : "keyless public API"}
                </div>
              </div>
            ))}
          </div>
          <div className="mt-2 flex items-start gap-2 text-[9.5px] leading-relaxed text-terminal-faint">
            <ShieldAlert size={11} className="mt-0.5 shrink-0 text-terminal-amber" />
            <span>
              Places ToS restrict long-term caching of listing content. Store a lead only when you have a legitimate
              business purpose, and re-verify contact details before outreach. OpenStreetMap data is crowd-sourced
              (© OpenStreetMap contributors, ODbL): coverage is uneven and listings are LOW confidence.
            </span>
          </div>
        </Panel>

        <Panel
          title="Local buyer directory"
          subtitle="Saved prospects and ingested companies."
          actions={<Badge tone="muted"><Database size={9} /> {localCompanies.length}</Badge>}
        >
          <input
            className="input mb-2"
            value={localQuery}
            onChange={(e) => setLocalQuery(e.target.value)}
            placeholder="Filter saved buyers…"
            aria-label="Filter local buyers"
          />
          {visibleLocal.length === 0 ? (
            <p className="py-3 text-center text-[11px] text-terminal-faint">No saved buyers match.</p>
          ) : (
            <div className="max-h-[430px] space-y-1.5 overflow-y-auto pr-0.5">
              {visibleLocal.map((company) => (
                <Link
                  key={company.id}
                  href={`/company-intelligence?companyId=${company.id}`}
                  className="block rounded border border-terminal-line bg-terminal-bg px-2.5 py-2 transition hover:border-terminal-faint hover:bg-terminal-raised"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-[11px] font-medium leading-snug text-terminal-text">{company.legalName}</span>
                    <ChevronMini />
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5 font-mono text-[9px] text-terminal-faint">
                    <span>{[company.city, company.state].filter(Boolean).join(", ") || "location unknown"}</span>
                    {company.businessType ? <span>· {company.businessType}</span> : null}
                    {company.verified ? <span className="text-terminal-accent">· verified</span> : <span>· unverified</span>}
                  </div>
                  {company.source?.includes("TEST_FIXTURE") ? (
                    <div className="mt-1"><SourceTag type="TEST_FIXTURE" /></div>
                  ) : null}
                </Link>
              ))}
            </div>
          )}
        </Panel>

        <CompanyIntake />

        <Panel title="Qualification checklist" subtitle="Do not treat discovery as intent.">
          <ol className="space-y-1.5 text-[10.5px] leading-relaxed text-terminal-muted">
            <li>1. Confirm the company exists and matches the GSTIN/CIN.</li>
            <li>2. Verify the website and phone from a second source.</li>
            <li>3. Look for catalog/purchase evidence for the product category.</li>
            <li>4. Capture the page URL and date as an evidence record.</li>
            <li>5. Only then move the opportunity to Validating.</li>
          </ol>
          <p className="mt-2 text-[9.5px] leading-relaxed text-terminal-faint">
            BidZilla never invents buyers, phone numbers or purchase intent. If fewer than 50 genuine prospects exist,
            the system returns fewer.
          </p>
        </Panel>
      </div>
    </div>
  );
}

function ChevronMini() {
  return <ArrowRight size={10} className="shrink-0 text-terminal-faint" />;
}
