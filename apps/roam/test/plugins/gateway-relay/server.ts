// Another gateway's relay (as the Radius plugin is one): it knows the Knolos whose ids start with `acme-` (`KnoloRelays`),
// each a Knolo its sign-in lists, named by that id, and no other id.

import { contribute, defineFacet, plugin } from "@knolo/roam/v1";
import { KnoloRelays } from "@knolo/roam/v1/server";

/** The start of the ids of the Knolos this relay knows. */
export const PREFIX = "acme-";

/** The maker of the plugin's names. */
const gatewayRelayPlugin = plugin("roam-test-gateway-relay");

export default defineFacet((host) => {
	contribute(host, gatewayRelayPlugin.id("relay"), (self) => {
		self.contribute(KnoloRelays, {
			lookUp: async (knolo) =>
				knolo.startsWith(PREFIX)
					? { kind: "knolo", relay: gatewayRelayPlugin.name, knolo: { server: knolo } }
					: undefined,
		});
	});
});
