import { readFileSync } from "node:fs";
import vm from "node:vm";

export type Stroke = { d: string; width: number };
export type Strokes = { viewBox: string; strokes: Stroke[] } | null;
export type Symbol = { kind: string; order: number; sprite: string; writable: boolean; scan: boolean; text?: string; draw: (pen: unknown) => unknown[] };
export type Lookup = { all(): Symbol[]; byKind(kind: string): Symbol | null; writable(): string[]; scanKinds(): string[] };
export type Model = {
  strokes: (type: string, seed: string) => Strokes;
  kindOf: (entry: { type: string; agent?: boolean }) => string;
  fieldsOf: (kind: string) => { type: string; agent?: boolean };
};
export type Page = {
  BujoLog: { symbols: Lookup; ink: { bulletModel: Model }; clip: { format(entries: unknown[]): string } };
};

/** The real scripts in a page-like sandbox: the symbols and the log files that read them. */
export function loadSymbols(): Page {
  const window = {};
  const context = vm.createContext({ window, JSON, Object, Array, String, Math, Error });
  const files = ["log/copy", "log/days", "log/symbols", "log/scan/scribble", "log/ink/bullet-model", "log/clip"];
  for (const file of files) vm.runInContext(readFileSync(new URL(`../public/js/${file}.js`, import.meta.url), "utf8"), context);
  return window as unknown as Page;
}
