// The providers plugin's name maker on the page: `plugin.ts`'s names and its page slots (`pageSlot`), which only
// `/v1/web`'s maker declares.

import { plugin } from "@knolo/roam/v1/web";

/** The maker of the plugin's names on the page. */
export const providersWeb = plugin("knolo.providers");
