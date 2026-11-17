/**
 * CPPP / eprocure.gov.in procurement feed adapter.
 *
 * REALITY CHECK (validated during development, 2026): CPPP migrated its public
 * site to a JavaScript SPA and the historical `/cppp/rssdlds?type=active`
 * endpoint returns HTTP 404. There is no documented public JSON API for active
 * tenders. This adapter therefore:
 *   1. accepts any authorised RSS/Atom/XML feed URL (CPPP, state portal, or a
 *      licensed tender-data provider) configured as CPPP_RSS_URL;
 *   2. can parse XML saved from a portal or received from a feed provider;
 *   3. never fabricates tenders when the feed is unavailable.
 *
 * The parser is strict: a tender without a reference number or issuing
 * authority is rejected and reported, not silently repaired.
 */

import { XMLParser } from "fast-xml-parser";
import { parseMoneyToPaise } from "@/lib/money";
import {
  AdapterError,
  AdapterNotConfiguredError,
  type NormalizedTender,
  type TenderFeedProvider,
  type TenderFeedResult,
} from "./types";
import { validateTender } from "./validator";

const INDIAN_STATES = [
  "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chhattisgarh", "Goa", "Gujarat",
  "Haryana", "Himachal Pradesh", "Jharkhand", "Karnataka", "Kerala", "Madhya Pradesh",
  "Maharashtra", "Manipur", "Meghalaya", "Mizoram", "Nagaland", "Odisha", "Punjab",
  "Rajasthan", "Sikkim", "Tamil Nadu", "Telangana", "Tripura", "Uttar Pradesh",
  "Uttarakhand", "West Bengal", "Andaman and Nicobar Islands", "Chandigarh",
  "Dadra and Nagar Haveli and Daman and Diu", "Delhi", "Jammu and Kashmir", "Ladakh",
  "Lakshadweep", "Puducherry",
].sort((a, b) => b.length - a.length);

/* -------------------------------------------------------------------------- */
/* Text helpers                                                               */
/* -------------------------------------------------------------------------- */

export function stripHtml(input: string): string {
  return input
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function textOf(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (Array.isArray(value)) return value.map(textOf).filter(Boolean).join(" ").trim();
  if (typeof value === "object") {
    const record = value as Record<string, unknown>;
    if ("#text" in record) return textOf(record["#text"]);
  }
  return "";
}

function asArray(value: unknown): unknown[] {
  if (value === null || value === undefined) return [];
  return Array.isArray(value) ? value : [value];
}

function normalizeKey(key: string): string {
  return key.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function field(node: Record<string, unknown>, aliases: string[]): string {
  for (const [key, value] of Object.entries(node)) {
    if (aliases.includes(normalizeKey(key))) {
      const text = textOf(value);
      if (text) return text;
    }
  }
  return "";
}

function linkOf(item: Record<string, unknown>): string | null {
  const link = item.link ?? item.url ?? item.uri;
  if (typeof link === "string") return link.trim() || null;
  if (link && typeof link === "object") {
    const record = link as Record<string, unknown>;
    const href = record["@_href"] ?? record["#text"];
    if (typeof href === "string" && href.trim()) return href.trim();
  }
  return null;
}

/* -------------------------------------------------------------------------- */
/* Date & money extraction                                                    */
/* -------------------------------------------------------------------------- */

const MONTHS: Record<string, number> = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4,
  may: 5, jun: 6, june: 6, jul: 7, july: 7, aug: 8, august: 8, sep: 9, sept: 9,
  september: 9, oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12,
};

function istDate(
  year: number,
  month: number,
  day: number,
  hour = 23,
  minute = 59,
  second = 0,
): Date | null {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  // Portal deadlines are published in IST (UTC+05:30). Convert explicitly.
  const date = new Date(Date.UTC(year, month - 1, day, hour, minute, second) - 5.5 * 3_600_000);
  if (Number.isNaN(date.getTime())) return null;
  return date;
}

/** Parse common Indian portal date formats as IST. Returns null if unparseable. */
export function parsePortalDate(raw: string | null | undefined): Date | null {
  if (!raw) return null;
  const value = stripHtml(raw)
    .replace(/\b(ist|hrs?|hours?)\b/gi, "")
    .replace(/[.,;]+$/, "")
    .trim();
  if (!value) return null;

  // ISO timestamp with explicit timezone.
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?(Z|[+-]\d{2}:?\d{2})/.test(value)) {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  // ISO date (no time) -> end of day IST.
  const isoDate = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoDate) {
    return istDate(Number(isoDate[1]), Number(isoDate[2]), Number(isoDate[3]));
  }

  const timePart = (hour?: string, minute?: string, second?: string, meridiem?: string) => {
    let h = hour ? Number(hour) : 23;
    const m = minute ? Number(minute) : hour ? 0 : 59;
    const s = second ? Number(second) : 0;
    if (meridiem) {
      const pm = meridiem.toLowerCase() === "pm";
      if (h === 12) h = pm ? 12 : 0;
      else if (pm) h += 12;
    }
    return { h, m, s };
  };

  // dd/mm/yyyy or dd-mm-yyyy [hh:mm[:ss] [AM/PM]]
  const numeric = value.match(
    /^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2,4})(?:[ ,]+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)?)?$/i,
  );
  if (numeric) {
    let year = Number(numeric[3]);
    if (year < 100) year += 2000;
    const day = Number(numeric[1]);
    const month = Number(numeric[2]);
    const { h, m, s } = timePart(numeric[4], numeric[5], numeric[6], numeric[7]);
    return istDate(year, month, day, h, m, s);
  }

  // 23 Dec 2026 [12:00 PM] / 23-Dec-2026
  const textual = value.match(
    /^(\d{1,2})[\s\-/.]+([A-Za-z]{3,9})[\s\-/,.]+(\d{2,4})(?:[ ,]+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)?)?$/i,
  );
  if (textual) {
    const month = MONTHS[textual[2].toLowerCase()];
    if (!month) return null;
    let year = Number(textual[3]);
    if (year < 100) year += 2000;
    const { h, m, s } = timePart(textual[4], textual[5], textual[6], textual[7]);
    return istDate(year, month, Number(textual[1]), h, m, s);
  }

  return null;
}

function moneyFromText(raw: string): number | null {
  const match = raw.replace(/,/g, "").match(/(\d+(?:\.\d{1,2})?)/);
  if (!match) return null;
  return parseMoneyToPaise(match[1]);
}

export function extractState(text: string): string | null {
  for (const state of INDIAN_STATES) {
    const escaped = state.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (new RegExp(`\\b${escaped}\\b`, "i").test(text)) return state;
  }
  return null;
}

/* -------------------------------------------------------------------------- */
/* Feed parsing                                                               */
/* -------------------------------------------------------------------------- */

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  textNodeName: "#text",
  trimValues: true,
  parseTagValue: false,
  parseAttributeValue: false,
});

const REF_PATTERNS = [
  /tender\s*(?:ref(?:erence)?\.?|id|no\.?|number)\s*[:\-–]\s*([A-Za-z0-9][A-Za-z0-9/_.\-]{2,140})/i,
  /(?:ref(?:erence)?\.?\s*(?:no\.?|number)|nit\s*(?:no\.?|number)|tender\s*id)\s*[:\-–]\s*([A-Za-z0-9][A-Za-z0-9/_.\-]{2,140})/i,
];

const CLOSING_PATTERNS = [
  /(?:closing|submission|due|bid\s*end|last\s*date(?:\s*of\s*submission)?)[^:\n]{0,30}[:\-–]\s*([^\n]{6,80})/i,
  /(?:submission\s*deadline|deadline)\s*[:\-–]\s*([^\n]{6,80})/i,
];

const EMD_PATTERNS = [
  /(?:emd|earnest\s*money(?:\s*deposit)?)\s*(?:amount)?\s*[:\-–]?\s*(?:rs\.?|inr|₹)?\s*([\d,]+(?:\.\d{1,2})?)/i,
];

const VALUE_PATTERNS = [
  /(?:estimated|tender|bid)\s*(?:value|amount|cost)\s*[:\-–]?\s*(?:rs\.?|inr|₹)?\s*([\d,]+(?:\.\d{1,2})?)/i,
];

function firstMatch(patterns: RegExp[], text: string): string | null {
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match?.[1]) return match[1].trim();
  }
  return null;
}

function portalFromSource(sourceUri: string): string {
  try {
    const host = new URL(sourceUri).host.toLowerCase();
    if (host.includes("eprocure.gov.in") || host.includes("cppp")) return "CPPP";
    if (host.includes("gem.gov.in")) return "GEM";
    return "CUSTOM_RSS";
  } catch {
    return "CUSTOM_RSS";
  }
}

function normalizeStructured(node: Record<string, unknown>, sourceUri: string, index: number): NormalizedTender {
  const descriptionText = field(node, [
    "description", "details", "tenderdescription", "brief", "workdescription",
  ]);
  const title = field(node, ["title", "tendertitle", "subject", "name"]);
  const ref = field(node, [
    "tenderrefnumber", "tenderrefno", "tenderid", "referenceno", "refno", "tenderno", "nitno", "id",
  ]);
  const authority = field(node, [
    "issuingauthority", "organisation", "organization", "department", "authority", "buyer", "office",
  ]);
  const combined = [title, descriptionText, ref].filter(Boolean).join(" ");

  const estimatedRaw = field(node, [
    "estimatedvalueinr", "estimatedvalue", "tendervalue", "tendervalueinr", "valueinr", "estimatedcost", "value",
  ]);
  const emdRaw = field(node, ["emdinr", "emd", "emdamount", "earnestmoney"]);
  const deadlineRaw = field(node, [
    "submissiondeadline", "closingdate", "bidenddate", "deadline", "duedate", "lastdate", "submissionenddate",
  ]);
  const publishedRaw = field(node, ["publishedat", "publisheddate", "publishdate", "startdate"]);
  const portal = field(node, ["portalsource", "portal", "source"]);
  const uri = field(node, ["sourceuri", "url", "link"]) || linkOf(node) || sourceUri;

  return {
    tenderRefNumber: (ref || field(node, ["guid"])).slice(0, 250),
    portalSource: portal || portalFromSource(uri || sourceUri),
    issuingAuthority: authority,
    title: title,
    description: descriptionText || null,
    category: field(node, ["category", "productcategory", "tendercategory"]) || null,
    state: field(node, ["state", "statename"]) || extractState(combined),
    estimatedValuePaise: estimatedRaw ? moneyFromText(estimatedRaw) : null,
    emdPaise: emdRaw ? moneyFromText(emdRaw) : null,
    submissionDeadline: parsePortalDate(deadlineRaw),
    publishedAt: parsePortalDate(publishedRaw),
    sourceUri: uri || null,
    rawPayload: JSON.stringify(node).slice(0, 40_000),
  };
}

function normalizeRssItem(item: Record<string, unknown>, sourceUri: string, index: number): NormalizedTender {
  const rawTitle = textOf(item.title);
  const rawDescription = textOf(item.description ?? item.summary ?? item.content);
  const descriptionText = stripHtml(rawDescription);
  const combined = `${stripHtml(rawTitle)} ${descriptionText}`;
  const guid = textOf(item.guid ?? item.id);
  const uri = linkOf(item) ?? sourceUri;

  // Keep portal line structure while extracting labelled fields. HTML is
  // stripped per line; labels are matched at the start of a line only.
  const lines = rawDescription
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(?:p|div|li|tr|td)>/gi, "\n")
    .split(/\n+/)
    .map((line) => stripHtml(line))
    .filter(Boolean);

  const lineValue = (label: RegExp): string => {
    for (const line of lines) {
      const match = line.match(label);
      if (match?.[1] && match[1].trim()) return match[1].trim();
    }
    return "";
  };

  const ref =
    field(item, ["tenderrefnumber", "tenderrefno", "tenderid", "referenceno", "refno"]) ||
    lineValue(/^(?:tender\s*(?:ref(?:erence)?\.?|id|no\.?|number))\s*[:\-–]\s*(.+)$/i) ||
    firstMatch(REF_PATTERNS, combined) ||
    guid ||
    `__MISSING_REF_${index}`;

  const authority =
    field(item, ["issuingauthority", "organisation", "organization", "department", "authority", "author"]) ||
    lineValue(/^(?:organisation|organization|department|authority|buyer|issued\s*by)\s*[:\-–]\s*(.+)$/i) ||
    (() => {
      const match = combined.match(
        /(?:organisation|organization|department|authority|issued\s*by)\s*[:\-–]\s*(.+?)(?=\s+(?:tender|closing|submission|bid|emd|estimated|deadline|due|published)\b|$)/i,
      );
      return match?.[1]?.trim() ?? "";
    })();

  const closingRaw =
    field(item, ["closingdate", "submissiondeadline", "duedate", "deadline", "bidenddate"]) ||
    lineValue(
      /^(?:closing\s*date|submission\s*(?:deadline|end\s*date|date)|bid\s*end\s*date|due\s*date|deadline)\s*[:\-–]\s*(.+)$/i,
    ) ||
    firstMatch(CLOSING_PATTERNS, combined);

  const emdRaw =
    field(item, ["emd", "emdamount", "earnestmoney"]) ||
    lineValue(/^emd(?:\s*(?:amount|details))?\s*[:\-–]\s*(.+)$/i) ||
    firstMatch(EMD_PATTERNS, combined);

  const valueRaw =
    field(item, ["estimatedvalue", "tendervalue", "estimatedvalueinr", "value"]) ||
    lineValue(
      /^(?:(?:estimated|tender|bid)(?:\s+tender)?\s*(?:value|amount|cost)|value)\s*[:\-–]\s*(.+)$/i,
    ) ||
    firstMatch(VALUE_PATTERNS, combined);

  const published = parsePortalDate(
    field(item, ["pubdate", "published", "publisheddate", "publishdate"]) || textOf(item.pubDate ?? item.updated),
  );

  return {
    tenderRefNumber: (ref === `__MISSING_REF_${index}` ? "" : ref).replace(/\s+/g, " ").trim().slice(0, 250),
    portalSource: portalFromSource(uri),
    issuingAuthority: stripHtml(authority).slice(0, 400),
    title: stripHtml(rawTitle).slice(0, 1_000),
    description: descriptionText ? descriptionText.slice(0, 20_000) : null,
    category: field(item, ["category", "tendercategory"]) || textOf(item.category) || null,
    state: extractState(combined),
    estimatedValuePaise: valueRaw ? moneyFromText(valueRaw) : null,
    emdPaise: emdRaw ? moneyFromText(emdRaw) : null,
    submissionDeadline: parsePortalDate(closingRaw),
    publishedAt: published,
    sourceUri: uri,
    rawPayload: JSON.stringify(item).slice(0, 40_000),
  };
}

export function parseCpppFeed(xml: string, sourceUri: string): Omit<TenderFeedResult, "providerId" | "fetchedAt"> {
  if (!xml || xml.trim().length === 0) {
    throw new AdapterError("cppp", "Feed payload is empty.");
  }

  let parsed: Record<string, unknown>;
  try {
    parsed = parser.parse(xml) as Record<string, unknown>;
  } catch (error) {
    throw new AdapterError(
      "cppp",
      `Feed is not valid XML: ${error instanceof Error ? error.message : "parse failure"}`,
    );
  }

  let nodes: unknown[] = [];
  let shape = "unknown";

  const tendersRoot = parsed.tenders as Record<string, unknown> | undefined;
  if (tendersRoot) {
    if (Array.isArray(tendersRoot.tender)) {
      nodes = tendersRoot.tender;
      shape = "structured-xml:tenders/tender";
    } else if (tendersRoot.tender && typeof tendersRoot.tender === "object") {
      nodes = [tendersRoot.tender];
      shape = "structured-xml:tenders/tender";
    } else if (Array.isArray(tendersRoot.item)) {
      nodes = tendersRoot.item;
      shape = "structured-xml:tenders/item";
    } else if (tendersRoot.item) {
      nodes = [tendersRoot.item];
      shape = "structured-xml:tenders/item";
    }
  }

  if (nodes.length === 0) {
    const rss = parsed.rss as Record<string, unknown> | undefined;
    const channel = rss?.channel as Record<string, unknown> | undefined;
    if (channel?.item) {
      nodes = asArray(channel.item);
      shape = "rss";
    }
  }

  if (nodes.length === 0) {
    const feed = parsed.feed as Record<string, unknown> | undefined;
    if (feed?.entry) {
      nodes = asArray(feed.entry);
      shape = "atom";
    }
  }

  if (nodes.length === 0) {
    const rootTender = parsed.tender;
    if (rootTender) {
      nodes = asArray(rootTender);
      shape = "structured-xml:tender";
    }
  }

  if (nodes.length === 0) {
    throw new AdapterError(
      "cppp",
      "Unsupported feed shape. Expected RSS (<rss><channel><item>), Atom (<feed><entry>), or <tenders><tender> structured XML.",
    );
  }

  const tenders: NormalizedTender[] = [];
  const rejected: Array<{ item: number; reason: string }> = [];
  const warnings: string[] = [];
  let missingDeadline = 0;

  nodes.forEach((node, index) => {
    if (!node || typeof node !== "object") {
      rejected.push({ item: index + 1, reason: "Feed item is not an object." });
      return;
    }
    const record = node as Record<string, unknown>;
    let candidate: NormalizedTender;
    try {
      candidate =
        shape === "rss" || shape === "atom"
          ? normalizeRssItem(record, sourceUri, index)
          : normalizeStructured(record, sourceUri, index);
    } catch (error) {
      rejected.push({
        item: index + 1,
        reason: `Normalization failed: ${error instanceof Error ? error.message : "unknown"}`,
      });
      return;
    }

    const validation = validateTender(candidate);
    if (!validation.ok) {
      rejected.push({ item: index + 1, reason: validation.issues.join("; ") });
      return;
    }
    if (!validation.tender.submissionDeadline) missingDeadline += 1;
    tenders.push(validation.tender);
  });

  if (missingDeadline > 0) {
    warnings.push(`${missingDeadline} accepted tender(s) have no parseable submission deadline; deadline is stored as null.`);
  }
  if (rejected.length > 0) {
    warnings.push(`${rejected.length} feed item(s) rejected by the tender schema validator.`);
  }
  if (tenders.length === 0) {
    warnings.push("No valid tenders were accepted from this feed.");
  }

  return {
    feedShape: shape,
    tenders,
    rejected,
    warnings,
    sourceUri,
  };
}

/* -------------------------------------------------------------------------- */
/* Provider                                                                   */
/* -------------------------------------------------------------------------- */

export class CpppFeedProvider implements TenderFeedProvider {
  readonly id = "cppp";
  readonly label = "CPPP / eProcure RSS-XML feed";
  readonly requiredEnv = ["CPPP_RSS_URL"];

  isConfigured(): boolean {
    return Boolean(process.env.CPPP_RSS_URL?.trim());
  }

  async fetchActiveTenders(): Promise<TenderFeedResult> {
    const url = process.env.CPPP_RSS_URL?.trim();
    if (!url) {
      throw new AdapterNotConfiguredError(this.id, this.label, this.requiredEnv);
    }

    const timeoutMs = Number(process.env.CPPP_TIMEOUT_MS ?? "20000");
    const controller = new AbortController();
    const timeout = setTimeout(
      () => controller.abort(),
      Number.isFinite(timeoutMs) ? timeoutMs : 20_000,
    );

    let xml: string;
    try {
      const response = await fetch(url, {
        headers: {
          Accept: "application/rss+xml, application/atom+xml, application/xml, text/xml, */*",
          "User-Agent": "BidZilla/1.0 (local commercial-intelligence workstation)",
        },
        signal: controller.signal,
        cache: "no-store",
      });
      if (!response.ok) {
        const hint =
          response.status === 404
            ? " CPPP retired its legacy public RSS endpoint during the GeM-CPPP SPA migration. Configure an authorised feed URL or paste saved XML in the Tender Hunter UI."
            : "";
        throw new AdapterError(
          this.id,
          `Procurement feed responded HTTP ${response.status}.${hint}`,
        );
      }
      xml = await response.text();
    } catch (error) {
      if (error instanceof AdapterError) throw error;
      if (error instanceof Error && error.name === "AbortError") {
        throw new AdapterError(this.id, `Procurement feed timed out after ${timeoutMs} ms.`);
      }
      throw new AdapterError(
        this.id,
        `Unable to reach procurement feed: ${error instanceof Error ? error.message : "unknown error"}`,
      );
    } finally {
      clearTimeout(timeout);
    }

    const parsed = parseCpppFeed(xml, url);
    return {
      ...parsed,
      providerId: this.id,
      fetchedAt: new Date().toISOString(),
    };
  }
}
