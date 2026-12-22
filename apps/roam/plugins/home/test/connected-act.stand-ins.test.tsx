// Home's Connected act (`connected-act.tsx`) on page stand-ins: its providers in the order they came, a provider added
// since under the ones before it, whatever order Knolo's list gives.

import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { allow, constant, BACKGROUND_CONTEXT as context, type KindName, ordered } from "@knolo/roam/v1";
import { builtInKindOf, ListedProvider, SessionModels } from "@knolo/roam/v1/providers";
import { RadiusModels } from "@knolo/roam/v1/radius";
import { ids } from "@knolo/roam/v1/testing";
import { type PageStandIns, pageStandIns, type StandIn, standInRows } from "@knolo/roam/v1/testing/page";
import { waitFor } from "@testing-library/dom";
import { ConnectedAct } from "../connected-act.tsx";
import type { GlobalThing } from "../global-things.ts";

const knolo = ids.workspace("knolo");

/** A provider as Home lists it. */
function provider(name: string, kind: KindName): GlobalThing {
	return {
		thing: ids.thing(name),
		kind,
		name,
		Icon: () => null,
		effect: { kind: "on" },
		badge: "none",
		defaults: false,
	};
}

const radius = provider("Radius", RadiusModels.name);
const anthropic = provider("Anthropic", builtInKindOf("anthropic")!.name);

/** The models a new session's agents get: none listed, the list whole (the rows' counts don't matter here). */
const NO_MODELS: StandIn = {
	serve: (host) => {
		const listed = standInRows("listed", ordered(ListedProvider, { key: ["provider"], order: ["at"] }), []);
		listed.serve(host);
		host.serve(
			SessionModels,
			(_params, _principal, _admitted, self) => ({
				complete: constant(true),
				providers: constant([]),
				listed: listed.list(self, "listed").value,
				definition: async () => null,
				list: async () => [],
				typed: async () => [],
			}),
			{ admit: () => constant(allow({})) },
		);
	},
};

const shown = () =>
	[...document.querySelectorAll("[data-home-connected] [data-home-provider]")].map((row) =>
		row.getAttribute("data-home-provider"),
	);

describe("Home's Connected act", () => {
	let page: PageStandIns | undefined;
	afterEach(() => page?.close(context));

	it("lists a provider added since under the one connected first", async () => {
		page = await pageStandIns(
			{
				builtIns: ["things"],
				as: { person: ids.person("anna"), name: "Anna", owner: true },
				tree: { workspace: knolo, kind: ids.kind("knolo.things.knolo"), name: "Knolo", things: [] },
				serve: [NO_MODELS],
			},
			context,
		);
		page.render(<ConnectedAct onContinue={() => {}} knolo={knolo} providers={[radius]} />);
		await waitFor(() => assert.deepEqual(shown(), [radius.thing]));
		// Knolo's list puts the new one first.
		page.render(<ConnectedAct onContinue={() => {}} knolo={knolo} providers={[anthropic, radius]} />);
		await waitFor(() => assert.deepEqual(shown(), [radius.thing, anthropic.thing]));
	});
});
