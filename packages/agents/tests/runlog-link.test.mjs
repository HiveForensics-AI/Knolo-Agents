import assert from "node:assert/strict";
import test from "node:test";
import { createHarness } from "../dist/index.js";

test("harness receipts can carry a run-log root", async () => {
  const session = await createHarness({
    agent: {
      descriptor: () => ({ version: 1, id: "runlog-agent", level: "L0" }),
      capabilities: () => ({
        version: 1,
        level: "L0",
        tools: false,
        resume: false,
        observe: false,
        interrupt: false,
        limitations: [],
      }),
      invoke: async () => ({ status: "succeeded", output: { ok: true } }),
    },
    task: { objective: "link a run log", successCriteria: ["done"] },
    runLog: {
      runId: "run_0123456789abcdef01234567",
      runRoot: `sha256-${"11".repeat(32)}`,
    },
  });
  const { receipt } = await session.run();
  assert.equal(receipt.version, 2);
  assert.deepEqual(receipt.runLog, {
    runId: "run_0123456789abcdef01234567",
    runRoot: `sha256-${"11".repeat(32)}`,
  });
});
