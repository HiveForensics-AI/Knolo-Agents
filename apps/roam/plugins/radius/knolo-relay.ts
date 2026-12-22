// The Radius plugin's `KnoloRelay` (`KnoloRelays`): which Knolo a Radius server id names for this Knolo's sign-in, for the desktop
// apps' `knolo-look-up`. A Knolo's id at Radius is its server id, a UUID (the Knolo makes its own, `remote.ts`). The relay knows
// the Knolos the sign-in's listing has, the owner's own and those shared with the owner, in any organization; listed
// twice, the first wins (the owner's own come first). An id the listing doesn't have (also while Radius offers the
// account no Knolo) is not known here: another relay may know it. Where Radius can't be asked, any UUID may be its own:
// signed out the answer is `signedOut`, and while the listing can't be read (unreachable, failing, an answer of another
// shape) `unreachable`.

import { type Context, checkValue, contribute, type FacetHost, type KnoloRoamPrincipal } from "@knolo/roam/v1";
import { KnoloRelays } from "@knolo/roam/v1/server";
import { RadiusAccountSignIn } from "./account-sign-in.ts";
import { RadiusAccess, type RadiusAccessValue } from "./contract.server.ts";
import { RadiusServerId } from "./contract.ts";
import { radiusPlugin } from "./plugin.ts";
import { type KnoloListing, listKnolos, signedInAs } from "./radius-api.ts";

/** Contributes the Radius plugin's `KnoloRelay` on `host`. */
export function serveKnoloRelay(host: FacetHost<KnoloRoamPrincipal>): void {
	contribute(host, radiusPlugin.id("knolo-relay"), (self) => {
		const signIn = self.get(RadiusAccountSignIn, {});
		const access = self.registry(RadiusAccess);
		self.contribute(KnoloRelays, {
			lookUp: async (knolo, context) => {
				if (checkValue(RadiusServerId, knolo) !== undefined) return undefined;
				const relay = radiusPlugin.name;
				const signedIn = signedInAs(signIn.account.value, access.value);
				if (signedIn === undefined) return { kind: "signedOut", relay };
				const listing = await listingOf(signedIn.access, context);
				if (listing === undefined) return { kind: "unreachable", relay };
				const listed =
					listing.kind === "knolos" ? listing.knolos.find(({ server }) => server === knolo) : undefined;
				if (listed === undefined) return undefined;
				// As `radius-knolos` names it (a Knolo of the owner's own lists no organization: the sign-in's): the apps key
				// their windows on these.
				const organization = listed.organization?.id ?? signedIn.access.organization;
				return { kind: "knolo", relay, knolo: { gateway: signedIn.access.gateway, organization, server: knolo } };
			},
		});
	});
}

/**
 * The sign-in's listing of Knolos, `undefined` when Radius could not be asked: unreachable, or answering a failure or an
 * answer of another shape. A cancelled ask stays cancelled.
 */
async function listingOf(access: RadiusAccessValue, context: Context): Promise<KnoloListing | undefined> {
	try {
		return await listKnolos(access, context);
	} catch (error) {
		if (context.abortSignal?.aborted) throw error;
		return undefined;
	}
}
