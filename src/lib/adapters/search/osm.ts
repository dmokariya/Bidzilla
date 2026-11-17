/**
 * OpenStreetMap buyer discovery via Nominatim + Overpass.
 *
 * This is a genuinely keyless, live source, but it is crowd-sourced: coverage
 * is uneven, B2B distributors are under-represented, and a listing is not
 * evidence of buying intent. Results are therefore LOW confidence and the UI
 * must show ODbL attribution.
 *
 * Usage policy: Nominatim is called at most once per search (cached by place)
 * with a descriptive User-Agent; Overpass is called once per explicit search.
 * Do not poll this provider continuously.
 */

import { AdapterError } from "@/lib/adapters/errors";
import {
  domainOf,
  type BuyerCandidate,
  type BuyerProviderResult,
  type BuyerSearchProvider,
  type BuyerSearchQuery,
} from "./types";

const NOMINATIM_URL = process.env.NOMINATIM_URL ?? "https://nominatim.openstreetmap.org/search";
const OVERPASS_URL = process.env.OVERPASS_URL ?? "https://overpass-api.de/api/interpreter";
const OVERPASS_FALLBACKS = [
  "https://overpass.kumi.systems/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
];
const OVERPASS_URLS = Array.from(
  new Set([OVERPASS_URL, ...OVERPASS_FALLBACKS].filter(Boolean)),
);
const USER_AGENT =
  process.env.OSM_USER_AGENT ?? "BidZilla/1.0 (local commercial intelligence workstation)";

interface GeoBox {
  south: number;
  north: number;
  west: number;
  east: number;
  displayName: string;
  fetchedAt: number;
}

const geocodeCache = new Map<string, GeoBox>();
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const STOPWORDS = new Set([
  "buyer", "buyers", "supplier", "suppliers", "distributor", "distributors",
  "wholesaler", "wholesalers", "dealer", "dealers", "company", "companies",
  "and", "for", "the", "with", "india", "indian",
]);

function keywordRegex(keyword: string): string {
  const tokens = Array.from(
    new Set((keyword.toLowerCase().match(/[a-z]{3,}/g) ?? []).filter((t) => !STOPWORDS.has(t))),
  ).slice(0, 4);
  const escaped = (tokens.length ? tokens : [keyword.replace(/[^\w\s]/g, "").trim()])
    .filter(Boolean)
    .map((token) => token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  return escaped.join("|");
}

async function geocode(city: string | undefined, state: string | undefined): Promise<GeoBox> {
  if (!city && !state) {
    throw new AdapterError(
      "openstreetmap",
      "OpenStreetMap search needs a city or state to bound the query. Add a geography and retry.",
    );
  }
  const query = [city, state, "India"].filter(Boolean).join(", ");
  const cached = geocodeCache.get(query);
  if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) return cached;

  const url = new URL(NOMINATIM_URL);
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("limit", "1");
  url.searchParams.set("countrycodes", "in");
  url.searchParams.set("q", query);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30_000);
  try {
    const response = await fetch(url, {
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
      signal: controller.signal,
      cache: "no-store",
    });
    if (!response.ok) {
      throw new AdapterError(
        "openstreetmap",
        `Nominatim geocoding responded HTTP ${response.status}${
          response.status === 429 ? " (rate limit — retry later)" : ""
        }.`,
      );
    }
    const payload = (await response.json()) as Array<{
      boundingbox?: [string, string, string, string];
      display_name?: string;
    }>;
    const first = payload[0];
    if (!first?.boundingbox || first.boundingbox.length !== 4) {
      throw new AdapterError(
        "openstreetmap",
        `Could not geocode "${query}". Refine the city/state and retry.`,
      );
    }
    const [south, north, west, east] = first.boundingbox.map(Number);
    if (![south, north, west, east].every((n) => Number.isFinite(n))) {
      throw new AdapterError("openstreetmap", "Nominatim returned an invalid bounding box.");
    }
    const box: GeoBox = {
      south,
      west,
      north,
      east,
      displayName: first.display_name ?? query,
      fetchedAt: Date.now(),
    };
    geocodeCache.set(query, box);
    return box;
  } catch (error) {
    if (error instanceof AdapterError) throw error;
    if (error instanceof Error && error.name === "AbortError") {
      throw new AdapterError("openstreetmap", "Nominatim geocoding timed out after 30s.");
    }
    throw new AdapterError(
      "openstreetmap",
      `Nominatim geocoding failed: ${error instanceof Error ? error.message : "unknown error"}`,
    );
  } finally {
    clearTimeout(timeout);
  }
}

interface OverpassElement {
  type: "node" | "way" | "relation";
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat?: number; lon?: number };
  tags?: Record<string, string>;
}

export class OpenStreetMapProvider implements BuyerSearchProvider {
  readonly id = "openstreetmap";
  readonly label = "OpenStreetMap (Overpass)";
  readonly requiredEnv: string[] = [];

  isConfigured(): boolean {
    return true; // keyless public API, subject to fair-use limits
  }

  async search(query: BuyerSearchQuery): Promise<BuyerProviderResult> {
    const box = await geocode(query.city, query.state);
    const expression = keywordRegex(query.keyword);
    const overpassQuery = `[out:json][timeout:30];
nwr["name"~"${expression}",i](${box.south},${box.west},${box.north},${box.east});
out center tags 80;`;

    let elements: OverpassElement[] = [];
    const endpointErrors: string[] = [];
    let usedFallback = false;

    for (const endpoint of OVERPASS_URLS) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 35_000);
      try {
        const response = await fetch(endpoint, {
          method: "POST",
          headers: {
            "Content-Type": "application/x-www-form-urlencoded",
            "User-Agent": USER_AGENT,
            Accept: "application/json",
          },
          body: new URLSearchParams({ data: overpassQuery }).toString(),
          signal: controller.signal,
          cache: "no-store",
        });
        if (!response.ok) {
          endpointErrors.push(`${new URL(endpoint).host} HTTP ${response.status}`);
          clearTimeout(timeout);
          if (endpoint !== OVERPASS_URLS[OVERPASS_URLS.length - 1]) await sleep(1_200);
          usedFallback = endpoint !== OVERPASS_URL;
          continue;
        }
        const payload = (await response.json()) as { elements?: OverpassElement[] };
        elements = Array.isArray(payload.elements) ? payload.elements : [];
        usedFallback = endpoint !== OVERPASS_URL;
        break;
      } catch (error) {
        endpointErrors.push(
          `${new URL(endpoint).host} ${error instanceof Error && error.name === "AbortError" ? "timeout" : "failed"}`,
        );
        usedFallback = endpoint !== OVERPASS_URL;
        if (error instanceof Error && error.name !== "AbortError") {
          // Try the next mirror; do not surface stack traces to the UI.
        }
        if (endpoint !== OVERPASS_URLS[OVERPASS_URLS.length - 1]) await sleep(1_200);
      } finally {
        clearTimeout(timeout);
      }
    }

    if (elements.length === 0 && endpointErrors.length === OVERPASS_URLS.length) {
      throw new AdapterError(
        "openstreetmap",
        `All public Overpass endpoints failed (${endpointErrors.join("; ")}). Retry in a minute.`,
      );
    }
    const overpassWarning = usedFallback
      ? "Primary Overpass instance was unavailable; a public fallback mirror answered this query."
      : null;

    const maxResults = Math.min(Math.max(query.maxResults ?? 20, 1), 50);
    const candidates: BuyerCandidate[] = [];

    for (const element of elements) {
      const tags = element.tags ?? {};
      const name = tags.name?.trim();
      if (!name) continue;
      // Drop obvious non-business features even if their name matched.
      if (tags.highway || tags.place || tags.railway || tags.public_transport || tags.boundary) {
        continue;
      }
      const businessType =
        tags.healthcare ??
        tags.office ??
        tags.shop ??
        tags.amenity ??
        tags.craft ??
        tags.industrial ??
        "business";

      const address =
        [
          tags["addr:housenumber"],
          tags["addr:street"],
          tags["addr:suburb"],
          tags["addr:city"] ?? query.city,
          tags["addr:postcode"],
        ]
          .filter(Boolean)
          .join(", ") || null;
      const website = tags.website ?? tags["contact:website"] ?? tags.url ?? null;
      const phone = tags.phone ?? tags["contact:phone"] ?? tags.mobile ?? null;
      const city = tags["addr:city"] ?? query.city ?? null;
      const state = tags["addr:state"] ?? query.state ?? null;

      candidates.push({
        externalId: `${element.type}/${element.id}`,
        name: name.slice(0, 300),
        address,
        city,
        state,
        phone,
        website,
        domain: domainOf(website),
        businessType,
        employeeEstimate: null,
        turnoverBand: null,
        rating: null,
        reviewCount: null,
        snippet: `OpenStreetMap ${businessType} POI within ${box.displayName}. Crowd-sourced; verify independently.`,
        source: "OPENSTREETMAP",
        sourceUri: `https://www.openstreetmap.org/${element.type}/${element.id}`,
        confidence: "LOW",
      });
      if (candidates.length >= maxResults) break;
    }

    const warnings = [
      ...(overpassWarning ? [overpassWarning] : []),
      "OpenStreetMap is crowd-sourced and incomplete; medical distributors are under-represented. These are geographic business listings, not confirmed buyers.",
      "Data © OpenStreetMap contributors, ODbL 1.0. Nominatim/Overpass fair-use limits apply — search on demand, do not poll.",
    ];
    if (candidates.length === 0) {
      warnings.push(
        `No OpenStreetMap POIs matched "${query.keyword}" in ${box.displayName}. Try a broader keyword or a larger city.`,
      );
    }

    return {
      providerId: this.id,
      providerLabel: this.label,
      candidates,
      warnings,
      sourceUri: "https://overpass-api.de/",
    };
  }
}
