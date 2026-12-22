// The places test plugin's page facet (`src/api/v1/testing/places/web.tsx`: a place's title, icon, make form and what
// "+ New" recommends in one), under its plugin's name, for a plugin's page stand-ins whose sheets offer places as a
// Knolo's page offers them (`facets: [PLACES_PAGE]`).

import type { KnoloRoamPrincipal, PluginFacet } from "@knolo/roam/v1";
import placesWeb from "../src/api/v1/testing/places/web.tsx";

/** The places test plugin's page facet, named as the plugin is (`knolo.test-places`). */
export const PLACES_PAGE: PluginFacet<KnoloRoamPrincipal> = { name: "knolo.test-places", facet: placesWeb };
