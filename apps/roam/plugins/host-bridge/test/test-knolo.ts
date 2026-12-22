// The browser suites' Knolo: Knolo Roam's real server and a browser signed in there as the machine's owner, as `openPage`
// signs a page in (a sign-in of the sign-in plugin, its token in the origin's `localStorage`). `editedKnolo` runs on a
// copy of the built-in plugins a test edits and applies; it builds every plugin afresh, so only a suite that edits
// takes it.

import { cp, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { type Context, SIGN_IN_STORAGE, until } from "@knolo/roam/v1";
import { SignIns } from "@knolo/roam/v1/server/sign-in";
import { Browser, owner, type TestServer, testServer, thingsStore, within } from "@knolo/roam/v1/testing";

/**
 * The guard of a setup or a case whose work is builds (a Knolo's start, an apply): seconds in a checkout, about 170 s in
 * the fresh copy of Knolo Roam the mutation check runs, whose first apply builds cold. A hang still fails it.
 */
export const BUILDS = { timeout: 600_000 };

/** A started Knolo: its server, a browser signed in there, and their close. */
export type TestKnolo = {
	readonly server: TestServer;
	readonly browser: Browser;
	/** Where the server serves the page: `http://127.0.0.1:<port>`. */
	readonly origin: string;
	/**
	 * A page of the Knolo's the suites open and move through: Knolo's Settings face (`/w/<knolo>/settings`), drawn in the main
	 * area by no app, its address never corrected, so the routes it reports are exactly the moves made.
	 */
	readonly page: string;
	/** Closes the browser, then the server. */
	close(context: Context): Promise<void>;
};

/** A started Knolo whose host-bridge plugin is a copy, which a test edits; the other built-ins are the checkout's. */
export type EditedKnolo = TestKnolo & {
	/** The folder holding the copy of the host-bridge plugin (`host-bridge`) the server loads. */
	readonly builtIn: string;
	/** Rewrites the copy's file `path` (`host-bridge/...`) with `edit`, and applies it. */
	edit(path: string, edit: (source: string) => string, context: Context): Promise<void>;
};

/**
 * Starts a Knolo on the checkout's built-in plugins and a browser signed in as its owner; `leaveOut` names built-in
 * folders the Knolo runs without.
 */
export async function testKnolo(
	context: Context,
	leaveOut: readonly string[] = [],
	plugins: readonly string[] = [],
): Promise<TestKnolo> {
	return signedIn(await testServer({ leaveOut, plugins }, context), context);
}

/** The checkout's host-bridge plugin, which `editedKnolo` copies. */
const HOST_BRIDGE = fileURLToPath(new URL("../", import.meta.url));

/** Starts a Knolo on a copy of the host-bridge plugin (its tests left out) and a browser signed in as its owner. */
export async function editedKnolo(context: Context): Promise<EditedKnolo> {
	const root = await realpath(await mkdtemp(join(tmpdir(), "knolo-roam-host-bridge-")));
	const builtIn = join(root, "built-in");
	try {
		const copy = join(builtIn, "host-bridge");
		await cp(HOST_BRIDGE, copy, { recursive: true, filter: (path) => basename(path) !== "test" });
		const knolo = await signedIn(await testServer({ shipped: [copy], leaveOut: ["host-bridge"] }, context), context);
		return {
			...knolo,
			builtIn,
			edit: async (path, edit, ctx) => {
				const file = join(builtIn, path);
				await writeFile(file, edit(await readFile(file, "utf8")));
				await until(knolo.server.plugins, (state) => state.dirty.length > 0, within("the edit seen", ctx));
				await knolo.server.apply(ctx);
			},
			close: async (ctx) => {
				try {
					await knolo.close(ctx);
				} finally {
					await rm(root, { recursive: true, force: true });
				}
			},
		};
	} catch (error) {
		await rm(root, { recursive: true, force: true });
		throw error;
	}
}

/** `server` with a browser signed in there as its owner; closes `server` when that fails. */
async function signedIn(server: TestServer, context: Context): Promise<TestKnolo> {
	let browser: Browser | undefined;
	try {
		const { person, name } = await owner(server, context);
		const issued = await server.host.root(
			async (ctx) =>
				(await ctx.get(SignIns, {})).issue(
					{ person, name, provider: "test", subject: person, label: "browser test", kind: "browser" },
					ctx,
				),
			context,
		);
		const { knolo } = await thingsStore(server.host, context);
		browser = await Browser.start();
		const origin = `http://127.0.0.1:${server.port}`;
		// Storage is the origin's: one document of the origin keeps the token, then every page there signs in with it.
		await browser.open(`${origin}/_knolo-roam/signed-in`);
		await browser.evaluate(
			`localStorage.setItem(${JSON.stringify(SIGN_IN_STORAGE)}, ${JSON.stringify(issued.token)})`,
		);
		const opened = browser;
		return {
			server,
			browser: opened,
			origin,
			page: `/w/${knolo}/settings`,
			close: async (ctx) => {
				try {
					await opened.close();
				} finally {
					await server.close(ctx);
				}
			},
		};
	} catch (error) {
		await browser?.close().catch(() => {});
		await server.close(context);
		throw error;
	}
}
