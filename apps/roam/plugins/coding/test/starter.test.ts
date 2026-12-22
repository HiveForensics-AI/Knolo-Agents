// Knolo opening with the coding app (`starter.ts`): at the coding plugin's first start in a Knolo its pass sets Knolo's Opens
// with to the coding app while it is `null`, keeps any other view or app (the owner's choice), and writes its record
// either way, so a later start changes nothing: Knolo's Opens with changed afterwards (in Knolo's Settings) is kept across a
// restart. A Knolo in use the plugin is installed into gets the same rule. No workspace is made. On a fresh Knolo's page
// home's tiles list Coding, opening the app rooted at Knolo.

import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import {
	BACKGROUND_CONTEXT as context,
	defineFacet,
	type Facet,
	type KnoloRoamPrincipal,
	type OpensWith,
} from "@knolo/roam/v1";
import {
	BROWSER_SKIP,
	builtInPlugin,
	DESKTOP,
	ids,
	owner as machineOwner,
	openPage,
	PHONE,
	pluginFacet,
	thingsStore,
} from "@knolo/roam/v1/testing";
import { type SessionsServer, sessionsServer, withMachines, withModels } from "../../../test/sessions-server.ts";
import { opensWithOf, starterOpensWith } from "../../../test/starter-coding.ts";
import { eventually } from "../../../test/until.ts";
import { serveProject } from "../project.ts";
import codingServer from "../server.ts";
import { StarterStore, starterPass } from "../starter.ts";

/** The coding plugin's name. */
const NAME = ids.plugin("knolo.coding");

/** The coding plugin's facet without its starter: its kind alone, as before the plugin first started in this Knolo. */
const KINDS_ONLY: Facet<KnoloRoamPrincipal> = defineFacet((host) => serveProject(host));

/** The coding app, as an Opens with names it. */
const CODING: OpensWith = { kind: "app", app: ids.view("knolo.coding.app") };

let s: SessionsServer | undefined;

afterEach(() => s?.close());

/** A test server with the coding plugin's facet `facet`. */
async function serverWith(facet: Facet<KnoloRoamPrincipal>): Promise<SessionsServer> {
	s = await sessionsServer(context, [
		...(await withMachines(context)),
		...(await withModels(context)),
		await pluginFacet(builtInPlugin("tools"), "server", context),
		{ name: NAME, facet },
	]);
	return s;
}

/** Whether Knolo's record is written. */
async function decided(server: SessionsServer): Promise<boolean> {
	const store = await server.n.host.get(StarterStore, {}, context);
	return (await store.decided.one.page({ knolo: server.n.knolo }, 1, context)).items.length > 0;
}

/** Starts the real facet in place of what runs (a start of the plugin), then waits for its pass's record. */
async function startCoding(server: SessionsServer): Promise<void> {
	await server.n.world.reload(NAME, context, codingServer);
	await eventually(() => decided(server), Boolean);
}

/** Knolo's Opens with now. */
function knoloOpensWith(server: SessionsServer): Promise<OpensWith | undefined> {
	return opensWithOf(server.n.things, server.n.knolo, context);
}

describe("Knolo opening with the coding app", () => {
	it("is set once on a fresh Knolo, with the record, and no workspace is made", async () => {
		const server = await serverWith(codingServer);
		await starterOpensWith(server.n.things, server.n.knolo, context);
		await eventually(() => decided(server), Boolean);
		assert.deepEqual(
			server.n.world.rows("workspaces").map((row) => row.workspace),
			[server.n.knolo],
		);
	});

	it("is kept as the owner changed it, across another start", async () => {
		const server = await serverWith(codingServer);
		await starterOpensWith(server.n.things, server.n.knolo, context);
		await eventually(() => decided(server), Boolean);
		await server.n.things.setOpensWith({ workspace: server.n.knolo, opensWith: null }, context);
		await startCoding(server);
		// The start's pass runs asynchronous to the test, its end unseen where it changes nothing: one run to its end.
		await server.n.host.root((ctx) => starterPass(ctx), context);
		assert.equal(await knoloOpensWith(server), null);
	});

	it("is set in a Knolo in use the plugin is installed into, while Knolo opens with nothing", async () => {
		const server = await serverWith(KINDS_ONLY);
		assert.equal(await knoloOpensWith(server), null);
		await startCoding(server);
		assert.deepEqual(await knoloOpensWith(server), CODING);
	});

	it("keeps another view or app a Knolo in use opens with, the record written all the same", async () => {
		for (const mine of [
			{ kind: "view", view: ids.view("knolo.markdown-documents.document") },
			{ kind: "app", app: ids.view("acme.board.app") },
		] as const) {
			const server = await serverWith(KINDS_ONLY);
			await server.n.things.setOpensWith({ workspace: server.n.knolo, opensWith: mine }, context);
			await startCoding(server);
			assert.deepEqual(await knoloOpensWith(server), mine);
			await server.close();
			s = undefined;
		}
	});
});

describe("a fresh Knolo's coding app on the page", { skip: BROWSER_SKIP }, () => {
	for (const viewport of [DESKTOP, PHONE]) {
		const form = viewport.phone ? "phone" : "desktop";
		it(`is among the owner's app tiles at home and opens rooted at Knolo (${form})`, async () => {
			let knolo = "";
			const page = await openPage(
				{
					plugins: [],
					viewport,
					as: (server, ctx) =>
						server.host.root(async (rctx) => {
							const store = await thingsStore(server.host, rctx);
							knolo = store.knolo;
							await starterOpensWith(store, knolo as never, ctx);
							return {
								kind: "person",
								person: (await machineOwner(server, ctx)).person,
								name: "Anna",
							} as const;
						}, ctx),
				},
				context,
			);
			try {
				const { browser } = page;
				await page.open("/");
				const tile = `[data-home-app] [data-app-tile="coding"]`;
				await browser.wait(`document.querySelector(${JSON.stringify(tile)}) !== null`);
				// On a fresh Knolo the tile asks for a provider before opening Coding (`plugins/home/test/home-app.test.ts`).
				assert.equal(await browser.text(tile), "Coding");
				await page.open("/?app=knolo.coding.app");
				if (viewport.phone) {
					await browser.click("[data-coding-rail-open]");
					// The drawer slides in: a tap aimed while it moves lands elsewhere.
					await browser.settled("[data-coding-drawer]");
				}
				await browser.wait(`document.querySelector("[data-coding-rail='${knolo}']") !== null`);
				assert.equal(await browser.evaluate("location.pathname + location.search"), "/?app=knolo.coding.app");
				assert.deepEqual(browser.errors, []);
				assert.deepEqual(page.server.errors, []);
			} finally {
				await page.close(context);
			}
		});
	}
});
