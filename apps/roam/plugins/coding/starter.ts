// Knolo opens with the coding app (target §20, §21): at the coding plugin's first start in a Knolo, Knolo's Opens with is set
// to the coding app if it is still `null`; any other view or app, the owner's choice, is kept.
// The plugin's record is written in every case, so a later change in Knolo's Settings is never undone. The read and the
// set are two steps: an owner changing Opens with at the very instant of the first start could be overwritten, which
// is out of scope (no conditional write for it).

import {
	type Ctx,
	contribute,
	eq,
	type FacetHost,
	type KnoloRoamPrincipal,
	method,
	obj,
	queries,
	query,
	Workspace,
	WorkspaceId,
	withTicks,
} from "@knolo/roam/v1";
import { Things } from "@knolo/roam/v1/server";
import { CodingApp, codingPlugin } from "./plugin.ts";

/** The record that Knolo's Opens with was decided (set to the coding app, or kept): one row per Knolo. */
const Rows = codingPlugin.table("starter", {
	version: 1,
	columns: { knolo: WorkspaceId },
	key: ["knolo"],
});

/** The starter's record: Knolo's row, and its write. Server code of this plugin only: it checks no caller. */
export const StarterStore = codingPlugin.local("starter-store", {
	version: 1,
	params: {},
	members: {
		/** Knolo `knolo`'s record (none: not decided yet). */
		decided: queries(obj({ knolo: WorkspaceId }), { one: obj({ knolo: WorkspaceId }) }),
		/** Records that Knolo `knolo`'s Opens with was decided. */
		decide: method(obj({ knolo: WorkspaceId })),
	},
});

/** Serves the starter's record and its pass on `host`. */
export function serveStarter(host: FacetHost<KnoloRoamPrincipal>): void {
	host.serve(StarterStore, (_params, self) => {
		const rows = self.table(Rows);
		return {
			decided: self.queries(
				rows,
				{ map: ({ knolo }) => ({ knolo }) },
				{ one: ({ knolo }: { knolo: WorkspaceId }) => query(Rows).where((row) => eq(row.knolo, knolo)) },
			),
			decide: ({ knolo }, ctx) =>
				self.tx(async (tx) => {
					tx.put(rows, { knolo });
					return null;
				}, ctx),
		};
	});
	contribute(host, codingPlugin.id("starter"), (self) => {
		// Once at the start; a pass that throws runs again after the backoff.
		self.onLive((ctx) => starterPass(ctx));
		return {};
	});
}

/** The pass (see the file's head); the tests run it to its end. */
export async function starterPass(ctx: Ctx<KnoloRoamPrincipal>): Promise<void> {
	const things = await ctx.get(Things, {});
	const store = await ctx.get(StarterStore, {});
	const knolo = await things.knolo({}, ctx);
	if ((await store.decided.one.page({ knolo }, 1, ctx)).items.length > 0) return;
	const ref = await ctx.get(Workspace, { workspace: knolo });
	try {
		const info = ref.info.value;
		// The server is let in on Knolo with every tick (its Rename gives `setOpensWith`).
		if (info.opensWith === null)
			await withTicks(ref, "rename")!.setOpensWith({ opensWith: { kind: "app", app: CodingApp } }, ctx);
	} finally {
		ref.release();
	}
	await store.decide({ knolo }, ctx);
}
