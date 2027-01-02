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

test("ignores npm_execpath when it points at pnpm", () => {
	const previous = process.env.npm_execpath;
	process.env.npm_execpath = "/tmp/pnpm.cjs";
	try {
		assert.match(resolveNpmCli("npm"), /npm-cli\.js$/);
	} finally {
		if (previous === undefined) delete process.env.npm_execpath;
		else process.env.npm_execpath = previous;
	}
});
