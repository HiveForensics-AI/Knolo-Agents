// The test carrier's page facet (test code): both machine kinds registered on the page.

import { defineFacet } from "@knolo/roam/v1";
import { thingPage } from "@knolo/roam/v1/web";
import { Bare, Box } from "./contract.ts";

export default defineFacet((_host, self) => {
	thingPage(self, Box);
	thingPage(self, Bare);
});
