import { isCalendarDate } from "../app-kit/time.ts";

/** What the page scans share: the time zone a scan day is read in, and the reading of a date line. */

export const TIME_ZONE = "Europe/Berlin";

export const OCR_DIGITS: Record<string, string> = { O: "0", o: "0", Q: "0", I: "1", l: "1", "|": "1", S: "5", B: "8" };

/**
 * A day from a date line: dd.mm.yyyy or dd.mm.yy, with OCR noise tolerated (O for 0, l for 1, commas,
 * dashes or spaces for dots). Returns YYYY-MM-DD, or null when the text is no real date.
 */
export function parseDateLine(text: string): string | null {
  const cleaned = text
    .trim()
    .replace(/[OoQIl|SB]/g, (ch) => OCR_DIGITS[ch] ?? ch);
  // Try every start position: a stray digit before the date ("Do" read as "D0") must not hide it.
  const pattern = /(?<!\d)(\d{1,2})\s*[.,:;/\-\s]\s*(\d{1,2})\s*[.,:;/\-\s]\s*(\d{4}|\d{2})(?!\d)/y;
  for (let start = 0; start < cleaned.length; start++) {
    pattern.lastIndex = start;
    const match = pattern.exec(cleaned);
    if (!match) continue;
    const day = match[1].padStart(2, "0");
    const month = match[2].padStart(2, "0");
    const year = match[3].length === 2 ? `20${match[3]}` : match[3];
    const iso = `${year}-${month}-${day}`;
    if (isCalendarDate(iso)) return iso;
  }
  return null;
}
