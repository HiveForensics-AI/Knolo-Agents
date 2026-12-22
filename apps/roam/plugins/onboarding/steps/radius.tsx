// The tour's Radius: the Knolo's Radius thing, found among Knolo's things and read (`useRadius`). The anywhere step and
// Share's tip read it.

import { idOf, type WorkspaceId } from "@knolo/roam/v1";
import { RadiusAccount } from "@knolo/roam/v1/radius";
import { type Held, type Read, useThing, useThings } from "@knolo/roam/v1/web";

/** The Knolo's Radius thing reading `R`: loading, none (its plugin off), or held. */
export type RadiusHold<R extends Read<typeof RadiusAccount.contract>> =
	| { readonly kind: "loading" }
	| { readonly kind: "none" }
	| { readonly kind: "ready"; readonly held: Held<typeof RadiusAccount.contract, R> };

/** Knolo `knolo`'s Radius thing, reading `read` (see the file's head). */
export function useRadius<const R extends Read<typeof RadiusAccount.contract>>({
	knolo,
	read,
}: {
	readonly knolo: WorkspaceId;
	readonly read: R;
}): RadiusHold<R> {
	const listed = useThings(knolo, { from: "here" });
	const id = listed.kind === "ready" ? listed.rows.map((row) => idOf(RadiusAccount, row)).find(Boolean) : undefined;
	const radius = useThing(RadiusAccount, knolo, id, read);
	if (listed.kind === "loading" || (id !== undefined && radius.kind === "loading")) return { kind: "loading" };
	return radius.kind === "ready" ? { kind: "ready", held: radius.held } : { kind: "none" };
}
