import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { steps } from "../nix/build-offline.mjs";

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
