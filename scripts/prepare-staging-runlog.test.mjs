import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import { resolveNpmCli } from "./prepare-staging-runlog.mjs";

test("resolves npm and npx through their JavaScript CLI entry points", () => {
	const npmCli = resolveNpmCli("npm");
	const npxCli = resolveNpmCli("npx");
	assert.equal(existsSync(npmCli), true);
	assert.equal(existsSync(npxCli), true);
	assert.match(npmCli, /npm-cli\.js$/);
	assert.match(npxCli, /npx-cli\.js$/);
});
