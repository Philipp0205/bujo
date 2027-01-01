import type { PageLine } from "./parse.ts";
import { parseHeaderDate } from "./header.ts";

/** A day title of a daily page: the day it names and the id of the OCR line it is. */
export type DayTitle = { date: string; id: string };

/** A day title with its position among the OCR lines. */
export type TitleAt = DayTitle & { index: number };

/**
 * Every symbol-less line that is nothing but a day title, in page order. A title with no year takes the year nearest to the first title
 * (the first one, nearest to `fallbackDate`). A line with a bullet is never a title, even when it holds a date.
 */
export function findDayTitles(lines: readonly PageLine[], fallbackDate: string): TitleAt[] {
  const found: TitleAt[] = [];
  lines.forEach((line, index) => {
    if (line.symbol !== "none") return;
    const date = parseHeaderDate(line.text, found[0]?.date ?? fallbackDate);
    if (date) found.push({ date, id: `l${index + 1}`, index });
  });
  return found;
}

/**
 * The day a line belongs to: that of the nearest title above it, else of the first title (lines above it are on the page's day).
 * `titleId` names the title only when it is a later one: the first title is the page's own day, so the lines of the first day read null.
 */
export function dayOfLine(titles: readonly TitleAt[], index: number): { date: string; titleId: string | null } | null {
  if (titles.length === 0) return null;
  const above = titles.filter((title) => title.index < index).at(-1);
  if (!above || above === titles[0]) return { date: titles[0].date, titleId: null };
  return { date: above.date, titleId: above.id };
}

/** The lines of a daily page with the page's own day set on the lines of the first day (it may be a day the person picked, not the title's). */
export function withMainDay<T extends { date?: string; titleId?: string | null }>(lines: readonly T[], date: string): T[] {
  return lines.map((line) => (line.titleId ? line : { ...line, date, titleId: null }));
}
