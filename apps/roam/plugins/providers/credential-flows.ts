// The sign-in flow over a knolo-ai provider's own login (`knoloAiFlow`): the model providers' flows contributed to Auth.
// The provider is loaded when a sign-in starts. Its failures are knolo-ai's (`failures: "knolo-ai"`): Auth passes on
// only what its table of them keeps, so a provider's answer never reaches the person's page.

import type { Credential, JsonValue, MessageData, Provider } from "@knolo/roam/v1";
import type { FlowName } from "@knolo/roam/v1/auth";
import type { CredentialFlow, CredentialMethod } from "@knolo/roam/v1/server/auth";
import { messages } from "./messages.ts";
import { ModelProviderStore } from "./own.server.ts";

/**
 * The labels of a provider's sign-in methods (knolo-ai's texts): OAuth's, and its API key's when the key has a login; and
 * whether its OAuth shows a device code only (`deviceCode`), else it opens the provider's page first.
 */
export type SignInLabels = { readonly oauth?: string; readonly apiKey?: string; readonly deviceCode?: true };

/**
 * The labels of `knoloAiFlow`'s methods: OAuth's, and its API key's when the key has a login; and whether its OAuth shows
 * a device code only (`deviceCode`), else it opens the provider's page first.
 */
type KnoloAiLabels = { readonly oauth?: MessageData; readonly apiKey?: MessageData; readonly deviceCode?: true };

/** knolo-ai's two ways a provider signs in: its OAuth login and its API key's login. */
const OAUTH = "oauth";
const API_KEY = "api_key";

/** knolo-ai's own texts of a provider's sign-in methods (`SignInLabels`) as `knoloAiFlow`'s labels, the person's words. */
export function labelsOf({ oauth, apiKey, deviceCode }: SignInLabels): KnoloAiLabels {
	return {
		...(oauth === undefined ? {} : { oauth: messages.message("providerText", oauth) }),
		...(apiKey === undefined ? {} : { apiKey: messages.message("providerText", apiKey) }),
		...(deviceCode === undefined ? {} : { deviceCode }),
	};
}

/**
 * Flow `flow` signing in with knolo-ai's provider that `load` answers (loaded when a sign-in starts): by OAuth when
 * `labels` has it (first: a subscription, mostly; opening the provider's page first unless it shows a device code only),
 * by an API key when it has the key's. Its failures are knolo-ai's.
 */
export function knoloAiFlow(flow: FlowName, labels: KnoloAiLabels, load: () => Promise<Provider>): CredentialFlow {
	const methods: CredentialMethod[] = [
		...(labels.oauth === undefined
			? []
			: [{ method: OAUTH, label: labels.oauth, ...(labels.deviceCode === true ? {} : { browser: true as const }) }]),
		...(labels.apiKey === undefined ? [] : [{ method: API_KEY, label: labels.apiKey }]),
	];
	return {
		flow,
		methods,
		failures: "knolo-ai",
		run: async (interaction, { method }, ctx) => {
			const { oauth, apiKey } = (await load()).auth;
			// A sign-in cancelled while its provider loaded starts no login (one may start work outside, a listener).
			interaction.signal.throwIfAborted();
			let credential: Credential;
			if (method === OAUTH && oauth !== undefined) {
				// The device id some providers sign in with, made at the first sign-in that needs it.
				const deviceId = await (await ctx.get(ModelProviderStore, {})).device({}, ctx);
				interaction.signal.throwIfAborted();
				credential = await oauth.login(interaction, { getDeviceId: () => deviceId });
			} else if (method === API_KEY && apiKey?.login !== undefined) {
				credential = await apiKey.login(interaction);
			} else {
				// The attempts start only a method the flow lists.
				throw new Error(`providers: ${flow} has no sign-in by ${method}`);
			}
			// knolo-ai's credentials are JSON (its stores write them as files).
			return credential as unknown as JsonValue;
		},
	};
}
