// The maker of the places plugin's names (target §2, "Names"): each is `knolo.test-places.<short>`.
// A module of its own that imports nothing of the plugin's, so every file declaring a name imports it without a cycle.

import { plugin } from "@knolo/roam/v1";

/** The maker of the plugin's names. */
export const placesPlugin = plugin("knolo.test-places");
