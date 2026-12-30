/** The business day in Asia/Kolkata — docs/architecture.md rule 9. */
export function todayInBusinessTimezone(at = new Date()): string {
  return at.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

/** From this hour in India a day counts as delivered, unless it is marked otherwise. */
const DELIVERED_FROM_HOUR = 9;

/** The last day that counts as delivered without a record. Same rule as `_delivered_through` in the database. */
export function deliveredThrough(now = new Date()): string {
  return new Date(now.getTime() - DELIVERED_FROM_HOUR * 3_600_000).toLocaleDateString('en-CA', {
    timeZone: 'Asia/Kolkata',
  });
}

export function shiftDate(date: string, deltaDays: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return d.toISOString().slice(0, 10);
}

/** First-of-month helper for billing periods. `date` is any YYYY-MM-DD; always returns the 1st. */
export function firstOfMonth(date: string): string {
  return `${date.slice(0, 7)}-01`;
}

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

/** "November 2026" for a billing_month like 2026-11-01 — bills are monthly, so never show the day. */
export function formatBillingMonth(date: string): string {
  const [year, month] = date.split('-');
  return `${MONTH_NAMES[Number(month) - 1]} ${year}`;
}

/** "November 2026", or "November 2026 (till 25/11/2026)" for a bill made before the month ended. */
export function formatBillPeriod(billingMonth: string, billedThrough: string): string {
  const month = formatBillingMonth(billingMonth);
  if (billedThrough < billingMonth || billedThrough >= lastOfMonth(billingMonth)) return month;
  return `${month} (till ${formatDate(billedThrough)})`;
}

export function shiftMonth(firstOfMonthDate: string, deltaMonths: number): string {
  const d = new Date(`${firstOfMonthDate}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + deltaMonths);
  return d.toISOString().slice(0, 10);
}

/** Last day (YYYY-MM-DD) of the month containing `firstOfMonthDate` (any day of that month works). */
export function lastOfMonth(firstOfMonthDate: string): string {
  const d = new Date(`${firstOfMonth(firstOfMonthDate)}T00:00:00Z`);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0));
  return last.toISOString().slice(0, 10);
}

/** The one way a single date is shown: DD/MM/YYYY, from a YYYY-MM-DD date. */
export function formatDate(date: string): string {
  const [y, m, d] = date.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}

/** A day heading, e.g. "Friday, 27/11/2026". */
export function formatDateWithWeekday(date: string): string {
  const weekday = new Date(`${date.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-IN', {
    weekday: 'long',
    timeZone: 'UTC',
  });
  return `${weekday}, ${formatDate(date)}`;
}

/** A moment in India time, e.g. "27/11/2026, 10:30 am". */
export function formatDateTime(iso: string): string {
  const at = new Date(iso);
  const date = at.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  const time = at.toLocaleTimeString('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: 'numeric',
    minute: '2-digit',
  });
  return `${formatDate(date)}, ${time}`;
}
