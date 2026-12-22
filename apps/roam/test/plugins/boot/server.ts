// The boot smoke's plugin (`test/boot.test.ts`), in a launched Knolo's user root: the command `boot.document` makes a
// document in Knolo by server code, as a plugin does (`makeThing`), and answers its id and Knolo's. Knolo's id is not offered to
// a plugin's server code before the roots' reader (`rootsOf`, KNOLO-1248), so the test reads it from the launched
// store and leaves it in the data directory's `boot-knolo`.

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { contribute, defineFacet, type PluginName, plugin, type WorkspaceId } from "@knolo/roam/v1";
import { DocumentKind } from "@knolo/roam/v1/markdown-documents";
import { makeThing, ServerCommands, ServerRuntime, Things } from "@knolo/roam/v1/server";

export default defineFacet((host) => {
	contribute(host, plugin("roam-test-boot").id("document"), (self) => {
		const runtime = self.registry(ServerRuntime);
		const things = self.get(Things, {});
		self.contribute(ServerCommands, {
			name: "boot.document",
			run: async (ctx) => {
				const knolo = (await readFile(join(runtime.value.dataDir, "boot-knolo"), "utf8")).trim();
				const { thing } = await makeThing(
					things,
					DocumentKind,
					{
						workspace: knolo as WorkspaceId,
						name: "Boot",
						input: {},
						// Its own plugin name: the name the test server loads it by.
						by: { kind: "plugin", plugin: "roam-test-boot" as PluginName },
					},
					ctx,
				);
				return { knolo, document: thing };
			},
		});
	});
});
