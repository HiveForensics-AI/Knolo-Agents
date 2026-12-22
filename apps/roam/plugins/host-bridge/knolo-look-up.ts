// The server command `knolo-look-up` (`ServerCommands`), for the desktop apps: which Knolo a deep link opens. The link names
// the Knolo by its id at its relay and the route of its page (`<bundle id>://open/<knolo id>/<route>`); the command asks
// the relays (`KnoloRelays`, which answers `notClaimed` for an id no relay knows or a route that is no page's), and the
// app opens the Knolo the answer names at the route it asked with.

import {
	type Context,
	checkValue,
	contribute,
	type FacetHost,
	invalid,
	type JsonValue,
	type KnoloRoamPrincipal,
	obj,
	type Static,
	str,
} from "@knolo/roam/v1";
import { KnoloRelays, ServerCommands } from "@knolo/roam/v1/server";
import { hostBridgePlugin } from "./plugin.ts";

/**
 * The command's arguments: the Knolo's id at its relay (letters, digits, `.`, `_`, `-`) and the route of its page (a path
 * from `/`, no second `/` after it, with its query and fragment).
 */
const LookUpArgs = obj({
	knolo: str({ pattern: "^[A-Za-z0-9._-]{1,128}$" }),
	route: str({ max: 8192, pattern: "^/(?!/)\\S*$" }),
});

/** Contributes the command `knolo-look-up` on `host`. */
export function serveKnoloLookUp(host: FacetHost<KnoloRoamPrincipal>): void {
	contribute(host, hostBridgePlugin.id("knolo-look-up"), (self) => {
		const relays = self.registry(KnoloRelays);
		self.contribute(ServerCommands, {
			name: "knolo-look-up",
			run: async (context: Context, args?: JsonValue) => {
				const { knolo, route } = argsOf(args);
				return relays.value.lookUp(knolo, route, context);
			},
		});
	});
}

/** `args` as `LookUpArgs` says, refused otherwise (a trust boundary: the socket's arguments). */
function argsOf(args: JsonValue | undefined): Static<typeof LookUpArgs> {
	const wrong = checkValue(LookUpArgs, args);
	if (wrong !== undefined) throw invalid("args", `knolo-look-up: ${wrong}`);
	// Checked against `LookUpArgs` just now.
	return args as Static<typeof LookUpArgs>;
}
