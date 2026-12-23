import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const installLock = JSON.parse(
	readFileSync(join(root, "packages/coding-agent/install-lock/package-lock.json"), "utf8"),
);

test("the coding-agent install lock hoists marked for the marked-cjk-friendly peer", () => {
	assert.equal(installLock.packages["node_modules/marked"]?.version, "18.0.11");
	assert.equal(installLock.packages["node_modules/@knolo/tui/node_modules/marked"], undefined);
	assert.equal(installLock.packages["node_modules/marked-cjk-friendly"]?.peerDependencies?.marked, ">=15.0.0");
});
