// The chat APIs a knolo-ai provider streams (`apisOf`), made once per loaded provider: what a built-in kind's custom model
// may use (the keeper's and the store's checks) and which request code a model's API goes through (the worker).

import type { Api, Provider } from "@knolo/roam/v1";

/** Each loaded provider's APIs (`apisOf`). */
const APIS = new WeakMap<Provider, ReadonlySet<Api>>();

/** The chat APIs knolo-ai's provider `knolo` streams (those it says, and its models'), made once per loaded provider. */
export function apisOf(knolo: Provider): ReadonlySet<Api> {
	let apis = APIS.get(knolo);
	if (apis === undefined) {
		apis = new Set([...(knolo.chatApis ?? []), ...knolo.getModels().map((model) => model.api)]);
		APIS.set(knolo, apis);
	}
	return apis;
}
