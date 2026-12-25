import type { PaperKind } from "../paper-pages.ts";
import type { PageKind, Slot } from "./types.ts";

/** The physical page of a month log that holds its tasks: the calendar page of a month is page 1, so the two pages never share a place. */
export const MONTH_TASK_PAGE = 2;

/** What a review's notebook page number belongs to: a day's physical page, a month log page, or a future log. */
export type PaperPlace = { kind: PaperKind; ref: string; page: number };

/** What paperPlace reads of a review: the kind, the day of a daily page, the month of a monthly one, the physical page, the days of the other day titles. */
export type PlaceInput = { kind: PageKind; date: string | null; month: string | null; page: number; dates?: readonly string[] };

/**
 * Where the notebook page number of a review is kept (the same place the client files the page photo under, see keep.js): a day's
 * physical page, a month's calendar (page 1) or tasks (page 2), or a future log under its earliest month. Null when no place can be told.
 */
export function paperPlace(review: PlaceInput, slots: ReadonlyArray<Slot | null>, fallbackDate: string): PaperPlace | null {
  if (review.kind === "daily") return { kind: "day", ref: review.date ?? fallbackDate, page: review.page };
  if (review.kind === "calendar" || review.kind === "month-task") {
    return review.month ? { kind: "month", ref: review.month, page: review.kind === "calendar" ? 1 : MONTH_TASK_PAGE } : null;
  }
  const months = slots.flatMap((slot) => (slot ? [slot.date.slice(0, 7)] : [])).sort();
  return months.length > 0 ? { kind: "future", ref: months[0], page: 1 } : null;
}

/**
 * Every place the number of a review is kept. A daily page holds one physical page that may carry several days (a day title each),
 * so every day of the page (the first, the other titles, the days of the lines) gets the same number. Any other kind has one place.
 */
export function paperPlaces(review: PlaceInput, slots: ReadonlyArray<Slot | null>, fallbackDate: string): PaperPlace[] {
  const first = paperPlace(review, slots, fallbackDate);
  if (!first || review.kind !== "daily") return first ? [first] : [];
  const days = new Set([first.ref, ...(review.dates ?? []), ...slots.flatMap((slot) => (slot ? [slot.date] : []))]);
  return [...days].sort().map((ref) => ({ ...first, ref }));
}
