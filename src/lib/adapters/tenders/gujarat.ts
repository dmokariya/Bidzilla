/**
 * Gujarat / Vadodara procurement adapter.
 *
 * Sources (official, public, no login):
 *  1. Vadodara Municipal Corporation — https://vmc.gov.in/TenderDetails.aspx
 *     Full table: P.R.O. number, department, title, dates, PDF link.
 *  2. Gujarat nProcure — https://tender.nprocure.com
 *     Public "Tender Closing Report" per date: tender ID, notice, type,
 *     department group, closing time. The public report does NOT include the
 *     tender title, EMD or value; those fields remain null rather than invented.
 *
 * nProcure has ~3,300 active tenders at any time. We fetch a configurable
 * closing-date window (1–60 days) and label the coverage in the UI.
 */

import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { AdapterError } from "@/lib/adapters/errors";
import { parsePortalDate, stripHtml } from "./cppp";
import type { NormalizedTender, TenderFeedResult } from "./types";
import { validateTender } from "./validator";

const VMC_URL = "https://vmc.gov.in/TenderDetails.aspx";
const NPROCURE_BASE = "https://tender.nprocure.com";
const USER_AGENT =
  "BidZilla/1.0 (local commercial intelligence workstation; official public tender pages)";

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const execFileAsync = promisify(execFile);

/**
 * nProcure serves an incomplete TLS chain that Node/undici rejects, while the
 * OS trust store (and curl) validates it. Use curl narrowly for this official
 * endpoint instead of disabling TLS verification. Arguments are passed without
 * a shell, so the date cannot become a shell injection vector.
 */
async function curlNprocureReport(date: string): Promise<string> {
  try {
    const { stdout } = await execFileAsync(
      "curl",
      [
        "--silent",
        "--show-error",
        "--location",
        "--max-time",
        "45",
        "-A",
        "BidZilla/1.0 (local commercial intelligence workstation)",
        "-H",
        "Accept: text/html,application/xhtml+xml",
        "-H",
        "Accept-Language: en-IN,en;q=0.9",
        "-H",
        `Referer: ${NPROCURE_BASE}/dashboard/getTenderClosingData`,
        "--data-urlencode",
        `requestedDate=${date}`,
        `${NPROCURE_BASE}/beforeLoginBidSubmissionClosingReport`,
      ],
      { maxBuffer: 25 * 1024 * 1024, timeout: 50_000 },
    );
    return stdout;
  } catch (error) {
    throw new AdapterError(
      "gujarat",
      `nProcure closing report failed via curl: ${
        error instanceof Error ? error.message.slice(0, 300) : "unknown error"
      }`,
    );
  }
}

function textOfHtml(html: string): string {
  return stripHtml(html.replace(/<!--[\s\S]*?-->/g, " "));
}

function cellsOf(rowHtml: string): string[] {
  return Array.from(rowHtml.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)).map((m) => m[1]);
}

function absoluteVmcUrl(href: string): string | null {
  if (!href) return null;
  const normalized = href.replace(/\\/g, "/").trim();
  try {
    return new URL(normalized, "https://vmc.gov.in/").toString();
  } catch {
    return null;
  }
}

/* -------------------------------------------------------------------------- */
/* VMC                                                                        */
/* -------------------------------------------------------------------------- */

export function parseVmcTenders(html: string): {
  tenders: NormalizedTender[];
  warnings: string[];
} {
  const warnings: string[] = [];
  const tenders: NormalizedTender[] = [];
  const seen = new Set<string>();
  const cleaned = html.replace(/<!--[\s\S]*?-->/g, " ");
  const rows = Array.from(cleaned.matchAll(/<tr\s+class=["']P-content["'][^>]*>([\s\S]*?)<\/tr>/gi));

  for (const match of rows) {
    const cells = cellsOf(match[1]);
    if (cells.length < 6) continue;
    const ref = textOfHtml(cells[0]);
    const department = textOfHtml(cells[1]);
    const titleCell = cells[2];
    const linkMatch = titleCell.match(/<a[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/i);
    const title = textOfHtml(linkMatch?.[2] ?? titleCell);
    const href = linkMatch?.[1] ?? "";
    const issued = parsePortalDate(textOfHtml(cells[3]));
    const deadline = parsePortalDate(textOfHtml(cells[4]));
    const docDeadline = parsePortalDate(textOfHtml(cells[5]));

    if (!ref || !title) continue;
    if (deadline && deadline.getTime() < Date.now() - 5 * 60_000) continue;

    const key = `${ref}|${deadline?.toISOString() ?? ""}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const candidate: NormalizedTender = {
      tenderRefNumber: `VMC/${ref}`,
      portalSource: "VMC Vadodara",
      issuingAuthority: department
        ? `${department} · Vadodara Municipal Corporation`
        : "Vadodara Municipal Corporation",
      title,
      description: [
        "Vadodara Municipal Corporation tender",
        department ? `Department: ${department}` : null,
        docDeadline ? `Documents received until ${docDeadline.toISOString()}` : null,
      ]
        .filter(Boolean)
        .join(" · ")
        .slice(0, 20_000),
      category: null,
      state: "Gujarat",
      estimatedValuePaise: null,
      emdPaise: null,
      submissionDeadline: deadline ?? null,
      publishedAt: issued ?? null,
      sourceUri: absoluteVmcUrl(href) ?? VMC_URL,
      rawPayload: match[1].slice(0, 40_000),
    };
    const validation = validateTender(candidate);
    if (validation.ok) tenders.push(validation.tender);
    else warnings.push(`VMC ${ref} rejected: ${validation.issues.join("; ")}`);
  }

  if (tenders.length === 0) {
    warnings.push("VMC page returned no active tender rows. The page layout may have changed.");
  }
  return { tenders, warnings };
}

async function fetchVmc(): Promise<{ tenders: NormalizedTender[]; warnings: string[] }> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 45_000);
  try {
    const response = await fetch(VMC_URL, {
      headers: {
        "User-Agent": USER_AGENT,
        Accept: "text/html,application/xhtml+xml",
        Referer: "https://vmc.gov.in/tenders.aspx",
      },
      signal: controller.signal,
      cache: "no-store",
    });
    if (!response.ok) {
      throw new AdapterError("gujarat", `VMC responded HTTP ${response.status}.`);
    }
    return parseVmcTenders(await response.text());
  } catch (error) {
    if (error instanceof AdapterError) throw error;
    if (error instanceof Error && error.name === "AbortError") {
      throw new AdapterError("gujarat", "VMC request timed out after 45s.");
    }
    throw new AdapterError(
      "gujarat",
      `VMC request failed: ${error instanceof Error ? error.message : "unknown error"}`,
    );
  } finally {
    clearTimeout(timeout);
  }
}

/* -------------------------------------------------------------------------- */
/* nProcure                                                                   */
/* -------------------------------------------------------------------------- */

const NPROCURE_TYPE = new Set(["WORKS", "GOODS", "SERVICES", "GOODS/SERVICES"]);

export function parseNprocureClosingReport(html: string, reportDate: string): {
  tenders: NormalizedTender[];
  warnings: string[];
} {
  const warnings: string[] = [];
  const tenders: NormalizedTender[] = [];
  const seen = new Set<string>();
  const cleaned = html.replace(/<!--[\s\S]*?-->/g, " ");
  const rows = Array.from(cleaned.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi));
  let authority = "Gujarat Government (department not published)";

  for (const match of rows) {
    const cellHtml = cellsOf(match[1]);
    const cells = cellHtml.map((cell) => textOfHtml(cell));
    if (cells.length === 0) continue;

    if (cells.length === 1) {
      const value = cells[0].replace(/\s+/g, " ").trim();
      if (
        !value ||
        /^Sr\.?\s*No/i.test(value) ||
        /^Total/i.test(value) ||
        /^Tender Closing/i.test(value) ||
        /^Closing Time/i.test(value)
      ) {
        continue;
      }
      // Department groups are emitted as a single full-width cell.
      authority = value.replace(/-(WORKS|GOODS|SERVICES)$/i, "").trim();
      continue;
    }

    if (cells.length < 5) continue;
    const [serial, tenderId, notice, typeRaw, closing] = cells;
    const type = typeRaw.toUpperCase();
    if (!/^\d+$/.test(serial.trim()) || !/^\d{4,}$/.test(tenderId.trim()) || !NPROCURE_TYPE.has(type)) {
      continue;
    }
    const deadline = parsePortalDate(closing);
    if (!deadline) {
      warnings.push(`nProcure tender ${tenderId} has an unparseable closing date "${closing}".`);
      continue;
    }
    if (deadline.getTime() < Date.now() - 5 * 60_000) continue;

    const reference = `GJ/${tenderId.trim()}`;
    if (seen.has(reference)) continue;
    seen.add(reference);

    const noticeText = notice.trim();
    const title = noticeText
      ? `Tender ${noticeText} · ${type}`
      : `Tender ${tenderId.trim()} · ${type}`;

    const candidate: NormalizedTender = {
      tenderRefNumber: reference,
      portalSource: "Gujarat nProcure",
      issuingAuthority: authority,
      title: title.slice(0, 1_000),
      description: `Gujarat nProcure public closing report for ${reportDate}. The public report does not publish a descriptive title, EMD or tender value; verify these on the portal using tender ID ${tenderId.trim()}.`,
      category: type === "WORKS" ? "Works" : type === "GOODS" ? "Goods" : "Services",
      state: "Gujarat",
      estimatedValuePaise: null,
      emdPaise: null,
      submissionDeadline: deadline,
      publishedAt: null,
      sourceUri: `${NPROCURE_BASE}/dashboard/getTenderClosingData`,
      rawPayload: match[1].slice(0, 40_000),
    };
    const validation = validateTender(candidate);
    if (validation.ok) tenders.push(validation.tender);
    else warnings.push(`nProcure ${tenderId} rejected: ${validation.issues.join("; ")}`);
  }

  return { tenders, warnings };
}

async function fetchNprocureDay(date: Date): Promise<string> {
  const value = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
    date.getDate(),
  ).padStart(2, "0")}`;
  return curlNprocureReport(value);
}

/* -------------------------------------------------------------------------- */
/* Combined adapter                                                           */
/* -------------------------------------------------------------------------- */

export interface GujaratFetchOptions {
  days?: number;
  vadodaraOnly?: boolean;
  includeVmc?: boolean;
  includeState?: boolean;
}

export async function fetchGujaratTenders(
  options: GujaratFetchOptions = {},
): Promise<TenderFeedResult & { coverage: { days: number; vadodaraOnly: boolean; sources: string[] } }> {
  const days = Math.min(Math.max(options.days ?? 7, 1), 60);
  const vadodaraOnly = options.vadodaraOnly ?? false;
  const includeVmc = options.includeVmc ?? true;
  const includeState = options.includeState ?? true;
  const warnings: string[] = [];
  const tenders: NormalizedTender[] = [];
  const rejected: Array<{ item: number; reason: string }> = [];
  const sources: string[] = [];

  if (includeVmc) {
    try {
      const vmc = await fetchVmc();
      tenders.push(...vmc.tenders);
      warnings.push(...vmc.warnings);
      sources.push("VMC");
    } catch (error) {
      warnings.push(error instanceof Error ? error.message : "VMC fetch failed.");
    }
  }

  if (includeState) {
    let stateCount = 0;
    for (let offset = 0; offset < days; offset += 1) {
      const date = new Date();
      date.setHours(12, 0, 0, 0);
      date.setDate(date.getDate() + offset);
      try {
        const html = await fetchNprocureDay(date);
        const parsed = parseNprocureClosingReport(html, date.toISOString().slice(0, 10));
        for (const tender of parsed.tenders) {
          if (
            vadodaraOnly &&
            !/vadodara|vuda|v\.?m\.?c\.?/i.test(`${tender.issuingAuthority} ${tender.title}`)
          ) {
            continue;
          }
          tenders.push(tender);
          stateCount += 1;
        }
        warnings.push(...parsed.warnings.filter((w) => !w.includes("unparseable")));
      } catch (error) {
        warnings.push(
          `nProcure report for ${date.toISOString().slice(0, 10)} failed: ${
            error instanceof Error ? error.message : "unknown error"
          }`,
        );
      }
      if (offset < days - 1) await sleep(300);
    }
    if (stateCount > 0) sources.push("nProcure");
    warnings.push(
      `Gujarat nProcure closing window: ${new Date().toISOString().slice(0, 10)} + ${days} day(s); ${stateCount} state notices loaded.`,
    );
  }

  // Deduplicate across sources/reports.
  const unique = new Map<string, NormalizedTender>();
  for (const tender of tenders) unique.set(tender.tenderRefNumber, tender);

  return {
    providerId: "gujarat",
    fetchedAt: new Date().toISOString(),
    feedShape: "gujarat-vmc+nprocure",
    tenders: Array.from(unique.values()),
    rejected,
    warnings,
    sourceUri: `${NPROCURE_BASE}/dashboard/getTenderClosingData`,
    coverage: { days, vadodaraOnly, sources },
  };
}
