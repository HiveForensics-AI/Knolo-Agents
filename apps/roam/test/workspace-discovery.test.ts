// Workspace discovery for the Roam release walk: pnpm links packages under the consuming app, not the repository root.

import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it, type TestContext } from "node:test";
import {
	clearWorkspaceIndexCache,
	loadWorkspaceIndex,
	REPOSITORY,
	workspacePackage,
} from "../scripts/build-release.ts";
import { workspaceDependencies } from "../scripts/release-local.ts";

async function tempDir(t: TestContext): Promise<string> {
	const dir = await realpath(await mkdtemp(join(tmpdir(), "knolo-roam-workspace-")));
	t.after(() => rm(dir, { recursive: true, force: true }));
	return dir;
}

describe("Roam workspace discovery", () => {
	it("finds @knolo/env from the declared pnpm workspace without a root node_modules link", async () => {
		clearWorkspaceIndexCache(REPOSITORY);
		const found = await workspacePackage("@knolo/env");
		assert.ok(found, "the workspace index resolves @knolo/env");
		assert.equal(found?.name, "@knolo/env");
		assert.match(found?.directory ?? "", /packages\/env$/);
		const roam = JSON.parse(await readFile(join(REPOSITORY, "apps/roam/package.json"), "utf8")) as {
			dependencies: Record<string, string>;
		};
		const workspace = await workspaceDependencies(roam.dependencies);
		assert.ok(
			workspace.some((entry) => entry.name === "@knolo/env"),
			"release discovery includes @knolo/env",
		);
		assert.equal(workspace.filter((entry) => entry.name === "@knolo/env").length, 1);
	});

	it("resolves a package when only the consuming package has a link", async (t) => {
		const repository = await tempDir(t);
		await writeFile(
			join(repository, "pnpm-workspace.yaml"),
			["packages:", "  - packages/*", "  - apps/*", ""].join("\n"),
		);
		await mkdir(join(repository, "packages/env"), { recursive: true });
		await mkdir(join(repository, "apps/consumer/node_modules/@knolo"), { recursive: true });
		await writeFile(
			join(repository, "packages/env/package.json"),
			JSON.stringify({ name: "@knolo/env", version: "1.11.1", dependencies: {} }),
		);
		await writeFile(
			join(repository, "apps/consumer/package.json"),
			JSON.stringify({
				name: "@knolo/consumer",
				version: "1.11.1",
				dependencies: { "@knolo/env": "1.11.1" },
			}),
		);
		await symlink(join(repository, "packages/env"), join(repository, "apps/consumer/node_modules/@knolo/env"));
		clearWorkspaceIndexCache(repository);
		const found = await workspacePackage("@knolo/env", repository);
		assert.equal(found?.directory, await realpath(join(repository, "packages/env")));
		const index = await loadWorkspaceIndex(repository);
		assert.equal(index.get("@knolo/consumer")?.dependencies["@knolo/env"], "1.11.1");
	});

	it("rejects duplicate workspace package names", async (t) => {
		const repository = await tempDir(t);
		await writeFile(join(repository, "pnpm-workspace.yaml"), ["packages:", "  - packages/*", ""].join("\n"));
		await mkdir(join(repository, "packages/one"), { recursive: true });
		await mkdir(join(repository, "packages/two"), { recursive: true });
		await writeFile(
			join(repository, "packages/one/package.json"),
			JSON.stringify({ name: "@knolo/dup", version: "1.0.0" }),
		);
		await writeFile(
			join(repository, "packages/two/package.json"),
			JSON.stringify({ name: "@knolo/dup", version: "1.0.0" }),
		);
		clearWorkspaceIndexCache(repository);
		await assert.rejects(loadWorkspaceIndex(repository), /duplicate workspace package @knolo\/dup/);
	});
});
