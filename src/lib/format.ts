/**
 * Display helpers. These never feed back into financial calculations — the
 * engine works exclusively in integer paise / basis points.
 */

export function cn(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(" ");
}

function groupIndian(digits: string): string {
  if (digits.length <= 3) return digits;
  const last3 = digits.slice(-3);
  const rest = digits.slice(0, -3);
  const groups: string[] = [];
  let i = rest.length;
  while (i > 0) {
    const start = Math.max(0, i - 2);
    groups.unshift(rest.slice(start, i));
    i = start;
  }
  return [...groups, last3].join(",");
}

/** Exact INR formatting from integer paise (BigInt-safe), Indian digit grouping. */
export function formatINR(
  paise: number | bigint | null | undefined,
  opts: { decimals?: boolean; compactZero?: boolean } = {},
): string {
  if (paise === null || paise === undefined) return "—";
  const decimals = opts.decimals ?? true;
  let value = typeof paise === "bigint" ? paise : BigInt(Math.round(paise));
  const negative = value < 0n;
  if (negative) value = -value;
  const rupees = value / 100n;
  const fraction = value % 100n;
  const body = groupIndian(rupees.toString());
  if (!decimals) return `${negative ? "−" : ""}₹${body}`;
  return `${negative ? "−" : ""}₹${body}.${fraction.toString().padStart(2, "0")}`;
}

/** Compact INR for dashboard tiles: ₹1.24 Cr, ₹45.2 L, ₹12.4 K. */
export function formatINRCompact(paise: number | bigint | null | undefined): string {
  if (paise === null || paise === undefined) return "—";
  const value = typeof paise === "bigint" ? Number(paise) : paise;
  const negative = value < 0;
  const rupees = Math.abs(value) / 100;
  const prefix = negative ? "−" : "";
  if (rupees >= 1_00_00_000) return `${prefix}₹${(rupees / 1_00_00_000).toFixed(2)} Cr`;
  if (rupees >= 1_00_000) return `${prefix}₹${(rupees / 1_00_000).toFixed(2)} L`;
  if (rupees >= 1_000) return `${prefix}₹${(rupees / 1_000).toFixed(1)} K`;
  return `${prefix}₹${rupees.toFixed(0)}`;
}

/** Basis points -> percentage string. Display only. */
export function formatPctBp(bp: number | null | undefined, digits = 2): string {
  if (bp === null || bp === undefined) return "—";
  const value = bp / 100;
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(digits)}%`;
}

export function formatPctBpPlain(bp: number | null | undefined, digits = 2): string {
  if (bp === null || bp === undefined) return "—";
  return `${(bp / 100).toFixed(digits)}%`;
}

export function formatNumber(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return groupIndian(Math.trunc(Math.abs(value)).toString()).replace(/^/, value < 0 ? "−" : "");
}

export function formatQuantity(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  if (value >= 1_00_00_000) return `${(value / 1_00_00_000).toFixed(2)} Cr`;
  if (value >= 1_00_000) return `${(value / 1_00_000).toFixed(2)} L`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)} K`;
  return formatNumber(value);
}

const DATE_FMT = new Intl.DateTimeFormat("en-IN", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
  timeZone: "Asia/Kolkata",
});

const DATE_ONLY_FMT = new Intl.DateTimeFormat("en-IN", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  timeZone: "Asia/Kolkata",
});

export function formatDateTime(date: Date | string | null | undefined): string {
  if (!date) return "—";
  const d = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return "—";
  return DATE_FMT.format(d);
}

export function formatDate(date: Date | string | null | undefined): string {
  if (!date) return "—";
  const d = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return "—";
  return DATE_ONLY_FMT.format(d);
}

/**
 * Whole days remaining until a deadline (rounded up). Negative = overdue.
 * Deterministic given `now`.
 */
export function daysUntil(date: Date | string | null | undefined, now: Date = new Date()): number | null {
  if (!date) return null;
  const d = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return null;
  return Math.ceil((d.getTime() - now.getTime()) / 86_400_000);
}

export function truncate(text: string | null | undefined, max = 160): string {
  if (!text) return "";
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

/** "8d 04h" style countdown. */
export function countdownLabel(deadline: Date | string | null | undefined, now: Date = new Date()): string {
  if (!deadline) return "No deadline";
  const d = typeof deadline === "string" ? new Date(deadline) : deadline;
  if (Number.isNaN(d.getTime())) return "Invalid date";
  const diff = d.getTime() - now.getTime();
  if (diff <= 0) return "Closed";
  const days = Math.floor(diff / 86_400_000);
  const hours = Math.floor((diff % 86_400_000) / 3_600_000);
  if (days > 0) return `${days}d ${hours.toString().padStart(2, "0")}h`;
  const minutes = Math.floor((diff % 3_600_000) / 60_000);
  return `${hours}h ${minutes.toString().padStart(2, "0")}m`;
}
