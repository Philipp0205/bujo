import { randomUUID } from "node:crypto";
import { createClient, type CalDavConfig } from "../caldav/config.ts";
import type { CalDavClient, CalDavList } from "../caldav/client.ts";
import type { Db } from "../db.ts";
import { createEntryStore, type EntryStore } from "../log/store.ts";
import type { Entry, EntryPatch } from "../log/types.ts";
import type { SyncConfig } from "./config.ts";
import { writeRefusal } from "./guard.ts";
import { syncKind } from "./mapping.ts";
import { describeFailure, pushEntry, type PushDeps } from "./push.ts";
import { SYNC_MESSAGES, unknownListMessage } from "./strings.ts";

export type SyncServiceOptions = {
  db: Db;
  caldav: CalDavConfig;
  sync: SyncConfig;
  /** For tests. Defaults to a client made from the CalDAV config. */
  client?: CalDavClient;
  now?: () => number;
  uuid?: () => string;
  /** Where the technical detail of a failure goes. Default console.error. It never holds a URL or a credential. */
  log?: (message: string) => void;
};

/** `unflag` is true when the edit sent important: false (the picker toggle), the only thing that removes a remote PRIORITY 1-4. */
export type EnqueueOptions = { unflag?: boolean };

/** Pushes rapid-log entries to Nextcloud, one way, in the background. */
export type SyncService = {
  /**
   * Starts a push for an entry and returns it at once: pending when a push was queued, error when the guard or
   * the list setup refused it, local for a type that does not sync. The push itself runs after this returns.
   */
  enqueue(userId: string, entry: Entry, options?: EnqueueOptions): Entry;
  /** Resolves when every queued push has finished. For tests and a clean shutdown. */
  idle(): Promise<void>;
};

/**
 * True when an edit changes something the VTODO shows: title, type, day, or (for a month or future entry) the
 * horizon, which decides its DUE. Important and agent are written too. Time and tags are not mapped.
 */
export function touchesMapping(patch: EntryPatch): boolean {
  return "title" in patch || "type" in patch || "date" in patch || "horizon" in patch || "important" in patch || "agent" in patch;
}

type Queue = { tail: Promise<void>; waiting: number };

/** Where a push goes: a list to write to, or the message that says why nothing may be written. */
type Target = { list: CalDavList } | { refusal: string };

/** The task list for a VTODO push, or the reason it cannot be used. Keeps the live-list guard. */
function todoTarget(caldav: CalDavConfig, sync: SyncConfig): Target {
  const list = caldav.lists.find((item) => item.name === sync.listName);
  if (!list) return { refusal: unknownListMessage(sync.listName) };
  const refusal = writeRefusal(list, caldav.lists, sync);
  return refusal ? { refusal } : { list };
}

/**
 * Builds the sync service. Pushes for one entry run one after the other, so two quick edits never both create
 * an object. A job reads the entry again when it runs, so it always pushes the newest text.
 */
export function createSyncService(options: SyncServiceOptions): SyncService {
  const store = createEntryStore(options.db);
  const client = options.client ?? createClient(options.caldav);
  const log = options.log ?? ((message: string) => console.error(message));
  const deps = (list: CalDavList): PushDeps => ({
    client,
    list,
    now: options.now ?? Date.now,
    uuid: options.uuid ?? randomUUID,
  });
  const queues = new Map<string, Queue>();
  /** Entries whose important flag was explicitly turned off and whose push has not finished: only these remove a remote PRIORITY 1-4. */
  const unflagged = new Set<string>();

  /** Remembers an explicit unflag until its push ends, so a retry still carries it. Marking important again drops it. */
  function noteUnflag(entry: Entry, flags?: EnqueueOptions): void {
    if (flags?.unflag) unflagged.add(entry.id);
    else if (entry.important) unflagged.delete(entry.id);
  }

  /** One push for one entry, with the state written when it ends. `last` is false while another push is queued behind it. */
  async function run(userId: string, id: string, last: () => boolean): Promise<void> {
    const entry = store.get(userId, id);
    if (!entry) return;
    if (!syncKind(entry.type)) {
      if (last()) store.setSync(userId, id, { sync: "local" });
      return;
    }
    const target = todoTarget(options.caldav, options.sync);
    if ("refusal" in target) {
      if (last()) store.setSync(userId, id, { sync: "error", error: target.refusal });
      return;
    }
    await push(userId, entry, target.list, last);
  }

  /** The push itself, with the state written when it ends. */
  async function push(userId: string, entry: Entry, list: CalDavList, last: () => boolean): Promise<void> {
    try {
      const link = await pushEntry(deps(list), entry, store.getRemote(userId, entry.id), unflagged.has(entry.id));
      if (last()) unflagged.delete(entry.id);
      store.setSync(userId, entry.id, { sync: last() ? "synced" : "pending", link });
    } catch (error) {
      const failure = describeFailure(error);
      log(`sync failed: ${failure.message}`);
      store.setSync(userId, entry.id, { sync: last() ? "error" : "pending", error: failure.shown, link: failure.link });
    }
  }

  /** Adds a job to the queue of its entry. */
  function queue(userId: string, id: string): void {
    const q = queues.get(id) ?? { tail: Promise.resolve(), waiting: 0 };
    q.waiting += 1;
    q.tail = q.tail.then(async () => {
      q.waiting -= 1;
      try {
        await run(userId, id, () => q.waiting === 0);
      } catch (error) {
        log(`sync crashed: ${error instanceof Error ? error.name : "unknown"}`);
        store.setSync(userId, id, { sync: "error", error: SYNC_MESSAGES.unexpected });
      }
      if (q.waiting === 0 && queues.get(id) === q) queues.delete(id);
    });
    queues.set(id, q);
  }

  /** Marks an entry as failed without any network call. */
  function refuse(userId: string, entry: Entry, message: string): Entry {
    return store.setSync(userId, entry.id, { sync: "error", error: message }) ?? entry;
  }

  return {
    enqueue(userId, entry, flags) {
      noteUnflag(entry, flags);
      if (!syncKind(entry.type)) return entry.sync === "local" ? entry : (store.setSync(userId, entry.id, { sync: "local" }) ?? entry);
      const target = todoTarget(options.caldav, options.sync);
      if ("refusal" in target) return refuse(userId, entry, target.refusal);
      const pending = store.setSync(userId, entry.id, { sync: "pending" }) ?? entry;
      queue(userId, entry.id);
      return pending;
    },

    async idle() {
      while (queues.size > 0) await Promise.all([...queues.values()].map((q) => q.tail));
    },
  };
}

/** Turns every entry that was pending when the process stopped into an error the person can retry. */
export function failInterrupted(db: Db): void {
  const store: EntryStore = createEntryStore(db);
  store.failPending(SYNC_MESSAGES.interrupted);
}
