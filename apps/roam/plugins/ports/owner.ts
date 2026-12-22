// The owner rule of the ports plugin: people's forwards go through the owner's relay (the Knolo's Radius sign-in), so only
// an owner opens, makes public and closes them in Settings. A declaration policy the rungs can't express (an Admin need
// not be an owner), checked in the methods Manage gives.

import { type Caller, type Ctx, callerKeyOf, forbidden, type KnoloRoamPrincipal, type PersonId } from "@knolo/roam/v1";
import { OwnerAccess } from "@knolo/roam/v1/server";
import { messages } from "./messages.ts";

/** `caller` as the owner it must be: their person id; refused for anyone else. */
export async function ownerOf(caller: Caller, ctx: Ctx<KnoloRoamPrincipal>): Promise<PersonId> {
	if (caller.kind === "person") {
		const access = await ctx.get(OwnerAccess, { callerKey: callerKeyOf(caller) });
		if (access.owner.value) return caller.person;
	}
	throw forbidden("ports: only an owner opens, changes and closes port forwards in Settings", {
		message: messages.message("ownerOnly"),
	});
}
