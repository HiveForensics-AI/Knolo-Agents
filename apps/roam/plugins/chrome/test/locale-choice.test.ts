// The chrome serves Chord's language contract from the person's Knolo Roam preference: reads and writes it, also after a
// restart.

import assert from "node:assert/strict";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context, defineFacet, isChordError, LocaleChoice } from "@knolo/roam/v1";
import { MyPreferences } from "@knolo/roam/v1/preferences";
import { PageHeadScripts } from "@knolo/roam/v1/server";
import { builtInPlugin, ids, pluginFacet } from "@knolo/roam/v1/testing";
import { world } from "../../../test/things/world.ts";
import { Language } from "../language-preference.ts";
import chrome from "../server.ts";

const LEO = { kind: "person", person: ids.person("leo"), name: "Leo" } as const;
const PAT = { kind: "person", person: ids.person("pat"), name: "Pat" } as const;

const facets = [
	// The things host serves no HTML, but chrome still contributes its theme script to the server's registry.
	{ name: "test-head-scripts", facet: defineFacet((host) => host.serve(PageHeadScripts, { compose: () => "" })) },
	{ name: "knolo.chrome", facet: chrome },
	await pluginFacet(builtInPlugin("preferences"), "server", context),
];

it("shares the stored language with Chord's follower, for the same person only", async () => {
	const knolo = await world(context, facets);
	try {
		await knolo.host.root(
			async (ctx) => {
				const choice = await ctx.get(LocaleChoice, {});
				const mine = await ctx.get(MyPreferences, { key: Language.name });
				assert.equal(choice.pick.value, null);
				await choice.choose("de", ctx);
				assert.deepEqual(mine.current.value, { version: 1, value: "de" }, "choose writes the personal preference");
				await mine.set({ version: 1, value: "en" }, ctx);
				assert.equal(choice.pick.value, "en", "the follower reads the saved preference");
			},
			context,
			{ principal: LEO },
		);
		await knolo.host.root(
			async (ctx) => {
				assert.equal((await ctx.get(LocaleChoice, {})).pick.value, null);
			},
			context,
			{ principal: PAT },
		);
		assert.equal((await knolo.host.get(LocaleChoice, {}, context)).pick.value, null);
		await assert.rejects(
			knolo.host.root(async (ctx) => (await ctx.get(LocaleChoice, {})).choose("de", ctx), context, {
				principal: { kind: "worker", session: ids.session("s1") },
			}),
			(error: unknown) => isChordError(error) && error.code === "forbidden",
		);
		assert.deepEqual(knolo.errors, []);
		await knolo.stop(context);
		const restarted = await world(context, facets, { at: knolo.path });
		try {
			await restarted.host.root(
				async (ctx) => {
					assert.equal((await ctx.get(LocaleChoice, {})).pick.value, "en");
				},
				context,
				{ principal: LEO },
			);
		} finally {
			await restarted.close(context);
		}
	} finally {
		await knolo.close(context);
	}
});
