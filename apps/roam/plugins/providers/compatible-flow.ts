// The compatible kind's sign-in flow (`compatibleFlow`): one method, a typed key, held on the server until the make or
// a sign-in again adopts it. No knolo-ai provider takes part: a compatible endpoint's key is used as it is (a local server
// takes any key, as knolo's dummy one).

import type { JsonValue } from "@knolo/roam/v1";
import { flowOf } from "@knolo/roam/v1/auth";
import type { CredentialFlow } from "@knolo/roam/v1/server/auth";
import { CompatibleKind } from "./contract.ts";
import { messages } from "./messages.ts";

/** The compatible kind's one method: an API key. */
const API_KEY = "api_key";

/** The compatible kind's flow (named as the kind): the key the person types, as knolo-ai's API key credential. */
export function compatibleFlow(): CredentialFlow {
	return {
		flow: flowOf(CompatibleKind),
		methods: [{ method: API_KEY, label: messages.message("compatibleKey") }],
		// Its one failure is the person's own cancel: nothing of a provider's to keep out.
		failures: "own",
		run: async (interaction) => {
			const key = await interaction.prompt({ type: "secret", message: "API key (a local server takes any key)" });
			// knolo-ai's API key credential, JSON.
			const credential: JsonValue = { type: "api_key", key };
			return credential;
		},
	};
}
