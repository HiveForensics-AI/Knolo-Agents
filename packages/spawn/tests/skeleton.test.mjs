import assert from "node:assert/strict";
import test from "node:test";
import { describeSpawnSkeleton, SPAWN_RUNTIME_PACKAGE } from "../dist/index.js";

test("spawn skeleton points at the agents runtime", () => {
  assert.equal(SPAWN_RUNTIME_PACKAGE, "@knolo/agents");
  assert.match(describeSpawnSkeleton(), /@knolo\/agents/);
});
