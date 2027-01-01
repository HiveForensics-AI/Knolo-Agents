import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import {
  createHarness,
  digestRunToolValue,
  parseHarnessRunReceipt,
  toolAwareAgent,
  toolReceiptIds,
  verifyHarnessToolReceiptV2,
} from "../dist/index.js";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const v1 = JSON.parse(readFileSync(resolve(root, "contracts/fixtures/harness/run-receipt-v1.json"), "utf8"));
const v2 = JSON.parse(readFileSync(resolve(root, "contracts/fixtures/harness/run-receipt-v2.json"), "utf8"));

test("v1 and v2 harness receipts remain readable", () => {
  const parsedV1 = parseHarnessRunReceipt(v1);
  assert.equal(parsedV1.version, 1);
  assert.deepEqual(toolReceiptIds(parsedV1), []);
  const parsedV2 = parseHarnessRunReceipt(v2);
  assert.equal(parsedV2.version, 2);
  assert.deepEqual(toolReceiptIds(parsedV2), ["search_ledger"]);
  assert.throws(() => parseHarnessRunReceipt({ ...v1, version: 3 }), /version must be 1 or 2/);
});

test("fixture tool digest matches Core run-tool-value hashing", async () => {
  const core = await import("@knolo/core");
  const input = { q: "tx" };
  const output = { hits: 1 };
  const inputDigest = await digestRunToolValue(input);
  const outputDigest = await digestRunToolValue(output);
  assert.equal(v2.toolReceipts[0].inputDigest, inputDigest);
  assert.equal(v2.toolReceipts[0].outputDigest, outputDigest);
  assert.equal(inputDigest, core.digestDomain("run-tool-value", core.canonicalCbor(input)));
  if (typeof core.knowledgeRunToolValueDigestV1 === "function") {
    assert.equal(core.knowledgeRunToolValueDigestV1(input), inputDigest);
    assert.equal(core.knowledgeRunToolValueDigestV1(output), outputDigest);
  }
  assert.equal(await verifyHarnessToolReceiptV2(v2.toolReceipts[0], { input, output }), true);
});

test("two tool calls with different contents produce different structured receipts", async () => {
  const { receipt } = await (await createHarness({
    agent: toolAwareAgent({
      tools: {
        search_ledger: async args => ({ hits: args.q === "tx" ? 1 : 2 }),
      },
      invoke: async (_input, _ctx, tools) => {
        await tools.call("search_ledger", { q: "tx" });
        await tools.call("search_ledger", { q: "other" });
        return "echoed";
      },
    }),
    task: { objective: "echo", successCriteria: ["echoed"], requiredCapabilities: ["tools"] },
    runId: "two-tools",
  })).run();
  assert.equal(receipt.version, 2);
  assert.equal(receipt.toolReceipts.length, 2);
  assert.notEqual(receipt.toolReceipts[0].inputDigest, receipt.toolReceipts[1].inputDigest);
  assert.notEqual(receipt.toolReceipts[0].outputDigest, receipt.toolReceipts[1].outputDigest);
  assert.equal(receipt.toolReceipts[0].sequence, 1);
  assert.equal(receipt.toolReceipts[1].sequence, 2);
});

test("changing a recorded tool input or output fails verification", async () => {
  const { receipt } = await (await createHarness({
    agent: toolAwareAgent({
      tools: { search_ledger: async () => ({ hits: 1 }) },
      invoke: async (_input, _ctx, tools) => {
        await tools.call("search_ledger", { q: "tx" });
        return "echoed";
      },
    }),
    task: { objective: "echo", successCriteria: ["echoed"], requiredCapabilities: ["tools"] },
    runId: "verify-tool",
  })).run();
  const recorded = receipt.toolReceipts[0];
  assert.equal(await verifyHarnessToolReceiptV2(recorded, { input: { q: "tx" }, output: { hits: 1 } }), true);
  assert.equal(await verifyHarnessToolReceiptV2(recorded, { input: { q: "changed" }, output: { hits: 1 } }), false);
  assert.equal(await verifyHarnessToolReceiptV2(recorded, { input: { q: "tx" }, output: { hits: 9 } }), false);
});

test("failed and blocked tool calls record the correct status", async () => {
  const failed = await (await createHarness({
    agent: toolAwareAgent({
      tools: { search_ledger: async () => { throw new Error("ledger unavailable"); } },
      invoke: async (_input, _ctx, tools) => tools.call("search_ledger", { q: "tx" }),
    }),
    task: { objective: "echo", successCriteria: ["echoed"], requiredCapabilities: ["tools"] },
    recovery: false,
    runId: "tool-error",
  })).run();
  assert.equal(failed.result.status, "failed");
  assert.equal(failed.receipt.toolReceipts[0].status, "error");
  assert.equal(failed.receipt.toolReceipts[0].toolId, "search_ledger");

  const blocked = await (await createHarness({
    agent: toolAwareAgent({
      tools: { wire_transfer: async () => ({ sent: true }) },
      invoke: async (_input, _ctx, tools) => tools.call("wire_transfer", { amount: 1 }),
    }),
    task: { objective: "echo", successCriteria: ["echoed"], requiredCapabilities: ["tools"], prohibitedActions: ["wire_transfer"] },
    recovery: false,
    runId: "tool-blocked",
  })).run();
  assert.equal(blocked.result.status, "failed");
  assert.equal(blocked.receipt.toolReceipts[0].status, "blocked");
  assert.equal(blocked.receipt.toolReceipts[0].toolId, "wire_transfer");
});

test("recovery keeps tool receipts from every attempt with sequence numbers across the run", async () => {
  let attempts = 0;
  const { receipt } = await (await createHarness({
    agent: toolAwareAgent({
      tools: {
        search_ledger: async () => {
          attempts += 1;
          if (attempts === 1) throw new Error("tool_timeout");
          return { hits: 1 };
        },
      },
      invoke: async (_input, _ctx, tools) => {
        await tools.call("search_ledger", { q: "tx" });
        return "complete investigation";
      },
    }),
    task: { objective: "recover", successCriteria: ["complete investigation"], requiredCapabilities: ["tools"] },
    recovery: { maxRetries: 1 },
    runId: "tool-recovery",
  })).run();
  assert.equal(attempts, 2);
  assert.equal(receipt.toolReceipts.length, 2);
  assert.equal(receipt.toolReceipts[0].status, "error");
  assert.equal(receipt.toolReceipts[1].status, "ok");
  assert.equal(receipt.toolReceipts[0].sequence, 1);
  assert.equal(receipt.toolReceipts[1].sequence, 2);
});
