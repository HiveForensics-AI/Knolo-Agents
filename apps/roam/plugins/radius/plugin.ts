// Shared names for Radius: the plugin's `knolo.radius.<short>` names (target §2) and its Knolo sign-in provider.
// This module imports no other Radius file, so code declaring or using these names can import it without a cycle.

import { plugin } from "@knolo/roam/v1";

/** The maker of the plugin's names. */
export const radiusPlugin = plugin("knolo.radius");

/** The Radius shell's sign-in route name, also the default roster namespace and the provider on older sign-ins. */
export const RADIUS_SIGN_IN_PROVIDER = "radius";
