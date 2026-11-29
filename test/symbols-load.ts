import { readFileSync } from "node:fs";
import vm from "node:vm";

export type Stroke = { d: string; width: number };
export type Strokes = { viewBox: string; strokes: Stroke[] } | null;
export type Symbol = { id: string; kind: string; order: number; sprite: string; writable: boolean; scan: boolean; text?: string; draw: (pen: unknown) => unknown[] };
export type Lookup = { all(): Symbol[]; byKind(kind: string): Symbol | null; writable(): string[]; scanKinds(): string[] };
export type Model = {
  strokes: (type: string, seed: string) => Strokes;
  kindOf: (entry: { type: string; agent?: boolean }) => string;
  fieldsOf: (kind: string) => { type: string; agent?: boolean };
};
export type Page = {
  BujoPlugins: { registry: { setEnabled(id: string, on: boolean): void }; manifest: { problems(m: unknown): string[] } };
  BujoLog: { symbols: Lookup; ink: { bulletModel: Model }; clip: { format(entries: unknown[]): string } };
};

/** The real scripts in a page-like sandbox: the plugin core, the bullets plugin, and the log files that read the symbols. */
export function loadSymbols(): Page {
  const data = new Map<string, string>();
  const localStorage = {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
  const window = { localStorage };
  const context = vm.createContext({ window, JSON, Object, Array, String, Math, Error });
  const files = [
    "plugins/copy", "plugins/manifest", "plugins/storage", "plugins/registry", "plugins/first-party/bullets",
    "log/copy", "log/days", "log/symbols", "log/scan/scribble", "log/ink/bullet-model", "log/clip",
  ];
  for (const file of files) vm.runInContext(readFileSync(new URL(`../public/js/${file}.js`, import.meta.url), "utf8"), context);
  return window as unknown as Page;
}
