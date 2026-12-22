// The runner bench's worker plugin: serves `BenchWorker` with the version of this script (`version.ts`).

import { constant, defineFacet } from "@knolo/roam/v1";
import { BenchWorker } from "./contract.ts";
import { VERSION } from "./version.ts";

export default defineFacet((host) => {
	host.serve(BenchWorker, () => ({ version: constant(VERSION) }));
});
