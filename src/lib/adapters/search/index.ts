import { AdapterNotConfiguredError } from "@/lib/adapters/errors";
import { GoogleCseProvider } from "./cse";
import { OpenStreetMapProvider } from "./osm";
import { GooglePlacesProvider } from "./places";
import {
  dedupeCandidates,
  type BuyerCandidate,
  type BuyerSearchProvider,
  type BuyerSearchQuery,
  type BuyerSearchResponse,
} from "./types";

export * from "./types";
export * from "./fixtures";
export { GoogleCseProvider, GooglePlacesProvider, OpenStreetMapProvider };

export function getBuyerProviders(): BuyerSearchProvider[] {
  return [new GooglePlacesProvider(), new GoogleCseProvider(), new OpenStreetMapProvider()];
}

/**
 * Runs every configured provider, merges results in provider order and
 * de-duplicates by domain. Unconfigured providers are reported, never faked.
 */
export async function runBuyerSearch(query: BuyerSearchQuery): Promise<BuyerSearchResponse> {
  const providers = getBuyerProviders();
  const configured = providers.filter((p) => p.isConfigured());
  const maxResults = Math.min(Math.max(query.maxResults ?? 20, 1), 50);
  const normalizedQuery = { ...query, maxResults };

  if (configured.length === 0) {
    return {
      configured: false,
      candidates: [],
      providers: providers.map((p) => ({
        id: p.id,
        label: p.label,
        configured: false,
        error: null,
        count: 0,
      })),
      warnings: [
        "No buyer-discovery provider is configured. Set GOOGLE_PLACES_API_KEY and/or GOOGLE_CSE_API_KEY + GOOGLE_CSE_ID in .env. BidZilla does not fabricate prospects.",
      ],
      query: normalizedQuery,
    };
  }

  const settled = await Promise.allSettled(configured.map((provider) => provider.search(normalizedQuery)));
  const candidates: BuyerCandidate[] = [];
  const warnings: string[] = [];

  const statuses = providers.map((provider) => {
    const index = configured.findIndex((p) => p.id === provider.id);
    if (index === -1) {
      return { id: provider.id, label: provider.label, configured: false, error: null, count: 0 };
    }
    const outcome = settled[index];
    if (outcome.status === "fulfilled") {
      candidates.push(...outcome.value.candidates);
      warnings.push(...outcome.value.warnings);
      return {
        id: provider.id,
        label: provider.label,
        configured: true,
        error: null,
        count: outcome.value.candidates.length,
      };
    }
    const error =
      outcome.reason instanceof AdapterNotConfiguredError
        ? outcome.reason.message
        : outcome.reason instanceof Error
          ? outcome.reason.message
          : "Provider failed";
    warnings.push(`${provider.label}: ${error}`);
    return { id: provider.id, label: provider.label, configured: true, error, count: 0 };
  });

  return {
    configured: true,
    candidates: dedupeCandidates(candidates, maxResults),
    providers: statuses,
    warnings,
    query: normalizedQuery,
  };
}
