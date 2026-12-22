// The plans of the canvas store's named queries (testing.md rule 6), as SQLite runs them: `items.ofBoard` and
// `items.above` read index `by_z` (each its first page and the page after a bookmark); neither sorts in a temporary
// B-tree.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { NodeSqliteDatabase } from "@knolo/chord/sqlite/node";
import {
	BACKGROUND_CONTEXT as context,
	createHost,
	type KnoloRoamPrincipal,
	openStore,
	Server,
	type Source,
	sqliteBackend,
} from "@knolo/roam/v1";
import { makeThing, Things } from "@knolo/roam/v1/server";
import { ids, thingsStore } from "@knolo/roam/v1/testing";
import { assertPlans, pages, recorded } from "../../../test/things/plans.ts";
import { RUNTIME, THINGS } from "../../../test/things/world.ts";
import { BoardKind, type ItemId, type NewItem } from "../contract.ts";
import canvasServer from "../server.ts";
import { CanvasStore } from "../store.ts";

/** A rectangle item `id`. */
function rect(id: string): NewItem {
	return {
		// A test's id, as a page mints one.
		id: id as ItemId,
		x: 0,
		y: 0,
		w: 1,
		h: 1,
		rotation: 0,
		style: { color: "ink", stroke: "thin", fill: "none" },
		body: { kind: "rect" },
	};
}

describe("the plans of the canvas store's queries", () => {
	it("read index `by_z`, and never sort", async () => {
		const recording = recorded(/knolo\.canvas\.store:/);
		const store = await openStore(sqliteBackend(new NodeSqliteDatabase(recording.database)), context);
		const host = createHost<KnoloRoamPrincipal>({
			address: Server(),
			principal: { kind: "server" },
			store,
			onError: (e) => assert.fail(e.kind),
		});
		try {
			await host.load([THINGS, RUNTIME, { name: "knolo.canvas", facet: canvasServer }], context);
			const { knolo } = await thingsStore(host, context);
			const by: Source = { kind: "plugin", plugin: ids.plugin("test.maker") };
			const { thing: board } = await makeThing(
				await host.get(Things, {}, context),
				BoardKind,
				{ name: "b", workspace: knolo, input: {}, by },
				context,
			);
			const canvasStore = await host.get(CanvasStore, {}, context);
			await canvasStore.add({ board, items: [rect("a"), rect("b")], author: { kind: "server" } }, context);
			await assertPlans(recording, [
				[
					"items.ofBoard",
					pages(canvasStore.items.ofBoard, { board }),
					"knolo.canvas.store:knolo.canvas.items:by_z",
				],
				[
					"items.above",
					pages(canvasStore.items.above, { board, after: -1 }),
					"knolo.canvas.store:knolo.canvas.items:by_z",
				],
			]);
		} finally {
			await host.close(context);
			await store.close(context);
		}
	});
});
