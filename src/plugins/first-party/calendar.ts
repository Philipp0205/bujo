import type { ServerPlugin } from "../registry.ts";

/** Core plugin bujo.calendar (server side): an event entry is written to the Nextcloud calendar as a VEVENT. */
export const calendar: ServerPlugin = {
  id: "bujo.calendar",
  name: "Calendar events",
  core: true,
  contributes: { syncKinds: [{ type: "event", kind: "event" }] },
};
