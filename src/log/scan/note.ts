import type { OcrLine } from "../../scan/ocr-client.ts";
import { parseHeaderDate } from "./header.ts";

/** What a free-note scan suggests. Nothing is stored: the review edits it and the save goes through /api/entries. */
export type NoteSuggestion = {
  /** The first line without its heading marker, or "" when the page has no usable line. The screen words the fallback. */
  title: string;
  /** The day the note starts on: a clean header date of the page, else the day open in the log. */
  date: string;
  /** True when the date came from the page. */
  dateFromPage: boolean;
  /** The transcribed page as markdown. Empty when no line was read. */
  body: string;
};

const HEADING_MARKER = /^#{1,6}(?:\s+|$)/;

/** A title from one line of text: the leading markdown heading marker is stripped, spaces are tidied. The length is not capped. */
export function noteTitle(text: string): string {
  const flat = text.replace(/\s+/g, " ").trim().replace(HEADING_MARKER, "").trim();
  return flat;
}

/** One OCR line as a markdown line. A bullet becomes a list item, an x a ticked one, a plain line stays plain. */
function toMarkdownLine(line: OcrLine): string {
  const text = line.text.trim();
  if (text === "") return "";
  if (line.symbol === "none") return text;
  return line.symbol === "x" ? `- [x] ${text}` : `- ${text}`;
}

/** Joins OCR lines into markdown, one line each. Lines with no text are left out. */
export function linesToMarkdown(lines: readonly OcrLine[]): string {
  return lines.map(toMarkdownLine).filter((text) => text !== "").join("\n");
}

/** The index of the first line with text, or -1. */
function firstTextIndex(lines: readonly OcrLine[]): number {
  return lines.findIndex((line) => line.text.trim() !== "");
}

/** The date of a page header when the first line with text is nothing but a date, with that line's index. */
function headerOf(lines: readonly OcrLine[], fallbackDate: string): { date: string; index: number } | null {
  const index = firstTextIndex(lines);
  if (index < 0 || lines[index].symbol !== "none") return null;
  const date = parseHeaderDate(lines[index].text, fallbackDate);
  return date ? { date, index } : null;
}

/** A comparison key for title matching: marker, case and spacing do not count. */
function titleKey(text: string): string {
  return noteTitle(text).toLowerCase();
}

/** How many opening lines spell out the title (one line, or a wrapped title over several), or 0. */
function titleSpan(title: string, lines: readonly OcrLine[]): number {
  const want = titleKey(title);
  if (want === "") return 0;
  let got = "";
  for (let count = 1; count <= lines.length; count++) {
    got = `${got} ${lines[count - 1].text}`.trim();
    if (titleKey(got) === want) return count;
    if (!want.startsWith(titleKey(got))) return 0;
  }
  return 0;
}

/** Drops the lines at the very start that only repeat the title, again and again, so the title is not also the body's first line. Pure. */
export function stripTitle(title: string, lines: readonly OcrLine[]): OcrLine[] {
  let rest = lines.filter((line) => line.text.trim() !== "");
  for (let span = titleSpan(title, rest); span > 0; span = titleSpan(title, rest)) rest = rest.slice(span);
  return rest;
}

/** Builds the suggestion for a free-note page. A date header is the note's day and is not part of the text, and the title is kept out of the body. Pure. */
export function suggestNote(lines: readonly OcrLine[], fallbackDate: string): NoteSuggestion {
  const header = headerOf(lines, fallbackDate);
  const content = lines.filter((_, index) => index !== header?.index);
  const first = content[firstTextIndex(content)];
  const title = first ? noteTitle(first.text) : "";
  return {
    title,
    date: header?.date ?? fallbackDate,
    dateFromPage: header !== null,
    body: linesToMarkdown(stripTitle(title, content)),
  };
}
