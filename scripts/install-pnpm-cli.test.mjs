import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const script = join(root, "scripts", "install-pnpm-cli.mjs");

test("root prepare installs the local pnpm CLI through the workspace-safe helper", () => {
	const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
	assert.equal(
		pkg.scripts.prepare,
		"node scripts/git-hooks.mjs && node scripts/link-roam-self.mjs && node scripts/write-npm-installed-lock.mjs && node scripts/install-pnpm-cli.mjs",
	);
});

test("the pnpm CLI helper installs into tools/pnpm-cli even when npm lifecycle prefix points at the workspace root", () => {
	execFileSync(process.execPath, [script], {
		cwd: root,
		env: {
			...process.env,
			INIT_CWD: root,
			npm_config_local_prefix: root,
			npm_config_prefix: root,
			npm_lifecycle_event: "prepare",
		},
		stdio: "pipe",
	});
	assert.equal(existsSync(join(root, "tools", "pnpm-cli", "node_modules", "pnpm", "package.json")), true);
});
