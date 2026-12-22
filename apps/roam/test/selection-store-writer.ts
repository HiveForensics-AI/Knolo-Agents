// A process that writes the selection store as the server does and dies by SIGKILL, for `selection-store.test.ts`:
// `node selection-store-writer.ts <store> after` commits two switches, then dies; `... before` commits one, starts a
// second and dies before it commits.

import { createHost } from "@knolo/chord";
import { BACKGROUND_CONTEXT as context } from "@knolo/chord/context";
import { defineFacet, Server } from "@knolo/roam/v1";
import { ids } from "@knolo/roam/v1/testing";
import { callerKey, SERVER } from "../src/app.ts";
import { openPrivateStore } from "../src/files.ts";
import { PluginStateStore, servePluginStateStore } from "../src/selection-store.ts";

const [file, when] = process.argv.slice(2);
const host = createHost({
	address: Server(),
	principal: SERVER,
	principalKey: callerKey,
	store: await openPrivateStore(file!, context),
	onError: (error) => console.error(error),
});
await host.load(
	[
		{
			name: "knolo.server",
			facet: defineFacet((facetHost) => servePluginStateStore(facetHost, { current: () => true })),
		},
	],
	context,
);
const store = await host.get(PluginStateStore, {}, context);
await store.switch({ switches: [{ plugin: ids.plugin("knolo.ssh"), on: false }] }, context);
if (when === "after") {
	await store.switch({ switches: [{ plugin: ids.plugin("knolo.ports"), on: true }] }, context);
} else {
	// Started, never awaited: the process dies before its commit.
	void store.switch({ switches: [{ plugin: ids.plugin("knolo.ports"), on: true }] }, context);
}
process.kill(process.pid, "SIGKILL");
