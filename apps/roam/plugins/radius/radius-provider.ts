// knolo-ai's Radius provider on the server, at the gateway this Knolo uses: one made now (`loadRadius`), and one for an
// object's life (`radiusProviderLoader`), which the Knolo's credential builds once instead of at every bearer read.

import type { Provider } from "@knolo/roam/v1";
import { loadProvider } from "@knolo/roam/v1/server";
import { RADIUS_PROVIDER } from "./own.ts";

/** A new knolo-ai Radius provider at the gateway this Knolo uses; throws when knolo-ai has none or the gateway is wrong. */
export async function loadRadius(): Promise<Provider> {
	const provider = await loadProvider(RADIUS_PROVIDER);
	if (provider === undefined) throw new Error("radius: knolo-ai has no Radius provider");
	return provider;
}

/**
 * knolo-ai's Radius provider for one object's life (at the gateway this Knolo uses): made at the first call and the same one
 * answered after it, so a request never builds it again; callers while it loads share the load, and a failed load is
 * forgotten, so the next call tries again.
 */
export function radiusProviderLoader(): () => Promise<Provider> {
	let loaded: Promise<Provider> | undefined;
	return () => {
		if (loaded === undefined) {
			const loading = loadRadius();
			loaded = loading;
			loading.catch(() => {
				if (loaded === loading) loaded = undefined;
			});
		}
		return loaded;
	};
}
