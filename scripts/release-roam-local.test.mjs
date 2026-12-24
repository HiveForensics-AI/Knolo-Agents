import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

test("root package.json exposes release:roam:local for the repository-root release command", async () => {
	const manifest = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
	assert.equal(
		manifest.scripts["release:roam:local"],
		"node --disable-warning=ExperimentalWarning apps/roam/scripts/release-local.ts",
	);
	const script = await readFile(join(root, "apps/roam/scripts/release-local.ts"), "utf8");
	assert.match(script, /npm run release:roam:local/);
});

test("npm run release:roam:local -- --help prints the local release usage", () => {
	const result = spawnSync("npm", ["run", "release:roam:local", "--", "--help"], {
		cwd: root,
		encoding: "utf8",
	});
	assert.equal(result.status, 0, result.stderr || result.stdout);
	assert.match(result.stdout, /Usage: npm run release:roam:local -- --out <dir>/);
});
