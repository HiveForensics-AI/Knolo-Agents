// The owner rule of the Radius plugin: the Knolo's sign-in to Radius is the owner's (it bills the owner's organization and
// opens the Knolo to the owner's Radius account), so only an owner signs it in or out and changes what uses it. A
// declaration policy the rungs can't express (an Admin need not be an owner), checked where it applies.

import { type Ctx, forbidden, type KnoloRoamPrincipal, type MessageData, type PersonId } from "@knolo/roam/v1";
import { callerKey, OwnerAccess } from "@knolo/roam/v1/server";

/** Refuses `person` unless they are an owner, saying `message`. */
export async function ownerOnly(person: PersonId, message: MessageData, ctx: Ctx<KnoloRoamPrincipal>): Promise<void> {
	// A caller key reads the person's id alone (the name is no part of it).
	const access = await ctx.get(OwnerAccess, { callerKey: callerKey({ kind: "person", person, name: "" }) });
	if (access.owner.value) return;
	throw forbidden("radius: only an owner may change the Knolo's sign-in to Radius", { message });
}
