// The bridge without Mentions (`web.tsx`), in Chromium (only when asked: `KNOLO_ROAM_BROWSER_TESTS=1` with `CHROMIUM_BIN`), on
// Knolo Roam's real server: the handshake's object reads no other plugin's registry, so a Knolo without Mentions still
// uncovers an app's window; a drag offers none without Mentions, Mentions' files once it came, none once it went, and
// them again once it is back, through the bridge's own drag reader, the bridge staying the one it started.

import assert from "node:assert/strict";
import { cp, rename } from "node:fs/promises";
import { basename, join } from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, until } from "@knolo/roam/v1";
import { BROWSER_SKIP, DESKTOP, within } from "@knolo/roam/v1/testing";
import { AppPage, areas } from "./app-page.ts";
import { BUILDS, type TestKnolo, testKnolo } from "./test-knolo.ts";

/** The checkout's Mentions plugin, which the drag's case copies. */
const MENTIONS = fileURLToPath(new URL("../../mentions/", import.meta.url));

describe("the bridge without Mentions", { skip: BROWSER_SKIP }, () => {
	let knolo: TestKnolo;
	let app: AppPage;

	before(async () => {
		knolo = await testKnolo(context, ["mentions"]);
		app = new AppPage(knolo);
	}, BUILDS);

	after(async () => {
		await knolo?.close(context);
	});

	it("says hello and ready to the app", async () => {
		await app.open(areas(DESKTOP.width));
		await app.ready();
		assert.deepEqual(
			(await app.sent()).map(({ kind }) => kind),
			["hello", "ready"],
		);
	});
});

describe("a drag's mention files across Mentions coming, going and coming back", { skip: BROWSER_SKIP }, () => {
	// The built-ins without Mentions; a copy of Mentions alone goes into the owner's plugin folder and out of it (the
	// owner's root: a plugin gone from it is no failure), so only that copy builds at an apply.
	let knolo: TestKnolo;
	let app: AppPage;

	before(async () => {
		knolo = await testKnolo(context, ["mentions"]);
		app = new AppPage(knolo);
	}, BUILDS);

	after(async () => {
		await knolo?.close(context);
	});

	/**
	 * A page expression: a drag of a file mention starting on the page, answering the names of the files the page
	 * offered its app for it (`null`: no offer).
	 */
	const drag = () => {
		// The Knolo's workspace, as the suites' page names it (`/w/<knolo>/settings`).
		const from = knolo.page.split("/")[2];
		return `(() => {
			const before = window.__sent.length;
			const transfer = new DataTransfer();
			transfer.setData("application/x-knolo-mentions+json", JSON.stringify({
				origin: location.origin,
				from: ${JSON.stringify(from)},
				mentions: [{ kind: "mention", type: "knolo.files.file", subject: { machine: "m1", path: "/home/anna/notes.md" }, label: "notes.md" }],
			}));
			document.body.dispatchEvent(new DragEvent("dragstart", { dataTransfer: transfer, bubbles: true }));
			const offer = window.__sent.slice(before).find((message) => message.kind === "drag");
			return offer === undefined ? null : offer.files.map((file) => file.name);
		})()`;
	};

	/** Where the copy of Mentions waits while it isn't in the owner's plugin folder. */
	const away = () => join(knolo.server.dataDir, "mentions-away");

	/** Applies once the watcher saw the owner's plugin folder change (a plugin gone or come). */
	const applied = async () => {
		await until(knolo.server.plugins, (state) => state.set, within("the change seen", context));
		await knolo.server.apply(context);
	};

	it(
		"offers none without Mentions, the mention's file once it came, none once it went, the file again once back, with one bridge",
		BUILDS,
		async () => {
			await app.open(areas(DESKTOP.width), DESKTOP, { capabilities: ["pointer", "fileDrag"] });
			await app.ready();
			assert.equal(await knolo.browser.evaluate(drag()), null);

			// Installed as one of Knolo's own plugins (it is named `knolo.mentions`), into the root of them.
			await cp(MENTIONS, join(knolo.server.shippedRoot, "mentions"), {
				recursive: true,
				filter: (path) => basename(path) !== "test",
			});
			await applied();
			// The page takes the apply's scripts after the apply answered.
			await knolo.browser.wait(`${drag()}?.[0] === "notes.md"`);
			await rename(join(knolo.server.shippedRoot, "mentions"), away());
			await applied();
			await knolo.browser.wait(`${drag()} === null`);
			await rename(away(), join(knolo.server.shippedRoot, "mentions"));
			await applied();
			await knolo.browser.wait(`${drag()}?.[0] === "notes.md"`);

			const kinds = (await app.sent()).map(({ kind }) => kind);
			assert.equal(kinds.filter((kind) => kind === "hello").length, 1, "one bridge throughout");
			assert.ok(!kinds.includes("bye"));
		},
	);
});
