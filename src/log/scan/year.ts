import { isCalendarDate } from "../../app-kit/time.ts";

const dayNumber = (iso: string): number => Date.parse(`${iso}T00:00:00Z`) / 86_400_000;

/** Days between two YYYY-MM-DD dates, always positive. */
export const daysApart = (a: string, b: string): number => Math.abs(dayNumber(a) - dayNumber(b));

/**
 * The real day with this day and month in the year nearest to `reference` (YYYY-MM-DD), or null when no such day exists.
 * A yearless date more than about 6 months ahead of the reference is last year's, one more than 6 months back is next year's.
 * Shared by every reader of a date written without a year, so none of them guesses from the current calendar year.
 */
export function yearlessDate(month: number, day: number, reference: string): string | null {
  const base = Number(reference.slice(0, 4));
  const pad = (value: number): string => String(value).padStart(2, "0");
  const options = [base - 1, base, base + 1].map((year) => `${year}-${pad(month)}-${pad(day)}`).filter(isCalendarDate);
  if (options.length === 0) return null;
  return options.reduce((best, candidate) => (daysApart(candidate, reference) < daysApart(best, reference) ? candidate : best));
}

/** The same day and month as `iso` in the year nearest to `reference`. */
export function nearestYearOf(iso: string, reference: string): string {
  return yearlessDate(Number(iso.slice(5, 7)), Number(iso.slice(8, 10)), reference) ?? iso;
}

/** The year whose month is closest to `reference`: a page of May scanned in November is May of this year, December scanned in January is last year's. */
export function nearestMonthYear(month: number, reference: string): number {
  return Number((yearlessDate(month, 1, reference) ?? reference).slice(0, 4));
}
