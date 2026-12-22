// The docs tools kind (`knolo.docs.tools`, target §6): whether the session's agents get the docs tools (`knolo__docs__tools__list`,
// `knolo__docs__tools__read`), one switch each. The plugin seeds one in Knolo, so every session has them unless a place hides it or a
// nearer one overrides it. Data only (`@knolo/roam/v1/docs`): every facet imports it.

import type { IdOf } from "@knolo/roam/v1";
import { toolSwitches } from "@knolo/roam/v1/harness";
import { docsPlugin } from "./plugin.ts";

// The plugin's message catalog, for translations (`translations`).
export { messages } from "./messages.ts";

/** The docs tools' switches, in the order Settings shows them. */
export const DOCS_SWITCHES = ["list", "read"] as const;

/** The docs tools: one switch per tool; Use gives the agents those switched on. */
export const DocsToolsKind = docsPlugin.thing("tools", toolSwitches(DOCS_SWITCHES, "Docs"));

/** A docs tools thing's id. */
export type DocsToolsId = IdOf<typeof DocsToolsKind>;
