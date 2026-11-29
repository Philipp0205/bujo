import { parseCalendar, parseFuture, parseMonthTask } from "../../log/scan/parse.ts";
import type { ServerPlugin } from "../registry.ts";

/** Core plugin bujo.horizon (server side, same id as the client plugin): reads the future, calendar and month-task pages. */
export const horizon: ServerPlugin = {
  id: "bujo.horizon",
  name: "Monthly and future log",
  core: true,
  contributes: {
    scanParsers: [
      { kind: "future", parse: (lines, fallbackDate, period) => parseFuture(lines, fallbackDate, period) },
      { kind: "calendar", parse: (lines, fallbackDate, period) => parseCalendar(lines, fallbackDate, period) },
      { kind: "month-task", parse: (lines, fallbackDate, period) => parseMonthTask(lines, fallbackDate, period) },
    ],
  },
};
