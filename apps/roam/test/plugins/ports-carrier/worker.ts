// The test carrier's worker facet (test code): both machine kinds registered, so a session holds them.

import { defineFacet } from "@knolo/roam/v1";
import { thingHarness } from "@knolo/roam/v1/worker/harness";
import { Bare, Box } from "./contract.ts";

export default defineFacet((_host, self) => {
	thingHarness(self, Box);
	thingHarness(self, Bare);
});
