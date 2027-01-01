import fs from "node:fs";
import path from "node:path";
import type { Db } from "../db.ts";
import type { PlanRow } from "./plans.ts";
import { readNotePhotos, readTables } from "./rows.ts";
import { buildZip, type ZipFile } from "./zip.ts";

/** The name of the JSON file inside the ZIP. */
export const EXPORT_JSON = "bujo-export.json";

/** Keeps the plans of the user's own entries (and own collections): a plan for something else is never exported. */
function ownPlans(plans: readonly PlanRow[], entryIds: Set<string>, collectionIds: Set<string>): PlanRow[] {
  return plans.filter((plan) => entryIds.has(plan.entryId) && (plan.kind !== "collection" || collectionIds.has(plan.collectionId ?? "")));
}

/** The page photo files of the user: photos/<id>.jpg from the photo folder. A row whose file is gone is left out of the ZIP. */
function pagePhotoFiles(ids: readonly string[], dir: string | undefined): ZipFile[] {
  if (!dir) return [];
  const files: ZipFile[] = [];
  for (const id of ids) {
    try {
      files.push({ name: `photos/${id}.jpg`, data: fs.readFileSync(path.join(dir, `${id}.jpg`)), deflate: false });
    } catch {
      // The file is missing: the row stays, the plugin reports the missing photo and skips it.
    }
  }
  return files;
}

/**
 * Builds the export ZIP of one user: bujo-export.json in the documented format plus the photos. Read only. `plans` are the migration
 * plans the phone sent along; capture lines are sent to the server before the export, so they are entries already and the list is empty.
 */
export function buildExport(db: Db, userId: string, options: { now: number; photoDir?: string; plans?: readonly PlanRow[] }): Buffer {
  const tables = readTables(db, userId);
  const entryIds = new Set(tables.entries.map((row) => String(row.id)));
  const collectionIds = new Set(tables.collections.map((row) => String(row.id)));
  const json = {
    format: "bujo-export",
    version: 1,
    exportedAt: new Date(options.now).toISOString(),
    ...tables,
    capture: [],
    migrationPlans: ownPlans(options.plans ?? [], entryIds, collectionIds),
  };
  const notes = readNotePhotos(db, userId).map((photo): ZipFile => ({ name: `photos/note-${photo.entryId}.jpg`, data: photo.image, deflate: false }));
  const pages = pagePhotoFiles(tables.pagePhotos.map((row) => String(row.id)), options.photoDir);
  return buildZip([{ name: EXPORT_JSON, data: Buffer.from(JSON.stringify(json, null, 2), "utf8"), deflate: true }, ...pages, ...notes]);
}
