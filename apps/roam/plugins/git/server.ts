// The git plugin on the server: its backend, contributed to the version control plugin's reviews.

import { defineFacet } from "@knolo/roam/v1";
import { vcsBackend } from "@knolo/roam/v1/server/vcs";
import { GIT_BACKEND } from "./backend.ts";

export default defineFacet((_host, self) => {
	vcsBackend(self, GIT_BACKEND);
});
