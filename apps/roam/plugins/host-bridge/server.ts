// The host bridge's server facet: contributes the signed-out page's script (`signed-out.ts`, built into
// `signed-out.generated.ts`) to every page's HTML (`spec/README.md`, "Signed out"), and the desktop apps' command
// `knolo-look-up` (`knolo-look-up.ts`).

import { contribute, defineFacet } from "@knolo/roam/v1";
import { PageHeadScripts } from "@knolo/roam/v1/server";
import { serveKnoloLookUp } from "./knolo-look-up.ts";
import { hostBridgePlugin } from "./plugin.ts";
import { SIGNED_OUT_SCRIPT } from "./signed-out.generated.ts";

export default defineFacet((host) => {
	contribute(host, hostBridgePlugin.id("signed-out"), (self) => {
		self.contribute(PageHeadScripts, { source: SIGNED_OUT_SCRIPT, when: "signedOut" });
	});
	serveKnoloLookUp(host);
});
