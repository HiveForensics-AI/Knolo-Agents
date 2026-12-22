// The reader's account rows (`account-rows.tsx`) on page stand-ins (`things-stand-ins.tsx`: the things probe's
// `settings` and `person`): Knolo's Settings face opens with them under You (Profile with the reader's name and
// Preferences, no Sign-ins), each a link to the person's own modal route at that section over the face; a place below
// Knolo has none; the reader's own page shows them under Account with their Sign-ins after them; and in Share the reader's own party sheet leads to their account where
// another person's leads to that person's page.

import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { BACKGROUND_CONTEXT as context, type WorkspaceId } from "@knolo/roam/v1";
import { ids } from "@knolo/roam/v1/testing";
import type { PageStandIns, StandInPlace } from "@knolo/roam/v1/testing/page";
import { waitFor } from "@testing-library/dom";
import { sheetOf } from "./share-page.ts";
import { shareRow } from "./share-stand-ins.ts";
import { ANNA, KNOLO, PLACE, TEAM, thingsProbe } from "./things-stand-ins.tsx";

const kim = ids.person("kim");

/** Anna's and Kim's rows, set at `from`. */
function people(from: WorkspaceId | null) {
	return [
		shareRow({ kind: "person", person: ANNA }, "Anna", "admin", from),
		shareRow({ kind: "person", person: kim }, "Kim", "editor", from),
	];
}

/** Knolo > Team, Anna and Kim in Knolo's Share (Anna holding Share there) and in Team's from Knolo. */
const TREE: StandInPlace = {
	workspace: KNOLO,
	kind: ids.kind("knolo.things.knolo"),
	name: "Root",
	ticks: ["share"],
	people: people(null),
	children: [{ workspace: TEAM, kind: PLACE, name: "Team", ticks: [], people: people(KNOLO) }],
};

let page: PageStandIns | undefined;

afterEach(async () => {
	const opened = page;
	page = undefined;
	if (opened === undefined) return;
	try {
		assert.deepEqual(opened.errors, []);
	} finally {
		await opened.close(context);
	}
});

/** The element `selector` finds, once there. */
function present(selector: string): Promise<HTMLElement> {
	return waitFor(() => {
		const found = document.querySelector<HTMLElement>(selector);
		assert.ok(found !== null, `${selector} there`);
		return found;
	});
}

/** The address the link `selector` finds goes to. */
async function hrefOf(selector: string): Promise<string> {
	const row = await present(selector);
	const link = row.closest("a") ?? row.querySelector("a");
	assert.ok(link !== null, `${selector} is a link`);
	return decodeURIComponent(link.getAttribute("href") ?? "");
}

describe("the reader's account rows on stand-ins", () => {
	it("open Knolo's Settings face under You, each a link to the person's own modal route at its section", async () => {
		page = await thingsProbe("settings", {}, { tree: TREE, w: KNOLO });
		const profile = await present('[data-things-account] [data-things-account-row="profile"]');
		assert.match(profile.textContent ?? "", /Anna/);
		for (const section of ["profile", "preferences"])
			assert.match(
				await hrefOf(`[data-things-account-row="${section}"]`),
				new RegExp(`modal=knolo\\.chrome\\.me/${section}$`),
			);
	});

	it("show on no place below Knolo", async () => {
		page = await thingsProbe("settings", {}, { tree: TREE });
		await present("[data-things-workspace-settings] [data-things-head]");
		assert.ok(document.querySelector("[data-things-account]") === null, "no account rows");
	});

	it("show on the reader's own page under Account, their Sign-ins after them", async () => {
		page = await thingsProbe("person", { p: ANNA }, { tree: TREE });
		assert.match(await hrefOf('[data-things-account-row="sign-ins"]'), /modal=knolo\.chrome\.me\/sign-ins$/);
	});

	it("leave the sign-ins out of Knolo's Settings face", async () => {
		page = await thingsProbe("settings", {}, { tree: TREE, w: KNOLO });
		await present('[data-things-account] [data-things-account-row="preferences"]');
		assert.ok(document.querySelector('[data-things-account-row="sign-ins"]') === null, "no Sign-ins row");
	});

	it("are where the reader's own party sheet leads; another person's leads to their page", async () => {
		page = await thingsProbe("settings", {}, { tree: TREE, w: KNOLO });
		const anna = people(null)[0]!.partyKey;
		const kims = people(null)[1]!.partyKey;
		await page.user.click(await present(`[data-things-share] [data-things-share-row="${anna}"]`));
		await present(sheetOf(anna));
		const own = await present(`[data-things-party-open="${anna}"]`);
		assert.match(own.textContent ?? "", /Your account/);
		assert.match(await hrefOf(`[data-things-party-open="${anna}"]`), /modal=knolo\.chrome\.me\/profile$/);
		await page.user.keyboard("{Escape}");
		await waitFor(() => assert.ok(document.querySelector(sheetOf(anna)) === null, "closed"));
		await page.user.click(await present(`[data-things-share] [data-things-share-row="${kims}"]`));
		const other = await present(`[data-things-party-open="${kims}"]`);
		assert.match(other.textContent ?? "", /Kim/);
		assert.doesNotMatch(await hrefOf(`[data-things-party-open="${kims}"]`), /modal=/);
	});
});
