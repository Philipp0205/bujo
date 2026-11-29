import type { ParsedPage, PageLine } from "../log/scan/parse.ts";
import { PAGE_KINDS, type PageKind } from "../log/scan/types.ts";
import type { EntryType } from "../log/types.ts";
import type { OcrSymbol } from "../scan/ocr-client.ts";
import { pluginErrors } from "./strings.ts";

/** What an entry type becomes in Nextcloud: a VTODO or a VEVENT. */
export type SyncKind = "todo" | "event";

/** Reads one page kind: the OCR lines in, the parsed page out. */
export type ScanParser = {
  kind: PageKind;
  parse(lines: readonly PageLine[], fallbackDate: string, period: string | null): ParsedPage;
};

/** The entry type a scan bullet stands for. */
export type SymbolType = { symbol: OcrSymbol; type: EntryType };

/** The calendar object an entry type is written as. A type with no item stays local. */
export type SyncKindItem = { type: EntryType; kind: SyncKind };

/**
 * A server plugin. Every server plugin is core for now: the server has no per-user switch yet, so none can be turned off.
 */
export type ServerPlugin = {
  id: string;
  name: string;
  core: true;
  contributes: { scanParsers?: ScanParser[]; symbols?: SymbolType[]; syncKinds?: SyncKindItem[] };
};

/** The lookups the server asks of its plugins. */
export type ServerRegistry = {
  plugins: readonly ServerPlugin[];
  parserFor(kind: PageKind): ScanParser | null;
  parserKinds(): PageKind[];
  symbolTypes(): SymbolType[];
  syncKindOf(type: EntryType): SyncKind | null;
};

const SYMBOLS: readonly string[] = ["•", "^", "x", ">", "<", "○", "–", "~", "none"];
const ENTRY_TYPE_NAMES: readonly string[] = ["task", "note", "event", "done", "migrated", "scheduled", "dropped"];

/** Throws when a contribution item is the wrong shape. */
function checkItems(plugin: ServerPlugin): void {
  const { scanParsers = [], symbols = [], syncKinds = [] } = plugin.contributes;
  for (const item of scanParsers) {
    if (!(PAGE_KINDS as readonly string[]).includes(item.kind) || typeof item.parse !== "function") throw new Error(pluginErrors.badParser(plugin.id));
  }
  for (const item of symbols) {
    if (!SYMBOLS.includes(item.symbol) || !ENTRY_TYPE_NAMES.includes(item.type)) throw new Error(pluginErrors.badSymbol(plugin.id));
  }
  for (const item of syncKinds) {
    if (!ENTRY_TYPE_NAMES.includes(item.type) || (item.kind !== "todo" && item.kind !== "event")) throw new Error(pluginErrors.badSyncKind(plugin.id));
  }
}

/** Throws when the id is empty or the plugin is not marked core. */
function checkPlugin(plugin: ServerPlugin, seen: Set<string>): void {
  if (typeof plugin.id !== "string" || plugin.id === "" || typeof plugin.name !== "string" || plugin.name === "") throw new Error(pluginErrors.badId);
  if (plugin.core !== true) throw new Error(pluginErrors.notCore(plugin.id));
  if (seen.has(plugin.id)) throw new Error(pluginErrors.duplicateId(plugin.id));
  seen.add(plugin.id);
  checkItems(plugin);
}

/** Collects one contribution kind by its key and throws on a second item with the same key. */
function collect<T>(plugins: readonly ServerPlugin[], pick: (p: ServerPlugin) => T[] | undefined, key: (item: T) => string, what: string): Map<string, T> {
  const map = new Map<string, T>();
  for (const plugin of plugins) {
    for (const item of pick(plugin) ?? []) {
      if (map.has(key(item))) throw new Error(pluginErrors.duplicate(what, key(item)));
      map.set(key(item), item);
    }
  }
  return map;
}

/** Builds the registry from a static list and checks it once: ids, shapes and duplicate kinds or symbols throw. */
export function buildRegistry(plugins: readonly ServerPlugin[]): ServerRegistry {
  const seen = new Set<string>();
  for (const plugin of plugins) checkPlugin(plugin, seen);
  const parsers = collect(plugins, (p) => p.contributes.scanParsers, (item) => item.kind, "scan parser");
  const symbols = collect(plugins, (p) => p.contributes.symbols, (item) => item.symbol, "symbol");
  const syncKinds = collect(plugins, (p) => p.contributes.syncKinds, (item) => item.type, "sync kind");
  return {
    plugins,
    parserFor: (kind) => parsers.get(kind) ?? null,
    parserKinds: () => [...parsers.keys()] as PageKind[],
    symbolTypes: () => [...symbols.values()],
    syncKindOf: (type) => syncKinds.get(type)?.kind ?? null,
  };
}
