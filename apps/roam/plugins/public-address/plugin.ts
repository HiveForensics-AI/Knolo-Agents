// The maker of the public address plugin's names (target §2, "Names"): each is `knolo.public-address.<short>`.
// A module of its own that imports nothing of the plugin's, so every file declaring a name imports it without a cycle.

import { plugin } from "@knolo/roam/v1";

/** The maker of the plugin's names. */
export const publicAddressPlugin = plugin("knolo.public-address");
