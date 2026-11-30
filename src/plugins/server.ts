import { firstParty } from "./first-party/index.ts";
import { buildRegistry, type ServerRegistry } from "./registry.ts";

let registry: ServerRegistry | null = null;

/** The one server registry, built from the static first-party list on first use (lazy, so the plugin modules and the parser may import each other). */
export function serverRegistry(): ServerRegistry {
  registry ??= buildRegistry(firstParty);
  return registry;
}
