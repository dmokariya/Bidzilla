/** Exact string-based money parsing, shared by adapters. */

/**
 * Parse a decimal rupee string to integer paise without floating point.
 * Rejects more than 2 fractional digits (ambiguous rounding).
 */
export function parseMoneyToPaise(raw: string): number | null {
  const cleaned = raw.replace(/[₹,\s]/g, "").replace(/^\+/, "");
  if (!/^\d+(\.\d+)?$/.test(cleaned)) return null;
  const [whole, fraction = ""] = cleaned.split(".");
  if (fraction.length > 2) return null;
  const paise = Number(whole) * 100 + Number((fraction + "00").slice(0, 2));
  return Number.isSafeInteger(paise) ? paise : null;
}
