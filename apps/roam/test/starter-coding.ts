// Knolo opening with the coding app (`starter.ts`), as the tests wait for it: the coding plugin's starter pass sets Knolo's
// Opens with at its own start, asynchronous to the test's.

import type { Context, OpensWith, WorkspaceId } from "@knolo/roam/v1";
import type { TestThings } from "@knolo/roam/v1/testing";
import { eventually } from "./until.ts";

/** Knolo's Opens with, as the store has it. */
export async function opensWithOf(
	store: TestThings,
	knolo: WorkspaceId,
	context: Context,
): Promise<OpensWith | undefined> {
	return (await store.workspace(knolo, context))?.opensWith;
}

/** Waits until the starter pass made `knolo` open with the coding app. */
export async function starterOpensWith(store: TestThings, knolo: WorkspaceId, context: Context): Promise<void> {
	await eventually(
		() => opensWithOf(store, knolo, context),
		(opensWith) => opensWith?.kind === "app" && opensWith.app === "knolo.coding.app",
	);
}
