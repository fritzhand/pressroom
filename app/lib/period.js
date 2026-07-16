/* Pressroom period helpers — shared by the SPA and the Firebase adapter.
   Runtime-agnostic ESM (no DOM). Periods: weekly cadence uses ISO weeks
   ("2026-W29"), monthly cadence uses months ("2026-07"). */

export const WEEK_RE = /^\d{4}-W\d{2}$/;
export const MONTH_RE = /^\d{4}-\d{2}$/;

/* ISO week → the month of that week's Thursday (ISO 8601: a week belongs to
   the year — and here, month — of its Thursday). "2026-W29" → "2026-07".
   Non-week input returns '' so callers can fall through. */
export function weekMonth(week) {
  const m = String(week || '').match(/^(\d{4})-W(\d{2})$/);
  if (!m) return '';
  const jan4 = new Date(Date.UTC(+m[1], 0, 4));
  const thu = new Date(jan4.getTime() + ((+m[2] - 1) * 7 - ((jan4.getUTCDay() + 6) % 7) + 3) * 86400000);
  return thu.toISOString().slice(0, 7);
}

/* A period (week or month string) → its month, for compile grouping. */
export function periodMonth(period) {
  const p = String(period || '');
  if (MONTH_RE.test(p)) return p;
  return weekMonth(p);
}

/* Current ISO week for a Date, e.g. "2026-W29". */
export function isoWeekOf(date) {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

/* Default period for a cadence: ISO week when weekly, YYYY-MM when monthly. */
export function currentPeriod(cadence, now = new Date()) {
  if (cadence === 'monthly') return now.toISOString().slice(0, 7);
  return isoWeekOf(now);
}

/* How many ISO weeks a year has: 53 iff the year starts or ends on a
   Thursday (standard ISO-8601 long-year rule), else 52. */
export function isoWeeksInYear(year) {
  const dow = (y) => (y + Math.floor(y / 4) - Math.floor(y / 100) + Math.floor(y / 400)) % 7;
  return dow(year) === 4 || dow(year - 1) === 3 ? 53 : 52;
}

/* Validate a period string against the cadence. Range-checked: weeks must
   be W01..W52/53 (per year), months 01..12 — a transposed digit like
   2026-W92 would otherwise file a log no compile month ever finds. */
export function validPeriod(cadence, period) {
  const p = String(period || '');
  if (cadence === 'monthly') {
    const m = /^\d{4}-(\d{2})$/.exec(p);
    return !!m && +m[1] >= 1 && +m[1] <= 12;
  }
  const w = /^(\d{4})-W(\d{2})$/.exec(p);
  return !!w && +w[2] >= 1 && +w[2] <= isoWeeksInYear(+w[1]);
}

export const slug = (s) => String(s || '').toLowerCase().trim()
  .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
