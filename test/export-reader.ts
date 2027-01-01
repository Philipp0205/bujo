/**
 * A reader for a bujo export ZIP that follows the rules of the Obsidian import plugin (zip.ts, validate.ts, load.ts of its import code):
 * stored and deflate entries only, no ZIP64, no encryption, CRC and size checks, then the header and list checks of bujo-export.json.
 * Used by the export tests to prove the endpoint's ZIP parses the way the plugin parses it.
 */

export class ReadError extends Error {}

type Central = { name: string; flags: number; method: number; crc: number; compressed: number; size: number; offset: number };

export type Archive = { names: string[]; has(name: string): boolean; read(name: string): Promise<Uint8Array> };

let table: Uint32Array | null = null;

/** CRC32 of the bytes, as ZIP uses it. */
export function crc32(data: Uint8Array): number {
  if (!table) {
    table = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) crc = table[(crc ^ data[i]!) & 0xff]! ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function findEnd(view: DataView): number {
  const min = Math.max(0, view.byteLength - 22 - 0xffff);
  for (let i = view.byteLength - 22; i >= min; i--) if (view.getUint32(i, true) === 0x06054b50) return i;
  throw new ReadError("not a zip");
}

function readDirectory(bytes: Uint8Array): Central[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 22) throw new ReadError("not a zip");
  const end = findEnd(view);
  const count = view.getUint16(end + 10, true);
  const start = view.getUint32(end + 16, true);
  if (count === 0xffff || start === 0xffffffff) throw new ReadError("zip64");
  const decoder = new TextDecoder();
  const entries: Central[] = [];
  let at = start;
  for (let i = 0; i < count; i++) {
    if (at + 46 > bytes.length || view.getUint32(at, true) !== 0x02014b50) throw new ReadError("damaged central directory");
    const nameLen = view.getUint16(at + 28, true);
    entries.push({
      name: decoder.decode(bytes.subarray(at + 46, at + 46 + nameLen)),
      flags: view.getUint16(at + 8, true),
      method: view.getUint16(at + 10, true),
      crc: view.getUint32(at + 16, true),
      compressed: view.getUint32(at + 20, true),
      size: view.getUint32(at + 24, true),
      offset: view.getUint32(at + 42, true),
    });
    at += 46 + nameLen + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  return entries;
}

async function inflate(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([new Uint8Array(data)]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function readEntry(bytes: Uint8Array, e: Central): Promise<Uint8Array> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (e.flags & 1) throw new ReadError(`encrypted ${e.name}`);
  if (e.method !== 0 && e.method !== 8) throw new ReadError(`method ${e.method} of ${e.name}`);
  if (e.offset + 30 > bytes.length || view.getUint32(e.offset, true) !== 0x04034b50) throw new ReadError(`damaged ${e.name}`);
  const from = e.offset + 30 + view.getUint16(e.offset + 26, true) + view.getUint16(e.offset + 28, true);
  const raw = bytes.subarray(from, from + e.compressed);
  if (raw.length !== e.compressed) throw new ReadError(`damaged ${e.name}`);
  const data = e.method === 0 ? raw : await inflate(raw);
  if (data.length !== e.size || crc32(data) !== e.crc) throw new ReadError(`damaged ${e.name}`);
  return data;
}

/** Opens a ZIP held in memory. Entries are unpacked only when read. */
export async function readZip(bytes: Uint8Array): Promise<Archive> {
  const entries = readDirectory(bytes).filter((e) => !e.name.endsWith("/"));
  for (const e of entries) if (e.flags & 1) throw new ReadError(`encrypted ${e.name}`);
  const byName = new Map(entries.map((e) => [e.name, e]));
  return {
    names: entries.map((e) => e.name),
    has: (name) => byName.has(name),
    read: async (name) => {
      const e = byName.get(name);
      if (!e) throw new ReadError(`no entry ${name}`);
      return readEntry(bytes, e);
    },
  };
}

const REQUIRED = ["notebooks", "entries", "entryTags", "entryTraces", "collections", "collectionPages", "paperPages", "pagePhotos", "indexEntries"] as const;
const OPTIONAL = ["capture", "migrationPlans"] as const;
const WITH_ID = ["notebooks", "entries", "entryTraces", "collections", "pagePhotos", "indexEntries"];

export type Json = Record<string, unknown>;
export type ExportJson = Json & { exportedAt: string } & Record<(typeof REQUIRED)[number] | (typeof OPTIONAL)[number], Json[]>;

const isObject = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);

function checkRows(name: string, rows: unknown[]): void {
  rows.forEach((row, i) => {
    const bad = !isObject(row) || (WITH_ID.includes(name) && (row.id === undefined || row.id === null || row.id === ""));
    if (bad) throw new ReadError(`bad row ${name}[${i}]`);
  });
}

/** Parses and validates the text of bujo-export.json with the plugin's rules. */
export function parseExport(text: string): ExportJson {
  const json = JSON.parse(text) as unknown;
  if (!isObject(json) || json.format !== "bujo-export") throw new ReadError("not a bujo export");
  if (json.version !== 1) throw new ReadError(`version ${String(json.version)}`);
  for (const name of REQUIRED) {
    if (json[name] === undefined) throw new ReadError(`missing list ${name}`);
    if (!Array.isArray(json[name])) throw new ReadError(`${name} is not a list`);
    checkRows(name, json[name] as unknown[]);
  }
  for (const name of OPTIONAL) {
    if (json[name] === undefined || json[name] === null) json[name] = [];
    if (!Array.isArray(json[name])) throw new ReadError(`${name} is not a list`);
    checkRows(name, json[name] as unknown[]);
  }
  return { ...json, exportedAt: typeof json.exportedAt === "string" ? json.exportedAt : "" } as ExportJson;
}

/** Reads a ZIP and returns the validated data with the archive for photo reads. */
export async function loadExport(bytes: Uint8Array): Promise<{ data: ExportJson; archive: Archive }> {
  const archive = await readZip(bytes);
  if (!archive.has("bujo-export.json")) throw new ReadError("no bujo-export.json");
  const text = new TextDecoder().decode(await archive.read("bujo-export.json"));
  return { data: parseExport(text), archive };
}
