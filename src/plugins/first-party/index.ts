import type { ServerPlugin } from "../registry.ts";
import { bullets } from "./bullets.ts";
import { calendar } from "./calendar.ts";
import { dailyLog } from "./daily-log.ts";
import { horizon } from "./horizon.ts";

/** The static list of server plugins. A fixed list, so there is no boot order and every test sees the same registry. All are core. */
export const firstParty: readonly ServerPlugin[] = [dailyLog, bullets, horizon, calendar];
