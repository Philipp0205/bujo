import { isCalendarDate } from "../../app-kit/time.ts";
import { OCR_DIGITS, parseDateLine } from "../../scan/draft.ts";

/** "Friday 20.11", "20.11." or "20.11": an optional weekday word, then day and month, and nothing else on the line. */
const SHORT_DATE = /^\s*(?:[A-Za-z\u00c4\u00d6\u00dc\u00e4\u00f6\u00fc\u00df]{2,12}\.?,?\s*)?([\dOoQIl|SB]{1,2})\s*[.,]\s*([\dOoQIl|SB]{1,2})\s*\.?\s*$/;

const digits = (text: string): string => text.replace(/[OoQIl|SB]/g, (ch) => OCR_DIGITS[ch] ?? ch);

/** A day and month with no year, completed with the year of `fallbackDate`. Null when it is not a real day. */
function parseShortDate(text: string, fallbackDate: string): string | null {
  const match = SHORT_DATE.exec(text);
  if (!match) return null;
  const day = digits(match[1]).padStart(2, "0");
  const month = digits(match[2]).padStart(2, "0");
  const iso = `${fallbackDate.slice(0, 4)}-${month}-${day}`;
  return isCalendarDate(iso) ? iso : null;
}

/**
 * The day a page header line names, as YYYY-MM-DD, or null when the line is no date.
 * Full dates reuse the backlog scan's parser (20.11.2026, OCR noise tolerated). A date without a year takes the
 * year of `fallbackDate`. A year far from `fallbackDate` is distrusted (see nearestYear).
 */
export function parseHeaderDate(text: string, fallbackDate: string): string | null {
  const full = parseDateLine(text);
  if (full !== null) return nearestYear(full, fallbackDate);
  return parseShortDate(text, fallbackDate);
}

/** A header year more than this many days from the fallback day is read as a misread year. */
const FAR_YEAR_DAYS = 180;

const dayNumber = (iso: string): number => Date.parse(`${iso}T00:00:00Z`) / 86_400_000;

/**
 * A handwritten year is easy to misread (15.11.25 on a page of 2026). When the day lies far from `fallbackDate`, keep its day and
 * month and take the year that puts it nearest to `fallbackDate`. A person can still pick any older day in the review.
 */
function nearestYear(iso: string, fallbackDate: string): string {
  const gap = (candidate: string): number => Math.abs(dayNumber(candidate) - dayNumber(fallbackDate));
  if (gap(iso) <= FAR_YEAR_DAYS) return iso;
  const base = Number(fallbackDate.slice(0, 4));
  const options = [base - 1, base, base + 1].map((year) => `${year}${iso.slice(4)}`).filter(isCalendarDate);
  return options.reduce((best, candidate) => (gap(candidate) < gap(best) ? candidate : best), iso);
}
