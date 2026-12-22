// The things plugin's maker of names: `knolo.things`, shared with the things layer in the base, which keeps its stored
// `knolo.things.<short>` names. The plugin declares only its pages' catalog and its two named contexts; every other name
// is the layer's, so a new name here is checked against the layer's first.
// It imports nothing of the plugin's, so every file declaring a name imports it without a cycle.

import { plugin } from "@knolo/roam/v1";

/** The things plugin's names: `knolo.things.<short>`. */
export const thingsPlugin = plugin("knolo.things");
