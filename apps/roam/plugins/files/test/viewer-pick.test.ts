// Which viewers a file shows by (`viewer-pick.ts`): the registered ones listing its extension, in plugin order (the
// registry's), then the text viewer unless one of them holds bytes; a file none lists, or without an extension, by
// the text viewer alone; nothing registered yet, the same.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { TableItem } from "@knolo/roam/v1";
import type { FileViewer } from "../contract.web.ts";
import { listedViewers, viewersOf } from "../viewer-pick.ts";

const Viewer = () => null;
const title = { namespace: "test", key: "viewer", params: [] };

/** A viewer named `viewer` listing `extensions`, holding `holds`. */
function viewer(name: string, extensions: readonly string[], holds: FileViewer["holds"]): FileViewer {
	return { viewer: name, title, extensions, holds, component: Viewer };
}

const TEXT = viewer("knolo.files.text", [], "text");
const PICTURE = viewer("knolo.files.picture", ["png", "svg"], "bytes");
const PAGE = viewer("knolo.files.page", ["html"], "text");
const DRAWING = viewer("knolo.draw.svg", ["svg"], "text");
const MARKDOWN = viewer("knolo.md.preview", ["md"], "text");

/** The registry's value over `viewers`, in their order (plugin order). */
function registry(...viewers: readonly FileViewer[]): ReadonlyMap<string, TableItem<FileViewer>> {
	return new Map(viewers.map((each) => [each.viewer, { value: each, plugin: each.viewer }]));
}

const names = (viewers: readonly FileViewer[]) => viewers.map((each) => each.viewer);

describe("the viewers of a file", () => {
	it("are the ones listing its extension, then the text viewer for a file that holds text", () => {
		const registered = registry(PICTURE, PAGE, MARKDOWN);
		assert.deepEqual(names(viewersOf("index.HTML", registered, TEXT)), ["knolo.files.page", "knolo.files.text"]);
		assert.deepEqual(names(viewersOf("notes.md", registered, TEXT)), ["knolo.md.preview", "knolo.files.text"]);
	});

	it("leave the text viewer out when one holds bytes", () => {
		assert.deepEqual(
			names(viewersOf("shot.png", registry(PICTURE, PAGE), TEXT)),
			["knolo.files.picture"],
			"a picture's text means nothing",
		);
		assert.deepEqual(names(viewersOf("logo.svg", registry(DRAWING, PICTURE), TEXT)), [
			"knolo.draw.svg",
			"knolo.files.picture",
		]);
	});

	it("are the text viewer alone for a file none lists, one without an extension, or before the registry", () => {
		assert.deepEqual(names(viewersOf("a.txt", registry(PICTURE), TEXT)), ["knolo.files.text"]);
		assert.deepEqual(names(viewersOf("Makefile", registry(PICTURE), TEXT)), ["knolo.files.text"]);
		assert.deepEqual(names(viewersOf("shot.png", undefined, TEXT)), ["knolo.files.text"]);
		assert.deepEqual(listedViewers("a.txt", registry(PICTURE)), [], "none listed: no preview in place");
	});
});
