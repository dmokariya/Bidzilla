/**
 * Google Programmable Search (Custom Search JSON API).
 *
 * Docs: https://developers.google.com/custom-search/v1/overview
 * Free tier: 100 queries/day; paid usage historically USD 5 per 1,000 queries
 * (max 10,000/day). Verify current terms. Requires an API key and a search
 * engine ID (cx).
 *
 * CSE returns web results, not verified businesses. Candidates are therefore
 * LOW confidence and never presented as confirmed buyers.
 */

import { AdapterError, AdapterNotConfiguredError } from "@/lib/adapters/errors";
import {
  domainOf,
  type BuyerCandidate,
  type BuyerProviderResult,
  type BuyerSearchProvider,
  type BuyerSearchQuery,
} from "./types";

interface CseItem {
  title?: string;
  link?: string;
  snippet?: string;
  displayLink?: string;
}

export class GoogleCseProvider implements BuyerSearchProvider {
  readonly id = "google-cse";
  readonly label = "Google Custom Search";
  readonly requiredEnv = ["GOOGLE_CSE_API_KEY", "GOOGLE_CSE_ID"];

  isConfigured(): boolean {
    return Boolean(process.env.GOOGLE_CSE_API_KEY?.trim() && process.env.GOOGLE_CSE_ID?.trim());
  }

  async search(query: BuyerSearchQuery): Promise<BuyerProviderResult> {
    if (!this.isConfigured()) {
      throw new AdapterNotConfiguredError(this.id, this.label, this.requiredEnv);
    }

    const maxResults = Math.min(Math.max(query.maxResults ?? 20, 1), 30);
    const location = [query.city, query.state, "India"].filter(Boolean).join(" ");
    const q = `${query.keyword} ${location} (distributor OR supplier OR importer OR wholesaler)`;
    const candidates: BuyerCandidate[] = [];
    const warnings: string[] = [];
    const pages = Math.min(3, Math.ceil(maxResults / 10));

    for (let page = 0; page < pages; page += 1) {
      const url = new URL("https://www.googleapis.com/customsearch/v1");
      url.searchParams.set("key", process.env.GOOGLE_CSE_API_KEY!.trim());
      url.searchParams.set("cx", process.env.GOOGLE_CSE_ID!.trim());
      url.searchParams.set("q", q);
      url.searchParams.set("num", "10");
      url.searchParams.set("start", String(page * 10 + 1));
      url.searchParams.set("gl", "in");
      url.searchParams.set("safe", "off");

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 25_000);
      let payload: { items?: CseItem[]; error?: { message?: string } };
      try {
        const response = await fetch(url, { signal: controller.signal, cache: "no-store" });
        const text = await response.text();
        let parsed: typeof payload;
        try {
          parsed = JSON.parse(text) as typeof payload;
        } catch {
          throw new AdapterError(this.id, `Custom Search returned non-JSON (HTTP ${response.status}).`);
        }
        if (!response.ok) {
          throw new AdapterError(
            this.id,
            `Custom Search HTTP ${response.status}: ${parsed.error?.message ?? text.slice(0, 240)}`,
          );
        }
        payload = parsed;
      } catch (error) {
        if (error instanceof AdapterError) throw error;
        if (error instanceof Error && error.name === "AbortError") {
          throw new AdapterError(this.id, "Custom Search timed out after 25s.");
        }
        throw new AdapterError(
          this.id,
          `Custom Search failed: ${error instanceof Error ? error.message : "unknown error"}`,
        );
      } finally {
        clearTimeout(timeout);
      }

      const items = payload.items ?? [];
      if (items.length === 0) break;
      for (const item of items) {
        if (!item.title || !item.link) continue;
        candidates.push({
          externalId: null,
          name: item.title.replace(/\s*[|\-–]\s*[^|\-–]{0,60}$/, "").trim().slice(0, 300) || item.title,
          address: null,
          city: null,
          state: null,
          phone: null,
          website: item.link,
          domain: domainOf(item.link),
          businessType: null,
          employeeEstimate: null,
          turnoverBand: null,
          rating: null,
          reviewCount: null,
          snippet: item.snippet ?? `Web result on ${item.displayLink ?? domainOf(item.link) ?? "unknown domain"}`,
          source: "GOOGLE_CSE",
          sourceUri: item.link,
          confidence: "LOW",
        });
      }
    }

    if (candidates.length === 0) {
      warnings.push("Custom Search returned no results for this query.");
    }
    warnings.push(
      "Custom Search result titles/snippets are not verified company names or buyer intent. Open the source page and confirm before saving.",
    );

    return {
      providerId: this.id,
      providerLabel: this.label,
      candidates: candidates.slice(0, maxResults),
      warnings,
      sourceUri: "https://www.googleapis.com/customsearch/v1",
    };
  }
}
