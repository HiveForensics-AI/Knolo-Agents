// The plugin roots `knolo-roam plugin new` never writes in (`src/plugin-kit/roots.ts`): the shipped root, the device
// policy's folders, and the selected Knolo's owner roots and sources root, each as the disk spells it, also when not made
// yet (its nearest existing folder's real path and the names below it) and when the device policy turned the owner
// roots off.

import assert from "node:assert/strict";
import { mkdir, mkdtemp, realpath, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@knolo/roam/v1";
import { inOneDirectory } from "../src/files.ts";
import { PLUGINS } from "../src/install.ts";
import { pluginRootsToAvoid } from "../src/plugin-kit/roots.ts";
import { NO_PLUGIN_POLICY, type PluginPolicy } from "../src/plugin-policy.ts";

describe("the plugin roots to avoid", () => {
	it("are the shipped root, the device policy's folders, the selected Knolo's roots, each as the disk spells it", async (t) => {
		const dir = await realpath(await mkdtemp(join(tmpdir(), "knolo-roam-roots-")));
		t.after(() => rm(dir, { recursive: true, force: true }));
		await mkdir(join(dir, "real"));
		// The Knolo's folder through a link, its roots not made yet.
		await symlink(join(dir, "real"), join(dir, "linked"));
		const admin = join(dir, "admin");
		await mkdir(admin);
		const policy: PluginPolicy = {
			...NO_PLUGIN_POLICY,
			ownFolder: { on: false, origin: undefined },
			sources: {
				specs: [
					{ spec: { kind: "dir", path: admin }, request: `dir:${admin}`, label: admin, folder: "repositories" },
				],
				origin: undefined,
			},
		};
		const roots = await pluginRootsToAvoid(inOneDirectory(join(dir, "linked", "knolo")), policy, context);
		for (const root of [
			await realpath(PLUGINS),
			admin,
			join(dir, "real", "knolo", "plugins"),
			join(dir, "real", "knolo", "plugin-sources"),
		])
			assert.ok(roots.includes(root), `${root} in ${roots.join(", ")}`);
	});
});
