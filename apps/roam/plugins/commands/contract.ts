// The commands plugin's shared contract (`@knolo/roam/v1/commands`): its message catalog, for translations; and
// the Knolo's `keybindings.json` as every person reads it (`KnoloKeys`, its changes per command id), for page tests that load
// the plugin and serve it themselves.

export { messages } from "./messages.ts";
export { KnoloKeys, type StoredChange, type StoredChanges, type StoredKey } from "./own.ts";
