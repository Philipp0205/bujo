import { HttpError } from "../app-kit/http.ts";

/** A migration plan row of the format: the entry and where it goes. */
export type PlanRow = { entryId: string; kind: "day" | "month" | "collection"; date?: string; month?: string; log?: "monthly" | "future"; collectionId?: string };

/** The longest plans value the server reads. A URL has a limit, so the phone sends compact rows. */
export const PLANS_MAX_CHARS = 12000;
const MAX_ROWS = 1000;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MONTH = /^\d{4}-\d{2}$/;

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const text = (value: unknown, max = 100): value is string => typeof value === "string" && value !== "" && value.length <= max;

/** One plan row with only the documented keys, or null when it is not a usable plan. */
function cleanRow(value: unknown): PlanRow | null {
  if (!isObject(value) || !text(value.entryId)) return null;
  const entryId = value.entryId;
  if (value.kind === "day" && text(value.date, 10) && DAY.test(value.date)) return { entryId, kind: "day", date: value.date };
  if (value.kind === "collection" && text(value.collectionId)) return { entryId, kind: "collection", collectionId: value.collectionId };
  if (value.kind === "month" && text(value.month, 7) && MONTH.test(value.month) && (value.log === "monthly" || value.log === "future")) {
    return { entryId, kind: "month", month: value.month, log: value.log };
  }
  return null;
}

/** Reads the plans value of the request: a JSON list of plan rows. Rows that are not plans are dropped, a value that is not a list is a 400. */
export function parsePlans(raw: string | null): PlanRow[] {
  if (raw === null || raw === "") return [];
  if (raw.length > PLANS_MAX_CHARS) throw new HttpError(400, "plans is too long");
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new HttpError(400, "plans must be a JSON list");
  }
  if (!Array.isArray(parsed)) throw new HttpError(400, "plans must be a JSON list");
  if (parsed.length > MAX_ROWS) throw new HttpError(400, "plans has too many rows");
  return parsed.map(cleanRow).filter((row): row is PlanRow => row !== null);
}
