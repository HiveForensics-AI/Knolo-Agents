// Built-in plugin files must stay out of Knolo Roam's bases: editing a plugin or its contract reloads its facets, not the
// base. Check inputs under apps/roam, including dependencies installed there.

import assert from "node:assert/strict";
import { relative } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context } from "@knolo/chord/context";
import { buildBase, nodeBaseInputs, processConditions, WEB_PREFIX } from "@knolo/chord/surfaces";
import { WEB_ENTRY, WORKER } from "../src/install.ts";

/** This checkout's `apps/roam`. */
const APP = fileURLToPath(new URL("..", import.meta.url));

/** Of a base's files, Knolo Roam's own, relative to `apps/roam`, sorted. */
function ownFiles(inputs: ReadonlyMap<string, string>): string[] {
	return [...inputs.keys()]
		.filter((path) => !relative(APP, path).startsWith(".."))
		.map((path) => relative(APP, path))
		.sort();
}

// These packages install under apps/roam to resolve Knolo Roam's version of the Marked peer, and Knolo UI's React at
// Knolo Roam's version while p2 pins another at the root.
const PINNED = [
	"node_modules/@knolo/markdown/",
	"node_modules/@knolo/ui/",
	"node_modules/marked/",
	"node_modules/marked-cjk-friendly/",
];

/** Checks that a base's own files are the base's: under `src/` (and the page's pinned packages), no plugin's. */
function assertBase(files: readonly string[]): void {
	for (const file of files) {
		assert.ok(file.startsWith("src/") || PINNED.some((pinned) => file.startsWith(pinned)), `${file} is no base file`);
	}
}

describe("the bases", () => {
	it("the page's base bundle reads the base's files only", async () => {
		const base = await buildBase(WEB_ENTRY, "browser", WEB_PREFIX, {}, context);
		assertBase(ownFiles(base.inputs));
	});

	it("the session workers' base reads the base's files only", async () => {
		const inputs = await nodeBaseInputs(WORKER.entry, processConditions(WORKER.execArgv, undefined), context);
		assertBase(ownFiles(inputs));
	});

	it("the server's own code reads the base's files only", async () => {
		const bin = fileURLToPath(new URL("../src/bin.ts", import.meta.url));
		const inputs = await nodeBaseInputs(bin, processConditions(["--conditions=source"], undefined), context);
		assertBase(ownFiles(inputs));
	});
});
