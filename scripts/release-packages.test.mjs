import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { getLockstepWorkspacePackages, getPublicWorkspacePackages } from "./release-packages.mjs";

function writeManifest(directory, manifest) {
	mkdirSync(directory, { recursive: true });
	writeFileSync(join(directory, "package.json"), `${JSON.stringify(manifest)}\n`);
}

test("lists the non-private direct subfolders and ignores nested package.json files", (t) => {
	const root = mkdtempSync(join(tmpdir(), "knolo-release-packages-"));
	t.after(() => rmSync(root, { recursive: true, force: true }));
	writeManifest(join(root, "tui"), { name: "@test/tui", version: "1.0.0" });
	writeManifest(join(root, "ai"), { name: "@test/ai", version: "1.0.0" });
	writeManifest(join(root, "evals"), { name: "@test/evals", version: "1.0.0", private: true });
	mkdirSync(join(root, "notes"));
	// Leftover build output, as scripts/build-binaries.sh writes it, with a copy of the package's manifest.
	writeManifest(join(root, "ai", "binaries", "darwin-arm64"), { name: "@test/ai", version: "0.9.0" });

	assert.deepEqual(getPublicWorkspacePackages(root), [
		{ directory: join(root, "ai"), name: "@test/ai", version: "1.0.0" },
		{ directory: join(root, "tui"), name: "@test/tui", version: "1.0.0" },
	]);
});

// Knolo Roam (apps/roam) is published by build-binaries.yml's publish-knolo-roam alone, from the tarball knolo-roam-release.yml
// packed: knolo's publish list (scripts/publish.mjs, preview-packages.mjs) reads `packages/*` only, never `apps/`.
test("the repository's publish list holds no app, Knolo Roam included", () => {
	const root = fileURLToPath(new URL("../packages", import.meta.url));
	const names = getPublicWorkspacePackages(root).map((pkg) => pkg.name);
	assert.ok(names.length > 0);
	assert.ok(!names.includes("@knolo/roam"), names.join(", "));
	assert.ok(getPublicWorkspacePackages(root).every((pkg) => !pkg.directory.includes("/apps/")));
});

test("the harness lockstep list excludes independently versioned Spawn packages", () => {
	const root = fileURLToPath(new URL("../packages", import.meta.url));
	const publicNames = getPublicWorkspacePackages(root).map((pkg) => pkg.name);
	const lockstepNames = getLockstepWorkspacePackages(root).map((pkg) => pkg.name);
	assert.ok(publicNames.includes("@knolo/agents"));
	assert.ok(publicNames.includes("@knolo/spawn"));
	assert.ok(!lockstepNames.includes("@knolo/agents"), lockstepNames.join(", "));
	assert.ok(!lockstepNames.includes("@knolo/spawn"), lockstepNames.join(", "));
	assert.ok(lockstepNames.includes("@knolo/agent"));
	assert.equal(new Set(getLockstepWorkspacePackages(root).map((pkg) => pkg.version)).size, 1);
});
