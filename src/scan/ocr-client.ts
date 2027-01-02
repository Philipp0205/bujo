import { HttpError } from "../app-kit/http.ts";
import { asPageNumber } from "../log/paper-pages.ts";

/**
 * Client for the OCR service (ocr/): POST /ocr with the raw image, JSON back.
 * The photo is held as a Buffer for the length of the call and never written anywhere.
 * Errors are HttpErrors with a message that is safe to show: 503 when no service is configured,
 * 502 when it fails or does not answer (a missing or failed LLM read is a 503 or 502 from the service), 413 and 422 when it refuses the image itself.
 * The service has no local fallback: its `category` goes to the log, and the app shows its own friendly sentence.
 */

export const OCR_TIMEOUT_MS = 60_000;

export type OcrSymbol = "•" | "^" | "x" | ">" | "<" | "○" | "–" | "~" | "none";
export const OCR_SYMBOLS: readonly OcrSymbol[] = ["•", "^", "x", ">", "<", "○", "–", "~", "none"];

export type OcrLine = {
  symbol: OcrSymbol;
  text: string;
  confidence: number;
  /** [x, y, w, h] in pixels of the uploaded image. */
  bbox: [number, number, number, number];
  engine: string;
  /** 1 when the line is written indented under the line above it (a child), else 0. Optional: an answer without it is still valid. Anything not 1 counts as 0. */
  indent?: number;
};

export type OcrResult = {
  lines: OcrLine[];
  width: number;
  height: number;
  ms: number;
  /** What the LLM engine says the page is (daily, future, calendar or month-task), when it said. Only a hint: the log scan checks it. */
  kind?: string;
  /** The year (YYYY) or month (YYYY-MM) the LLM read from the page header, when it read one. */
  period?: string;
  /** The notebook page number the LLM read (integer 1..9999). Optional: an answer without it is valid; anything else is null. */
  pageNumber?: number | null;
};

/** Reads one page photo. The Buffer is not kept. */
export type OcrClient = (image: Buffer, contentType: string) => Promise<OcrResult>;

export type OcrClientOptions = {
  timeoutMs?: number;
  /** For tests. Default global fetch. */
  fetch?: typeof fetch;
  /** OCR_TOKEN: sent as a bearer token when non-blank. Server side only, never passed to the browser. */
  token?: string;
};

function isOcrLine(value: unknown): value is OcrLine {
  if (!value || typeof value !== "object") return false;
  const line = value as Record<string, unknown>;
  return (
    typeof line.symbol === "string" &&
    (OCR_SYMBOLS as readonly string[]).includes(line.symbol) &&
    typeof line.text === "string" &&
    typeof line.confidence === "number" &&
    typeof line.engine === "string" &&
    Array.isArray(line.bbox) &&
    line.bbox.length === 4 &&
    line.bbox.every((n) => typeof n === "number")
  );
}

/** Keeps indent only when it is exactly 1: a missing, odd or any other value is 0 (no key). */
function tidyIndent(line: OcrLine): OcrLine {
  const { indent, ...rest } = line;
  return indent === 1 ? { ...rest, indent: 1 } : rest;
}

/** Struck-through lines (symbol "~") are not scanned: they leave the answer here, so no review, plan or import ever sees them. */
function unstruck(lines: OcrLine[]): OcrLine[] {
  return lines.filter((line) => line.symbol !== "~");
}

function parseResult(json: unknown): OcrResult {
  const body = json as Record<string, unknown> | null;
  if (!body || typeof body !== "object" || !Array.isArray(body.lines) || !body.lines.every(isOcrLine)) {
    throw new HttpError(502, "The OCR service sent an answer bujo could not read.");
  }
  return {
    lines: unstruck(body.lines as OcrLine[]).map(tidyIndent),
    width: typeof body.width === "number" ? body.width : 0,
    height: typeof body.height === "number" ? body.height : 0,
    ms: typeof body.ms === "number" ? body.ms : 0,
    ...(typeof body.kind === "string" ? { kind: body.kind } : {}),
    ...(typeof body.period === "string" ? { period: body.period } : {}),
    pageNumber: asPageNumber(body.pageNumber),
  };
}

/** The short `category` of an OCR error body ("not configured", "timeout", "http 401", ...), for the log only. Never shown to the person. */
async function failureCategory(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { category?: unknown };
    return typeof body.category === "string" ? body.category.slice(0, 40) : "";
  } catch {
    return "";
  }
}

/** `url` is OCR_URL, for example http://localhost:8090. Unset or empty means every call is a 503. */
export function createOcrClient(url: string | undefined, options: OcrClientOptions = {}): OcrClient {
  const base = (url ?? "").trim().replace(/\/+$/, "");
  const timeoutMs = options.timeoutMs ?? OCR_TIMEOUT_MS;
  const doFetch = options.fetch ?? fetch;
  const token = (options.token ?? "").trim();
  const headers = (contentType: string): Record<string, string> => ({
    "content-type": contentType,
    accept: "application/json",
    ...(token ? { authorization: `Bearer ${token}` } : {}),
  });

  return async (image, contentType) => {
    if (!base) throw new HttpError(503, "Scanning is not set up: OCR_URL is not configured.");
    let response: Response;
    try {
      response = await doFetch(`${base}/ocr`, {
        method: "POST",
        headers: headers(contentType),
        body: new Uint8Array(image),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      const timedOut = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
      // The message names the failure kind only. It never holds the URL.
      console.error("ocr failed:", error instanceof Error ? error.name : "error");
      throw new HttpError(
        502,
        timedOut ? "The OCR service took too long to answer. Try again." : "The OCR service did not answer. Try again in a moment.",
      );
    }
    if (response.status === 413) throw new HttpError(413, "The OCR service says the photo is too large.");
    if (response.status === 415 || response.status === 400) {
      await response.arrayBuffer().catch(() => undefined);
      throw new HttpError(422, "The OCR service could not read this photo. Try a JPEG or PNG.");
    }
    if (!response.ok) {
      console.error("ocr failed: status", response.status, await failureCategory(response));
      throw new HttpError(502, "The OCR service failed. Try again in a moment.");
    }
    let json: unknown;
    try {
      json = await response.json();
    } catch {
      throw new HttpError(502, "The OCR service sent an answer bujo could not read.");
    }
    return parseResult(json);
  };
}
