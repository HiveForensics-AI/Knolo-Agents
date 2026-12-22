// The session defaults' make form (`DefaultsMake`, `defaults-form.tsx`) through the add sheet, in a browser, on the
// real store: it starts from the thing it overrides when given (Override here: the one in effect from above), else from
// the nearest defaults above (none in a quiet place: the kind's defaults), else from the empty ones (a thing it can't
// read from the start); what it read of the one it overrides stays once the place goes quiet under the open sheet, and
// is what Make stores. Knolo's defaults keep new sessions from people above (`shared` false) and Team's
// share them, so each start shows in the form's Shared checkbox and in what is made. Skipped without `KNOLO_ROAM_BROWSER_TESTS=1`
// and `CHROMIUM_BIN`.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BACKGROUND_CONTEXT as context, until } from "@knolo/roam/v1";
import { OneThing } from "@knolo/roam/v1/server";
import { BROWSER_SKIP, ids, type PageWorld, pageWorld, within } from "@knolo/roam/v1/testing";
import { THINGS_PROBE } from "../../../test/page-tools.ts";
import { type SessionDefaults, SessionDefaultsKind } from "../contract.ts";
import { DefaultsStore } from "../defaults.ts";

const DEFAULTS = SessionDefaultsKind.name;
const KEPT: SessionDefaults = { model: null, location: null, shared: false, opensWith: null };
const SHARED: SessionDefaults = { ...KEPT, shared: true };

/** Knolo's defaults, kept from people above. */
async function knoloKeeps(w: PageWorld): Promise<string> {
	const one = await w.page.server.host.get(OneThing, { kind: DEFAULTS }, context);
	const knolo = await until(one.thing, (id) => id !== "", within("Knolo's defaults", context));
	const store = await w.page.server.host.get(DefaultsStore, {}, context);
	await store.set({ sessionDefaults: ids.thing(knolo, SessionDefaultsKind), defaults: KEPT }, context);
	return knolo;
}

/** The form in the add sheet started on `params`, made at once: the defaults made, and their `shared`. */
async function made(
	w: PageWorld,
	params: Readonly<Record<string, string>>,
): Promise<{ readonly thing: string; readonly shared: boolean | undefined }> {
	await w.probe("add-start", { start: DEFAULTS, ...params });
	await w.shows("[data-things-add-thing] [data-things-make-go]:not([disabled])");
	await w.shows('[data-sessions-shared][role="checkbox"]');
	const shown = await w.page.browser.evaluate<boolean>(
		`document.querySelector("[data-sessions-shared]").hasAttribute("data-checked")`,
	);
	await w.page.browser.click("[data-things-add-thing] [data-things-make-go]");
	await w.page.browser.wait(`document.querySelector("[data-added]").textContent !== ""`);
	const thing = await w.page.browser.text("[data-added]");
	const store = await w.page.server.host.get(DefaultsStore, {}, context);
	const stored = (
		await store.defaults.ofSessionDefaults.page(
			{ sessionDefaults: ids.thing(thing, SessionDefaultsKind) },
			1,
			context,
		)
	).items[0];
	assert.equal(stored?.shared, shown, "made as the form showed it");
	return { thing, shared: stored?.shared };
}

describe("the session defaults' make form", { skip: BROWSER_SKIP }, () => {
	it("starts from the nearest defaults above; with `overrides`, from that one", async () => {
		const w = await pageWorld({ plugins: [THINGS_PROBE], as: "owner" });
		try {
			const knolo = await knoloKeeps(w);
			const team = await made(w, { w: w.team });
			assert.equal(team.shared, false, "Knolo's, the nearest");
			// Team's own, sharing, is the nearest below it; Override here of Knolo's still starts from Knolo's.
			const store = await w.page.server.host.get(DefaultsStore, {}, context);
			await store.set({ sessionDefaults: ids.thing(team.thing, SessionDefaultsKind), defaults: SHARED }, context);
			const sub = await w.workspace("Sub", w.team);
			assert.equal((await made(w, { w: sub })).shared, true, "Team's, the nearest");
			const deeper = await w.workspace("Deeper", sub);
			assert.equal((await made(w, { w: deeper, overrides: knolo })).shared, false, "Knolo's, the one overridden");
			assert.deepEqual(w.page.browser.errors, []);
		} finally {
			await w.close();
		}
	});

	it("keeps what it read of the one it overrides once that can't be read any more", async () => {
		const w = await pageWorld({ plugins: [THINGS_PROBE] });
		try {
			const { browser } = w.page;
			const knolo = await knoloKeeps(w);
			// Override here at Team: Knolo's keep new sessions from people above, so Shared starts off.
			await w.probe("add-start", { start: DEFAULTS, overrides: knolo });
			await w.shows('[data-sessions-defaults-source="ready"]');
			await w.shows("[data-things-make-go]:not([disabled])");
			assert.ok(await w.gone("[data-sessions-shared][data-checked]"), "Knolo's: not shared");
			// Team goes quiet: Knolo's defaults are hidden there, so the person reads them no more.
			await w.store((store, ctx) => store.setDefaults({ workspace: w.team, showsThings: false }, ctx));
			await w.shows('[data-sessions-defaults-source="unavailable"]');
			// The form stays as it was read: Shared still off, and Make stores what it shows.
			assert.ok(await w.gone("[data-sessions-shared][data-checked]"), "kept: not shared");
			await browser.click("[data-things-add-thing] [data-things-make-go]");
			await browser.wait(`document.querySelector("[data-added]").textContent !== ""`);
			const thing = ids.thing(await browser.text("[data-added]"), SessionDefaultsKind);
			const store = await w.page.server.host.get(DefaultsStore, {}, context);
			const [stored] = (await store.defaults.ofSessionDefaults.page({ sessionDefaults: thing }, 1, context)).items;
			assert.equal(stored?.shared, false, "made as the form showed it");
			assert.deepEqual(browser.errors, []);
		} finally {
			await w.close();
		}
	});

	it("in a quiet place starts from the kind's defaults; one it can't read from the empty ones", async () => {
		const w = await pageWorld({ plugins: [THINGS_PROBE], as: "owner" });
		try {
			await knoloKeeps(w);
			const quiet = await w.workspace("Quiet", w.team);
			await w.store((store, ctx) => store.setDefaults({ workspace: quiet, showsThings: false }, ctx));
			// Knolo's keep new sessions from people above; hidden here, they are never read: the kind's own share them.
			assert.equal((await made(w, { w: quiet })).shared, true, "the kind's defaults, not Knolo's hidden ones");
			const other = await w.workspace("Other", w.team);
			assert.equal((await made(w, { w: other, overrides: "no-such-thing" })).shared, true, "the empty ones");
			assert.deepEqual(w.page.browser.errors, []);
		} finally {
			await w.close();
		}
	});
});
