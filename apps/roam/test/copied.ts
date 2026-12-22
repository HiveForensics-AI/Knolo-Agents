// A copy of this checkout's Knolo Roam (`apps/roam` without `dist`) that a test or a bench edits, base files included, and
// runs as `knolo-roam server` (testing.md rule 12): `<root>/apps/roam` beside the repository's `package.json` and
// `package-lock.json`, with `<root>/node_modules` a directory of links, `@knolo/roam` to the copy and every
// other entry to the repository's (linking the whole scope would resolve Knolo Roam to the checkout, and an edit of the
// copy would change nothing that runs). Removed by `remove`.
//
// pnpm keeps this package's dependencies in `apps/roam/node_modules`, including `@knolo/*`; the repository root
// `node_modules` holds the rest. Both are linked, and `@knolo/roam` always points at the copy.

import { cp, mkdir, mkdtemp, readdir, realpath, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** A copy of Knolo Roam: its `apps/roam`, and Node's arguments that run its command from source. */
export type CopiedApp = {
	/** The copy's `apps/roam`. */
	readonly app: string;
	/** Node's arguments that run the copy's command (with `launch` of `support.ts`). */
	readonly command: readonly string[];
	/** Removes the copy. */
	remove(): Promise<void>;
};

/** This checkout's `apps`. */
const APPS = fileURLToPath(new URL("../..", import.meta.url));

/** The repository's `node_modules`. */
const MODULES = fileURLToPath(new URL("../../../node_modules/", import.meta.url));

/** This package's `node_modules`, where pnpm links `@knolo/*` and other direct dependencies. */
const APP_MODULES = fileURLToPath(new URL("../node_modules/", import.meta.url));

/** Copies Knolo Roam into a new temporary directory, with its package links. */
export async function copyApp(): Promise<CopiedApp> {
	const root = await realpath(await mkdtemp(join(tmpdir(), "knolo-roam-copy-")));
	try {
		const app = join(root, "apps", "roam");
		const source = join(APPS, "roam");
		// Its release build (`dist`) stays behind: the copy runs from source. So does a packed release's folder
		// (`.packed-page-*`, test/build-release.test.ts), which another test process makes and removes in the checkout
		// while this copy runs: a copy that met it listed and then gone failed with ENOENT.
		const dist = resolve(source, "dist");
		const copied = (path: string): boolean => resolve(path) !== dist && !basename(path).startsWith(".packed-page-");
		await cp(source, app, { recursive: true, filter: copied });
		const modules = join(root, "node_modules");
		await mkdir(modules, { recursive: true });
		await linkExcept(MODULES, modules, "@knolo");
		await linkExcept(APP_MODULES, modules, "@knolo");
		const scope = join(modules, "@knolo");
		await mkdir(scope, { recursive: true });
		const knoloModules = await knoloScope();
		for (const entry of await readdir(knoloModules)) {
			const target = entry === "roam" ? app : await realpath(join(knoloModules, entry));
			await symlink(target, join(scope, entry));
		}
		// The repository's manifest and lockfile: a restart of the copy checks its lockfile against what is installed
		// (`start-check.ts`), the repository's `node_modules/.package-lock.json` through the links.
		for (const file of ["package.json", "package-lock.json"]) await cp(join(APPS, "..", file), join(root, file));
		return {
			app,
			command: ["--conditions=source", "--disable-warning=ExperimentalWarning", join(app, "src", "bin.ts")],
			remove: () => rm(root, { recursive: true, force: true }),
		};
	} catch (error) {
		await rm(root, { recursive: true, force: true });
		throw error;
	}
}

/** Links every entry of `from` into `to`, except `skip` and names already linked. */
async function linkExcept(from: string, to: string, skip: string): Promise<void> {
	let entries: string[];
	try {
		entries = await readdir(from);
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
		throw error;
	}
	const present = new Set(await readdir(to));
	for (const entry of entries) {
		if (entry === skip || present.has(entry)) continue;
		await symlink(join(from, entry), join(to, entry));
	}
}

/** Where `@knolo/*` is installed for this package: pnpm's `apps/roam/node_modules/@knolo`, else the repository root. */
async function knoloScope(): Promise<string> {
	for (const root of [APP_MODULES, MODULES]) {
		const scope = join(root, "@knolo");
		try {
			await readdir(scope);
			return scope;
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
		}
	}
	throw new Error("copyApp: no @knolo packages in apps/roam/node_modules or the repository node_modules");
}
