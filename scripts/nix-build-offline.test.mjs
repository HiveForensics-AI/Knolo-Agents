import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { patchNodeShebangs, rewriteEnvNodeShebang, steps } from "../nix/build-offline.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

test("the Nix offline build covers the same packages as root build:offline", () => {
	const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
	const filters = [...pkg.scripts["build:offline"].matchAll(/pnpm --filter (@knolo\/[^\s]+) (build(?::offline)?)/g)].map(
		(match) => `${match[1]}:${match[2]}`,
	);
	const built = steps.map(([dir, script]) => {
		const name = JSON.parse(readFileSync(join(root, dir, "package.json"), "utf8")).name;
		return `${name}:${script}`;
	});
	assert.deepEqual(built, filters);
});

test("the Nix workspace build runs the npm offline helper instead of pnpm", () => {
	const nix = readFileSync(join(root, "nix", "package.nix"), "utf8");
	assert.match(nix, /node nix\/build-offline\.mjs/);
	assert.doesNotMatch(nix, /npm run build:offline/);
});

test("rewriteEnvNodeShebang points env node launchers at the current Node", () => {
	assert.equal(
		rewriteEnvNodeShebang("#!/usr/bin/env node\nrequire('../lib/tsc.js')\n", "/nix/store/node/bin/node"),
		"#!/nix/store/node/bin/node\nrequire('../lib/tsc.js')\n",
	);
	assert.equal(
		rewriteEnvNodeShebang("#!/usr/bin/env -S node --experimental-vm-modules\n", "/nix/store/node/bin/node"),
		"#!/nix/store/node/bin/node --experimental-vm-modules\n",
	);
	assert.equal(rewriteEnvNodeShebang("#!/bin/sh\nexec node\n", "/nix/store/node/bin/node"), null);
});

test("the Nix offline build rewrites nested npm tsc shebangs", () => {
	const fixture = mkdtempSync(join(tmpdir(), "knolo-nix-shebang-"));
	try {
		const nestedBin = join(fixture, "packages", "agents", "node_modules", "typescript", "bin");
		const nestedLinkDir = join(fixture, "packages", "agents", "node_modules", ".bin");
		mkdirSync(nestedBin, { recursive: true });
		mkdirSync(nestedLinkDir, { recursive: true });
		const tsc = join(nestedBin, "tsc");
		writeFileSync(tsc, "#!/usr/bin/env node\nrequire('../lib/tsc.js')\n");
		symlinkSync(tsc, join(nestedLinkDir, "tsc"));
		writeFileSync(join(nestedLinkDir, "keep"), "#!/bin/sh\nexit 0\n");

		patchNodeShebangs(fixture, "/nix/store/node/bin/node");

		assert.equal(readFileSync(tsc, "utf8"), "#!/nix/store/node/bin/node\nrequire('../lib/tsc.js')\n");
		assert.equal(readFileSync(join(nestedLinkDir, "keep"), "utf8"), "#!/bin/sh\nexit 0\n");
	} finally {
		rmSync(fixture, { recursive: true, force: true });
	}
});

test("the Nix offline helper patches shebangs before building packages", () => {
	const helper = readFileSync(join(root, "nix", "build-offline.mjs"), "utf8");
	assert.match(helper, /patchNodeShebangs\(root\)/);
	assert.match(helper, /runOfflineBuild[\s\S]*patchNodeShebangs\(root\)/);
});

