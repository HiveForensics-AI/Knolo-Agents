// The placing view's header and its notice in the composer (`composer.tsx`, `ComposerProps.header` and `notice`) on
// page stand-ins: its header above the field first, before the composer's own notices; the notice read by its words,
// so a placing view that renders again with new objects of the same words (each piece of a streaming answer) and the
// same header renders not the composer's root; new words show; the notice's × calls the newest `onClose`.

import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@knolo/roam/v1";
import { ids } from "@knolo/roam/v1/testing";
import { type PageStandIns, pageStandIns } from "@knolo/roam/v1/testing/page";
import { Notice } from "@knolo/ui";
import { waitFor } from "@testing-library/dom";
import { MessageComposer } from "../composer.tsx";

const knolo = ids.workspace("knolo");
const anna = ids.person("anna");

/** Where the composer is: a workspace, no session. */
const WHERE = { workspace: knolo };

/** The placing view's header, a notice, one element across renders, as a placing view memoizes it. */
const HEADER = (
	<Notice.Root data-composer-state="" live={false} semantic="warning">
		<Notice.Title>No model to answer</Notice.Title>
	</Notice.Root>
);

describe("the placing view's header and notice", () => {
	let page: PageStandIns;

	beforeEach(async () => {
		page = await pageStandIns(
			{
				tree: { workspace: knolo, kind: ids.kind("knolo.things.knolo"), name: "Root" },
				as: { person: anna, name: "Anna" },
			},
			context,
		);
		// jsdom has no animations; the composer's scroller asks for them.
		Element.prototype.getAnimations = () => [];
	});

	afterEach(async () => {
		await page.close(context);
	});

	it("its header comes first; new objects of the same words render not the composer's root; new words show; × calls the newest onClose", async () => {
		const closed: string[] = [];
		const view = (pass: string, text: string) => (
			<MessageComposer
				draft="notice-test"
				where={WHERE}
				send={async () => null}
				notice={{ text, onClose: () => closed.push(pass) }}
				header={HEADER}
			/>
		);
		page.render(view("first", "Refused"));
		await waitFor(() => assert.ok(document.body.textContent?.includes("Refused")));
		assert.deepEqual(
			[...document.querySelectorAll("[data-composer-state], [data-notice]")].map((notice) => notice.textContent),
			["No model to answer", "Refused"],
			"the placing view's header first, then its notice",
		);
		page.rendered("DraftRoot");
		page.render(view("second", "Refused"));
		await new Promise((resolve) => setTimeout(resolve, 20));
		assert.deepEqual(page.rendered("DraftRoot"), [], "the same words: the root renders not");
		page.render(view("third", "Refused again"));
		await waitFor(() => assert.ok(document.body.textContent?.includes("Refused again")));
		await page.user.click(document.querySelector('[data-notice="negative"] button')!);
		await waitFor(() => assert.deepEqual(closed, ["third"]));
	});
});
