// The home plugin's app token (`@knolo/roam/v1/home`): the home app's name for the page, server and plugins.
// Data only: every facet imports it.

import { homePlugin } from "./plugin.ts";

// The plugin's message catalog, for translations (`translations`).
export { messages } from "./messages.ts";

/** The home app (`knolo.home.app`), a global app drawing home as a launcher. */
export const HomeApp = homePlugin.app("app");
