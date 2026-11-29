import { parseDaily } from "../../log/scan/parse.ts";
import type { ServerPlugin } from "../registry.ts";

/** Core plugin bujo.daily-log (server side): reads a daily page. */
export const dailyLog: ServerPlugin = {
  id: "bujo.daily-log",
  name: "Daily log",
  core: true,
  contributes: { scanParsers: [{ kind: "daily", parse: (lines, fallbackDate) => parseDaily(lines, fallbackDate) }] },
};
