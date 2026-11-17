/**
 * Google Places API (New) — Text Search adapter.
 *
 * Docs: https://developers.google.com/maps/documentation/places/web-service/text-search
 * Billing: per request (Text Search Pro SKU; roughly USD 32/1,000 requests at
 * the time of writing — verify current pricing). Google caps Text Search at 60
 * results per query (3 pages × 20).
 *
 * Places identifies businesses and public contact channels. It does NOT prove
 * that a business buys the product, and it does not expose headcount or
 * turnover. Those fields are left null rather than estimated.
 */

import { AdapterError, AdapterNotConfiguredError } from "@/lib/adapters/errors";
import {
  domainOf,
  type BuyerCandidate,
  type BuyerProviderResult,
  type BuyerSearchProvider,
  type BuyerSearchQuery,
} from "./types";

const FIELD_MASK = [
  "places.id",
  "places.displayName",
  "places.formattedAddress",
  "places.addressComponents",
  "places.internationalPhoneNumber",
  "places.websiteUri",
  "places.primaryTypeDisplayName",
  "places.businessStatus",
  "places.googleMapsUri",
  "places.rating",
  "places.userRatingCount",
  "nextPageToken",
].join(",");

interface AddressComponent {
  longText?: string;
  shortText?: string;
  types?: string[];
}

interface Place {
  id?: string;
  displayName?: { text?: string };
  formattedAddress?: string;
  addressComponents?: AddressComponent[];
  internationalPhoneNumber?: string;
  websiteUri?: string;
  primaryTypeDisplayName?: { text?: string };
  businessStatus?: string;
  googleMapsUri?: string;
  rating?: number;
  userRatingCount?: number;
}

function component(components: AddressComponent[] | undefined, type: string): string | null {
  const found = components?.find((c) => c.types?.includes(type));
  return found?.longText ?? found?.shortText ?? null;
}

export class GooglePlacesProvider implements BuyerSearchProvider {
  readonly id = "google-places";
  readonly label = "Google Places API (New)";
  readonly requiredEnv = ["GOOGLE_PLACES_API_KEY"];

  isConfigured(): boolean {
    return Boolean(process.env.GOOGLE_PLACES_API_KEY?.trim());
  }

  async search(query: BuyerSearchQuery): Promise<BuyerProviderResult> {
    if (!this.isConfigured()) {
      throw new AdapterNotConfiguredError(this.id, this.label, this.requiredEnv);
    }

    const maxResults = Math.min(Math.max(query.maxResults ?? 20, 1), 50);
    const location = [query.city, query.state, "India"].filter(Boolean).join(", ");
    const textQuery = `${query.keyword} in ${location}`;
    const candidates: BuyerCandidate[] = [];
    const warnings: string[] = [];
    let pageToken: string | undefined;
    let page = 0;

    while (candidates.length < maxResults && page < 3) {
      const body: Record<string, unknown> = {
        textQuery,
        pageSize: 20,
        languageCode: "en",
        regionCode: "IN",
      };
      if (pageToken) body.pageToken = pageToken;

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 25_000);
      let payload: { places?: Place[]; nextPageToken?: string; error?: { message?: string; status?: string } };
      try {
        const response = await fetch("https://places.googleapis.com/v1/places:searchText", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Goog-Api-Key": process.env.GOOGLE_PLACES_API_KEY!.trim(),
            "X-Goog-FieldMask": FIELD_MASK,
          },
          body: JSON.stringify(body),
          signal: controller.signal,
          cache: "no-store",
        });
        const text = await response.text();
        let parsed: typeof payload;
        try {
          parsed = JSON.parse(text) as typeof payload;
        } catch {
          throw new AdapterError(this.id, `Places returned non-JSON response (HTTP ${response.status}).`);
        }
        if (!response.ok) {
          throw new AdapterError(
            this.id,
            `Places API HTTP ${response.status}: ${parsed.error?.message ?? text.slice(0, 280)}`,
          );
        }
        payload = parsed;
      } catch (error) {
        if (error instanceof AdapterError) throw error;
        if (error instanceof Error && error.name === "AbortError") {
          throw new AdapterError(this.id, "Places API timed out after 25s.");
        }
        throw new AdapterError(
          this.id,
          `Places API request failed: ${error instanceof Error ? error.message : "unknown error"}`,
        );
      } finally {
        clearTimeout(timeout);
      }

      const places = payload.places ?? [];
      for (const place of places) {
        if (!place.displayName?.text) continue;
        const components = place.addressComponents;
        const city =
          component(components, "locality") ??
          component(components, "postal_town") ??
          component(components, "administrative_area_level_2");
        const state = component(components, "administrative_area_level_1");
        const website = place.websiteUri ?? null;

        candidates.push({
          externalId: place.id ?? null,
          name: place.displayName.text.slice(0, 300),
          address: place.formattedAddress ?? null,
          city,
          state,
          phone: place.internationalPhoneNumber ?? null,
          website,
          domain: domainOf(website),
          businessType: place.primaryTypeDisplayName?.text ?? null,
          employeeEstimate: null,
          turnoverBand: null,
          rating: typeof place.rating === "number" ? place.rating : null,
          reviewCount: typeof place.userRatingCount === "number" ? place.userRatingCount : null,
          snippet:
            [
              place.formattedAddress,
              place.businessStatus && place.businessStatus !== "OPERATIONAL"
                ? `business status: ${place.businessStatus}`
                : null,
            ]
              .filter(Boolean)
              .join(" · ") || null,
          source: "GOOGLE_PLACES",
          sourceUri: place.googleMapsUri ?? null,
          confidence: place.googleMapsUri ? "MEDIUM" : "LOW",
        });
      }

      pageToken = payload.nextPageToken;
      page += 1;
      if (!pageToken) break;
      if (places.length === 0) break;
    }

    if (candidates.length === 0) {
      warnings.push(
        "Places returned zero results. Try a broader category keyword or remove the city constraint.",
      );
    }
    if (candidates.length < maxResults) {
      warnings.push(
        `Places returned ${candidates.length} of ${maxResults} requested results (Google caps Text Search at 60).`,
      );
    }
    warnings.push(
      "Places listings are discovery leads, not confirmed buyers. Headcount/turnover are not provided by the API and are shown as unavailable.",
    );

    return {
      providerId: this.id,
      providerLabel: this.label,
      candidates: candidates.slice(0, maxResults),
      warnings,
      sourceUri: `https://places.googleapis.com/v1/places:searchText?textQuery=${encodeURIComponent(textQuery)}`,
    };
  }
}
