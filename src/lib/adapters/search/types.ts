export type BuyerConfidence = "HIGH" | "MEDIUM" | "LOW";

export interface BuyerSearchQuery {
  /** Product/category keyword, e.g. "medical consumables distributor". */
  keyword: string;
  city?: string;
  state?: string;
  maxResults?: number;
}

export interface BuyerCandidate {
  externalId: string | null;
  name: string;
  address: string | null;
  city: string | null;
  state: string | null;
  phone: string | null;
  website: string | null;
  domain: string | null;
  businessType: string | null;
  employeeEstimate: string | null;
  turnoverBand: string | null;
  rating: number | null;
  reviewCount: number | null;
  snippet: string | null;
  source: string;
  sourceUri: string | null;
  confidence: BuyerConfidence;
}

export interface BuyerProviderResult {
  providerId: string;
  providerLabel: string;
  candidates: BuyerCandidate[];
  warnings: string[];
  /** API URI or query description, without credentials. */
  sourceUri: string;
}

export interface BuyerSearchProvider {
  readonly id: string;
  readonly label: string;
  readonly requiredEnv: string[];
  isConfigured(): boolean;
  search(query: BuyerSearchQuery): Promise<BuyerProviderResult>;
}

export interface BuyerSearchResponse {
  configured: boolean;
  candidates: BuyerCandidate[];
  providers: Array<{ id: string; label: string; configured: boolean; error: string | null; count: number }>;
  warnings: string[];
  query: BuyerSearchQuery;
}

export function domainOf(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url.startsWith("http") ? url : `https://${url}`).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return null;
  }
}

export function dedupeCandidates(candidates: BuyerCandidate[], limit: number): BuyerCandidate[] {
  const seenDomains = new Set<string>();
  const seenNames = new Set<string>();
  const output: BuyerCandidate[] = [];
  for (const candidate of candidates) {
    const domain = candidate.domain ?? domainOf(candidate.website);
    const nameKey = `${candidate.name.trim().toLowerCase()}|${candidate.city?.toLowerCase() ?? ""}`;
    if (domain && seenDomains.has(domain)) continue;
    if (!domain && seenNames.has(nameKey)) continue;
    if (domain) seenDomains.add(domain);
    seenNames.add(nameKey);
    output.push({ ...candidate, domain });
    if (output.length >= limit) break;
  }
  return output;
}
