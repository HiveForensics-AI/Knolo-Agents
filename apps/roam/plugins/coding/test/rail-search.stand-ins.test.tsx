// The rail hosts the command menu independently of message search.

import assert from "node:assert/strict";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@knolo/roam/v1";
import { pageStandIns } from "@knolo/roam/v1/testing/page";
import { componentOf } from "@knolo/roam/v1/web";
import { CommandMenuButton } from "@knolo/roam/v1/web/commands";
import { waitFor } from "@testing-library/dom";
import { at, codingStandIns, DEPLOY_FIX, KNOLO, LOOSE, P3, sessionModels } from "../../../test/coding-stand-ins.tsx";
import { knoloKeysStandIn, menuClosed, menuRows, openMenu, pickRow } from "../../../test/command-menu-rows.ts";
import { onPlatform } from "../../../test/platform.ts";
import { SearchSection } from "../rail-search.tsx";

onPlatform("Win32");

it("places the menu button even when no plugin serves the menu opener", async () => {
	const page = await pageStandIns(
		{ components: [componentOf(CommandMenuButton, () => <span>Custom search</span>)] },
		context,
	);
	try {
		page.render(<SearchSection />);
		await page.screen.findByText("Custom search");
		assert.deepEqual(page.errors, []);
	} finally {
		await page.close(context);
	}
});

it("without Search, the rail and keyboard still offer commands and sessions across projects", async () => {
	const page = await codingStandIns(
		{
			address: at([KNOLO, LOOSE]),
			builtIns: ["commands", "sessions"],
			serve: [knoloKeysStandIn(), sessionModels()],
		},
		context,
	);
	try {
		await page.screen.findByRole("button", { name: "Search Knolo" });
		await openMenu(page, "New session");
		const commands = menuRows();
		assert.ok(!commands.includes("Search messages…"));
		await page.user.keyboard("{Escape}");
		await waitFor(menuClosed);
		await page.user.click(page.screen.getByRole("button", { name: "Search Knolo" }));
		const input = await waitFor(() => {
			const field = document.querySelector<HTMLInputElement>("[data-command-menu] input");
			assert.ok(field && field === document.activeElement);
			return field;
		});
		assert.deepEqual(menuRows(), commands);
		assert.ok(document.querySelector("[data-coding-search]") === null);
		await page.user.type(input, "deploy");
		await waitFor(() => assert.ok(menuRows().includes("Deploy fix")));
		assert.ok(!menuRows().some((title) => title.startsWith("Search messages")));
		assert.ok(document.querySelector("[data-command-group], [data-command-more]") === null);
		const session = document.querySelector('[data-command-row="Deploy fix"]');
		assert.ok(session?.textContent?.includes("p3"));
		assert.ok(session?.querySelector("time") === null, "session titles omit timestamps");
		await pickRow(page, "Deploy fix");
		await waitFor(() => assert.equal(page.history.url.split("?")[0], at([KNOLO, P3, DEPLOY_FIX]).split("?")[0]));
		assert.deepEqual(page.errors, []);
	} finally {
		await page.close(context);
	}
});
