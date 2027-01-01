/**
 * Money is always stored as integer paise (1/100 INR) — never floating
 * point. These helpers are the only place paise <-> rupee conversion
 * happens for display/input, so rounding behaviour stays consistent.
 */

/** With Indian commas, e.g. ₹1,25,000.00. For display only: a UPI link takes a plain number. */
export function formatPaiseAsRupees(paise: number): string {
  const rupees = paise / 100;
  return `₹${rupees.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** Parses a rupee amount typed by a user (e.g. "55", "55.50" or "1,25,000") into integer paise. */
export function parseRupeesToPaise(input: string): number | null {
  const trimmed = input.trim();
  // The last group has three digits, so "10,50" is refused, not read as 1050.
  if (!/^(\d+|\d{1,3}(,\d{2,3})*,\d{3})(\.\d{1,2})?$/.test(trimmed)) {
    return null;
  }
  return Math.round(Number(trimmed.replaceAll(',', '')) * 100);
}

/** Same as parseRupeesToPaise but allows a leading "-" — for bill adjustments (discounts). */
export function parseSignedRupeesToPaise(input: string): number | null {
  const trimmed = input.trim();
  const negative = trimmed.startsWith('-');
  const paise = parseRupeesToPaise(negative ? trimmed.slice(1) : trimmed);
  return paise && negative ? -paise : paise;
}
