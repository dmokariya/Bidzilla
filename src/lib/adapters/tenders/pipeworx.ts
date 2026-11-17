/**
 * Pipeworx India Tenders gateway adapter.
 *
 * Source: https://github.com/pipeworx-io/mcp-india-tenders (MIT).
 * It is an independent, unofficial gateway over official GePNIC/CPPP portals,
 * not a Government of India API. Keyless access is capped (50 calls/day
 * anonymous; free account raises it to 200). Set PIPEWORX_API_KEY optionally.
 *
 * We use the documented HTTP endpoints:
 *   POST /v1/tools/india_search_tenders
 *   POST /v1/tools/india_get_tender
 *
 * Every fetched notice is persisted with its source URL and a MEDIUM
 * confidence citation; the user must verify it on the official portal.
 */

import { parseMoneyToPaise } from "@/lib/money";
import { AdapterError } from "@/lib/adapters/errors";
import type { NormalizedTender, TenderFeedResult } from "./types";
import { validateTender } from "./validator";
import { extractState } from "./cppp";

const BASE_URL = (process.env.PIPEWORX_BASE_URL ?? "https://gateway.pipeworx.io/v1/tools").replace(
  /\/$/,
  "",
);

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

interface PipeworxSummary {
  tender_id?: string;
  reference_number?: string;
  title?: string;
  organisation?: string;
  organisation_chain?: string;
  published_at?: string;
  bid_submission_closes_at?: string;
  bid_opening_at?: string;
  portal?: string;
  portal_label?: string;
  source_url?: string;
}

interface PipeworxSearchResponse {
  source?: string;
  portal?: string;
  data_as_of?: string;
  portal_active_tenders?: number;
  matched?: number;
  returned?: number;
  tenders?: PipeworxSummary[];
  note?: string;
  error?: string;
}

interface PipeworxDetailResponse extends PipeworxSummary {
  data_as_of?: string;
  details?: Record<string, string>;
  error?: string;
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function parseDate(value: string | undefined | null): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function mapPipeworxTender(
  summary: PipeworxSummary,
  detail: PipeworxDetailResponse | null,
): NormalizedTender | null {
  const details = detail?.details ?? {};
  const reference =
    asString(summary.reference_number) ??
    asString(details["Tender Reference Number"]) ??
    asString(summary.tender_id);
  const title = asString(summary.title) ?? asString(details["Title"]);
  const authority =
    asString(summary.organisation) ?? asString(details["Organisation Chain"])?.split("||")[0];

  if (!reference || !title || !authority) return null;

  const descriptionParts = [
    asString(details["Work Description"]),
    asString(details["Tender Type"]),
    asString(details["Location"]),
    details["Pincode"] ? `Pincode ${details["Pincode"]}` : null,
  ].filter(Boolean);

  const category =
    asString(details["Product Category"]) ??
    asString(details["Tender Category"]) ??
    null;
  const locationText = `${authority} ${reference} ${title} ${details["Location"] ?? ""}`;
  const deadline =
    parseDate(summary.bid_submission_closes_at) ??
    parseDate(details["Bid Submission End Date"]) ??
    parseDate(details["Bid Submission End Date 1"]);
  const published =
    parseDate(summary.published_at) ??
    parseDate(details["Published Date"]) ??
    parseDate(detail?.data_as_of);

  const emdText = details["EMD Amount in (INR)"];
  const valueText = details["Tender Value in (INR)"];
  const emdPaise = emdText ? parseMoneyToPaise(emdText) : null;
  const estimatedValuePaise = valueText ? parseMoneyToPaise(valueText) : null;

  return {
    tenderRefNumber: reference,
    portalSource: "CPPP (via Pipeworx)",
    issuingAuthority: authority,
    title,
    description: descriptionParts.length ? descriptionParts.join(" · ").slice(0, 20_000) : null,
    category,
    state: extractState(locationText),
    estimatedValuePaise,
    emdPaise,
    submissionDeadline: deadline,
    publishedAt: published,
    sourceUri: asString(summary.source_url),
    rawPayload: JSON.stringify({ summary, detail }).slice(0, 40_000),
  };
}

export class PipeworxTenderProvider {
  readonly id = "pipeworx";
  readonly label = "Pipeworx India Tenders (CPPP/GePNIC)";
  readonly requiredEnv = ["PIPEWORX_API_KEY"];

  isConfigured(): boolean {
    return (process.env.PIPEWORX_ENABLED ?? "true").toLowerCase() !== "false";
  }

  private async post<T>(tool: string, body: Record<string, unknown>): Promise<T> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 60_000);
    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        Accept: "application/json",
        "User-Agent": "BidZilla/1.0 (local commercial intelligence workstation)",
      };
      if (process.env.PIPEWORX_API_KEY?.trim()) {
        headers.Authorization = `Bearer ${process.env.PIPEWORX_API_KEY.trim()}`;
      }
      const response = await fetch(`${BASE_URL}/${tool}`, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
        signal: controller.signal,
        cache: "no-store",
      });
      const text = await response.text();
      let parsed: T & { error?: string; detail?: string };
      try {
        parsed = JSON.parse(text) as T & { error?: string; detail?: string };
      } catch {
        throw new AdapterError(this.id, `Pipeworx returned non-JSON (HTTP ${response.status}).`);
      }
      if (!response.ok) {
        const message =
          (parsed as { error?: string }).error ??
          (parsed as { detail?: string }).detail ??
          text.slice(0, 240);
        throw new AdapterError(
          this.id,
          `Pipeworx HTTP ${response.status}: ${message}${
            response.status === 429 ? " (anonymous daily quota may be exhausted)" : ""
          }`,
        );
      }
      return parsed as T;
    } catch (error) {
      if (error instanceof AdapterError) throw error;
      if (error instanceof Error && error.name === "AbortError") {
        throw new AdapterError(this.id, "Pipeworx request timed out after 60s.");
      }
      throw new AdapterError(
        this.id,
        `Pipeworx request failed: ${error instanceof Error ? error.message : "unknown error"}`,
      );
    } finally {
      clearTimeout(timeout);
    }
  }

  async search(query: {
    keyword?: string;
    state?: string;
    limit?: number;
  }): Promise<TenderFeedResult> {
    if (!this.isConfigured()) {
      throw new AdapterError(
        this.id,
        "Pipeworx is disabled (PIPEWORX_ENABLED=false).",
      );
    }

    const keyword = query.keyword?.trim() || "medical";
    const limit = Math.min(Math.max(query.limit ?? 10, 1), 20);
    const warnings: string[] = [
      "Pipeworx is an independent gateway over official GePNIC/CPPP pages. Verify every notice on the official portal before bidding.",
      process.env.PIPEWORX_API_KEY
        ? "Authenticated Pipeworx access (free account limits apply)."
        : "Anonymous Pipeworx access: ~50 calls/day. This fetch uses 1 search call plus one detail call per tender.",
    ];

    const search = await this.post<PipeworxSearchResponse>("india_search_tenders", {
      portal: "central",
      query: keyword,
      limit,
    });
    const summaries = Array.isArray(search.tenders) ? search.tenders : [];
    if (summaries.length === 0) {
      warnings.push(search.note ?? "Pipeworx returned zero central CPPP tenders for this query.");
    }

    const tenders: NormalizedTender[] = [];
    const rejected: Array<{ item: number; reason: string }> = [];

    for (let index = 0; index < summaries.length; index += 1) {
      const summary = summaries[index];
      if (!summary.tender_id) {
        rejected.push({ item: index + 1, reason: "Missing tender_id" });
        continue;
      }
      let detail: PipeworxDetailResponse | null = null;
      try {
        detail = await this.post<PipeworxDetailResponse>("india_get_tender", {
          tender_id: summary.tender_id,
          portal: summary.portal ?? "central",
          organisation: summary.organisation,
        });
      } catch (error) {
        warnings.push(
          `Detail lookup failed for ${summary.tender_id}: ${
            error instanceof Error ? error.message : "unknown error"
          }`,
        );
      }
      const candidate = mapPipeworxTender(summary, detail);
      if (!candidate) {
        rejected.push({
          item: index + 1,
          reason: "Missing reference number, title or issuing authority",
        });
        continue;
      }
      const validation = validateTender(candidate);
      if (!validation.ok) {
        rejected.push({ item: index + 1, reason: validation.issues.join("; ") });
        continue;
      }
      tenders.push(validation.tender);
      if (index < summaries.length - 1) await sleep(350);
    }

    const callsUsed = 1 + summaries.length;
    warnings.push(
      `This fetch used ${callsUsed} Pipeworx call(s). Keyless limit is ~50/day; set PIPEWORX_API_KEY for 200/day.`,
    );

    return {
      providerId: this.id,
      fetchedAt: new Date().toISOString(),
      feedShape: "pipeworx-json",
      tenders,
      rejected,
      warnings,
      sourceUri: "https://gateway.pipeworx.io/v1/tools/india_search_tenders",
    };
  }
}
