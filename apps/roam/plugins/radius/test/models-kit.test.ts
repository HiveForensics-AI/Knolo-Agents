// Radius's models in Knolo (`RadiusModels`) against `ModelProviderV3`'s contract test kit (`modelProviderCases`,
// `/v1/testing`): what every model provider kind keeps, for the one the plugin made at the owner's sign-in, held in a
// session's place below Knolo by its owner (Manage), a Viewer of Knolo and the session's agents; a person let in nowhere is
// refused.

import { BACKGROUND_CONTEXT as context } from "@knolo/roam/v1";
import { thingIdFor } from "@knolo/roam/v1/server";
import { ids, modelProviderCases, person, thingsStore } from "@knolo/roam/v1/testing";
import { eventually } from "../../../test/until.ts";
import { RadiusModels } from "../contract.ts";
import { MODELS_KEY } from "../provider-sync.ts";
import { radiusWorld } from "./radius-world.ts";

modelProviderCases(RadiusModels.name, async (t) => {
	const w = await radiusWorld();
	t.after(() => w.close());
	await w.signIn();
	const provider = thingIdFor(w.knolo, RadiusModels, MODELS_KEY);
	const store = await thingsStore(w.t.host, context);
	await eventually(
		async () => store.thing(provider, context),
		(row) => row !== undefined,
	);
	const session = ids.session("s1");
	const workspace = await w.workspace(session);
	const reader = await person(w.t, { name: "Bob", in: [w.knolo], role: "viewer" }, context);
	const outsider = await person(w.t, { name: "Carl" }, context);
	return {
		host: w.t.host,
		Kind: RadiusModels,
		workspace,
		provider,
		maker: w.owner,
		reader,
		outsider,
		agent: { kind: "worker", session },
	};
});
