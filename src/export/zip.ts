import zlib from "node:zlib";

/** One file of the archive: its path and bytes. Text and already compressed files (JPEG) pick their method by `deflate`. */
export type ZipFile = { name: string; data: Buffer; deflate: boolean };

const U16_MAX = 0xffff;
const U32_MAX = 0xffffffff;
/** 1 Jan 1980, 00:00 in DOS date and time: every file carries the same fixed stamp, so the same data gives the same bytes. */
const DOS_TIME = 0;
const DOS_DATE = (0 << 9) | (1 << 5) | 1;
/** General purpose flag bit 11: the file name is UTF-8. */
const FLAG_UTF8 = 0x0800;

type Packed = { file: ZipFile; name: Buffer; method: number; body: Buffer; crc: number; offset: number };

/** A stored or deflate copy of the file, whichever the file asks for and is smaller. */
function pack(file: ZipFile, offset: number): Packed {
  const deflated = file.deflate ? zlib.deflateRawSync(file.data) : null;
  const useDeflate = !!deflated && deflated.length < file.data.length;
  return { file, name: Buffer.from(file.name, "utf8"), method: useDeflate ? 8 : 0, body: useDeflate ? deflated : file.data, crc: zlib.crc32(file.data), offset };
}

/** The local header that comes before a file's bytes. */
function localHeader(p: Packed): Buffer {
  const header = Buffer.alloc(30);
  header.writeUInt32LE(0x04034b50, 0);
  header.writeUInt16LE(20, 4);
  header.writeUInt16LE(FLAG_UTF8, 6);
  header.writeUInt16LE(p.method, 8);
  header.writeUInt16LE(DOS_TIME, 10);
  header.writeUInt16LE(DOS_DATE, 12);
  header.writeUInt32LE(p.crc, 14);
  header.writeUInt32LE(p.body.length, 18);
  header.writeUInt32LE(p.file.data.length, 22);
  header.writeUInt16LE(p.name.length, 26);
  return Buffer.concat([header, p.name]);
}

/** The central directory record of a file. */
function centralRecord(p: Packed): Buffer {
  const record = Buffer.alloc(46);
  record.writeUInt32LE(0x02014b50, 0);
  record.writeUInt16LE(20, 4);
  record.writeUInt16LE(20, 6);
  record.writeUInt16LE(FLAG_UTF8, 8);
  record.writeUInt16LE(p.method, 10);
  record.writeUInt16LE(DOS_TIME, 12);
  record.writeUInt16LE(DOS_DATE, 14);
  record.writeUInt32LE(p.crc, 16);
  record.writeUInt32LE(p.body.length, 20);
  record.writeUInt32LE(p.file.data.length, 24);
  record.writeUInt16LE(p.name.length, 28);
  record.writeUInt32LE(p.offset, 42);
  return Buffer.concat([record, p.name]);
}

/** The end-of-central-directory record. */
function endRecord(count: number, size: number, offset: number): Buffer {
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(count, 8);
  end.writeUInt16LE(count, 10);
  end.writeUInt32LE(size, 12);
  end.writeUInt32LE(offset, 16);
  return end;
}

/** Builds a ZIP in memory from stored and deflate entries. No ZIP64, no encryption: it throws when the archive would need ZIP64. */
export function buildZip(files: readonly ZipFile[]): Buffer {
  const parts: Buffer[] = [];
  const packed: Packed[] = [];
  let offset = 0;
  for (const file of files) {
    const p = pack(file, offset);
    packed.push(p);
    const header = localHeader(p);
    parts.push(header, p.body);
    offset += header.length + p.body.length;
  }
  const central = Buffer.concat(packed.map(centralRecord));
  if (packed.length >= U16_MAX || offset + central.length >= U32_MAX) throw new Error("the export is too large for a plain zip");
  return Buffer.concat([...parts, central, endRecord(packed.length, central.length, offset)]);
}
