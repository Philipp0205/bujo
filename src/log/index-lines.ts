import type { OcrLine } from "../scan/ocr-client.ts";

/** One line of the written index: what it is about and the page numbers as written ("12", "14-15", "20, 23"; "" when none). */
export type IndexLine = { topic: string; pages: string };

/** The longest topic of an index line, in characters. */
export const INDEX_TOPIC_MAX = 80;

/** The most lines one index page scan keeps. */
const INDEX_LINES_MAX = 80;

const TITLES: ReadonlySet<string> = new Set(["index", "inhalt", "inhaltsverzeichnis"]);
const DASH = /\s*[-\u2013\u2014]\s*/g;
const COMMA = /\s*[,&;]\s*/g;
const NUMBER = "\\d{1,3}(?:\\s*[-\\u2013\\u2014]\\s*\\d{1,3})?";
const TRAILING = new RegExp(`^(.+?)[\\s.:\\u2026_\\u00b7\\-\\u2013\\u2014]*(?<!\\d)(${NUMBER}(?:\\s*[,&;]\\s*${NUMBER})*)\\s*$`);

/** Page numbers in one shape: dashes become "-", lists are joined with ", ". */
export function normalizePages(text: string): string {
  return text.trim().replace(DASH, "-").replace(COMMA, ", ").replace(/\s+/g, " ");
}

/** Splits one written index line into its topic and the trailing page numbers. A line with no trailing number is all topic. Pure. */
export function parseIndexLine(text: string): IndexLine {
  const flat = text.replace(/\s+/g, " ").trim();
  const match = TRAILING.exec(flat);
  if (!match) return { topic: flat, pages: "" };
  return { topic: match[1]!.trim(), pages: normalizePages(match[2]!) };
}

/** True when the words are the title of an index page: Index or Inhalt, in any case, with an optional heading mark or colon. */
export function isIndexTitle(text: string): boolean {
  const flat = text.replace(/\s+/g, " ").trim().replace(/^#{1,6}\s*/, "").replace(/[:.]$/, "").trim();
  return TITLES.has(flat.toLowerCase());
}

/** The index lines of a scanned page, or null when its first line is not an index title. The title and empty lines are left out. */
export function indexLinesOf(lines: readonly Pick<OcrLine, "text">[]): IndexLine[] | null {
  const texts = lines.map((line) => line.text).filter((text) => text.trim() !== "");
  if (texts.length === 0 || !isIndexTitle(texts[0]!)) return null;
  return texts.slice(1, INDEX_LINES_MAX + 1).map(parseIndexLine).map((line) => ({ ...line, topic: line.topic.slice(0, INDEX_TOPIC_MAX) }));
}
