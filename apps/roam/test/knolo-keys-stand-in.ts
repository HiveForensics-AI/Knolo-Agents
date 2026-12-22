// The device policy's and the Knolo's `keybindings.json` on page stand-ins (the commands plugin holds them on every page):
// `KnoloKeys` served with changes the test gives and sets live (no file, no changes, by default), as the commands plugin's
// server serves them to every person.

import { allow, constant, deny } from "@knolo/roam/v1";
import { KnoloKeys, type StoredChanges } from "@knolo/roam/v1/commands";
import { type StandIn, type StandInValue, standInValue } from "@knolo/roam/v1/testing/page";

/**
 * `KnoloKeys` with the Knolo's `changes` and the device policy's `admin`, and their sources a test sets (`keys.set(…)`,
 * `admin.set(…)`).
 */
export function knoloKeysStandIn(
	changes: StoredChanges = {},
	adminChanges: StoredChanges = {},
): StandIn & { readonly keys: StandInValue<StoredChanges>; readonly admin: StandInValue<StoredChanges> } {
	const keys = standInValue<StoredChanges>(changes);
	const admin = standInValue<StoredChanges>(adminChanges);
	return {
		keys,
		admin,
		serve: (host) =>
			host.serve(
				KnoloKeys,
				(_params, _principal, _admitted, self) => ({ keys: keys.watch(self), admin: admin.watch(self) }),
				{
					admit: (_params, principal) =>
						constant(principal.kind === "person" ? allow({ person: principal.person }) : NOT_PERSON),
				},
			),
	};
}

const NOT_PERSON = deny("commands: only a person has keys");
