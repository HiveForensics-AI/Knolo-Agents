// The Settings face's 🔒 line of a lock from the Knolo's own `knolo.json` (`file-policy-lines.tsx`) across a reload of the
// things plugin's page facet while it shows (a copy of the plugin edited and applied): Knolo's coding tools locked, the
// owner on their Settings sees the line; an edit of the line's component applied (its element marked), the new code
// draws it with the same words, with no error on the page or the server. Desktop. Skipped without `KNOLO_ROAM_BROWSER_TESTS=1`
// and `CHROMIUM_BIN`.

import assert from "node:assert/strict";
import { cp, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, until } from "@knolo/roam/v1";
import { OneThing } from "@knolo/roam/v1/server";
import { BROWSER_SKIP, DESKTOP, ids, openPage, owner, within } from "@knolo/roam/v1/testing";
import { applyMarked, knoloSettings, press } from "../../../test/page-tools.ts";
import { lockedOn } from "../../../test/things/kind-server.ts";

/** The things plugin's folder: copied for the case, which edits the copy. */
const THINGS = fileURLToPath(new URL("../", import.meta.url));

/** The coding tools kind's name (the tools plugin's contract is no import of the things plugin's tests). */
const CODING_TOOLS = "knolo.tools.coding";

/** The agent tools' interface, whose group in Knolo's Settings holds the coding tools. */
const AGENT_TOOLS = "knolo.harness.agent-tools";

/** Knolo's coding tools' lock line, as a page expression. */
const LINE_ELEMENT = `document.querySelector('[data-things-policy-line="knolo"]')`;

/** Whether the line shows, as a page expression. */
const LINE = `${LINE_ELEMENT} !== null`;

/** The line as the new code draws it (its mark), as a page expression. */
const MARKED = `document.querySelector('[data-things-policy-line="knolo"][data-reloaded="1"]')`;

describe("the Settings face's lock line, across a reload of the things page facet", { skip: BROWSER_SKIP }, () => {
	it("is drawn by the new code once an edit of its component is applied (desktop)", async () => {
		const dir = await mkdtemp(join(tmpdir(), "knolo-roam-things-copy-"));
		const copy = join(dir, "things");
		await cp(THINGS, copy, { recursive: true, filter: (path) => basename(path) !== "test" });
		const page = await openPage(
			{ plugins: [], shipped: [copy], leaveOut: ["things"], as: owner, viewport: DESKTOP },
			context,
		);
		try {
			const kinds = { [CODING_TOOLS]: { value: { disabled: ["bash"] }, lock: true } };
			await writeFile(join(page.server.dataDir, "knolo.json"), JSON.stringify({ kinds }), { mode: 0o600 });
			await lockedOn(page.server.host, ids.kind(CODING_TOOLS), "in force");
			// Knolo's coding tools' own Settings face, from their row in Knolo's Settings (in the agent tools' closed group).
			const one = await page.server.host.get(OneThing, { kind: ids.kind(CODING_TOOLS) }, context);
			const tools = await until(one.thing, (id) => id !== "", within("Knolo's coding tools", context));
			one.release();
			await page.open(await knoloSettings(page));
			await press({ page }, `[data-things-list] [data-things-interface-group="${AGENT_TOOLS}"]`);
			await press({ page }, `[data-things-list] [data-things-kind-item="${tools}"]`);
			await page.browser.wait(LINE);
			const words = await page.browser.evaluate<string>(`${LINE_ELEMENT}.textContent`);
			await applyMarked(
				page,
				copy,
				"things",
				"file-policy-lines.tsx",
				'data={{ "data-things-policy-line": policy.lock.by }}',
			);
			await page.browser.wait(`${MARKED} !== null`);
			assert.equal(
				await page.browser.evaluate<string>(`${MARKED}.textContent`),
				words,
				"the new code's line, same words",
			);
			assert.deepEqual(page.browser.errors, []);
			assert.deepEqual(page.server.errors, []);
		} finally {
			await page.close(context);
			await rm(dir, { recursive: true, force: true });
		}
	});
});
