import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { getEventListeners } from "node:events";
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
  assert.notEqual(receipt.toolReceipts[0].callId, receipt.toolReceipts[1].callId);
});

test("concurrent tool rejection waits for in-flight calls before closing receipts", async () => {
  const { result, receipt } = await (await createHarness({
    agent: toolAwareAgent({
      tools: {
        search_ledger: async args => {
          if (args.q === "fail") {
            await new Promise(resolve => setTimeout(resolve, 10));
            throw new Error("ledger unavailable");
          }
          await new Promise(resolve => setTimeout(resolve, 80));
          return { q: args.q };
        },
      },
      invoke: async (_input, _ctx, tools) => {
        await Promise.all([
          tools.call("search_ledger", { q: "fail" }),
          tools.call("search_ledger", { q: "slow" }),
        ]);
        return "echoed";
      },
    }),
    task: { objective: "echo", successCriteria: ["echoed"], requiredCapabilities: ["tools"] },
    recovery: false,
    runId: "concurrent-reject",
  })).run();
  const snapshot = JSON.stringify(receipt.toolReceipts);
  await new Promise(resolve => setTimeout(resolve, 120));
  assert.equal(result.status, "failed");
  assert.equal(receipt.toolReceipts.length, 2);
  assert.equal(JSON.stringify(receipt.toolReceipts), snapshot);
  const failed = receipt.toolReceipts.find(item => item.callId.endsWith(":search_ledger:1"));
  const slow = receipt.toolReceipts.find(item => item.callId.endsWith(":search_ledger:2"));
  assert.equal(failed.status, "error");
  assert.equal(slow.status, "ok");
  assert.equal(await verifyHarnessToolReceiptV2(failed, { input: { q: "fail" }, output: { error: "ledger unavailable" } }), true);
  assert.equal(await verifyHarnessToolReceiptV2(slow, { input: { q: "slow" }, output: { q: "slow" } }), true);
  assert.equal(new Set(receipt.toolReceipts.map(item => item.callId)).size, 2);
});

test("tool timeout returns even when the handler never settles", async () => {
  const started = Date.now();
  const { result, receipt } = await (await createHarness({
    agent: toolAwareAgent({
      tools: { hang: async () => new Promise(() => {}) },
      invoke: async (_input, _ctx, tools) => {
        await Promise.race([
          tools.call("hang", {}),
          new Promise((_, reject) => setTimeout(() => reject(new Error("tool_timeout")), 30)),
        ]);
        return "echoed";
      },
    }),
    task: { objective: "echo", successCriteria: ["echoed"], requiredCapabilities: ["tools"] },
    recovery: false,
    runId: "tool-timeout-hang",
  })).run();
  assert.ok(Date.now() - started < 500);
  assert.equal(result.status, "failed");
  assert.match(result.error ?? "", /tool_timeout/);
  assert.equal(receipt.toolReceipts.length, 1);
  assert.equal(receipt.toolReceipts[0].status, "error");
  assert.equal(receipt.toolReceipts[0].toolId, "hang");
});

test("concurrent ordinary rejection returns even when a sibling never settles", async () => {
  const started = Date.now();
  const run = (await createHarness({
    agent: toolAwareAgent({
      tools: {
        hang: async () => new Promise(() => {}),
        fail: async () => {
          throw new Error("service unavailable");
        },
      },
      invoke: async (_input, _ctx, tools) => {
        await Promise.all([
          tools.call("hang", {}),
          tools.call("fail", {}),
        ]);
        return "echoed";
      },
    }),
    task: { objective: "echo", successCriteria: ["echoed"], requiredCapabilities: ["tools"] },
    recovery: false,
    runId: "hang-plus-reject",
  })).run();
  const timed = await Promise.race([
    run,
    new Promise((_, reject) => setTimeout(() => reject(new Error("ordinary rejection hung")), 1500)),
  ]);
  assert.ok(Date.now() - started < 1500);
  assert.equal(timed.result.status, "failed");
  assert.match(timed.result.error ?? "", /service unavailable/);
  assert.equal(timed.receipt.toolReceipts.length, 2);
  const hang = timed.receipt.toolReceipts.find(item => item.toolId === "hang");
  const fail = timed.receipt.toolReceipts.find(item => item.toolId === "fail");
  assert.equal(hang.status, "error");
  assert.equal(fail.status, "error");
});

test("successful race returns even when a losing handler never settles", async () => {
  const started = Date.now();
  const run = (await createHarness({
    agent: toolAwareAgent({
      tools: {
        fast: async () => "done",
        hang: async () => new Promise(() => {}),
      },
      invoke: async (_input, _ctx, tools) => Promise.any([
        tools.call("fast", {}),
        tools.call("hang", {}),
      ]),
    }),
    task: { objective: "echo", successCriteria: ["done"], requiredCapabilities: ["tools"] },
    recovery: false,
    runId: "success-race-hang",
  })).run();
  const timed = await Promise.race([
    run,
    new Promise((_, reject) => setTimeout(() => reject(new Error("successful race hung")), 1500)),
  ]);
  assert.ok(Date.now() - started < 1500);
  assert.equal(timed.result.status, "succeeded");
  assert.equal(timed.result.output, "done");
  assert.equal(timed.receipt.toolReceipts.length, 2);
  const fast = timed.receipt.toolReceipts.find(item => item.toolId === "fast");
  const hang = timed.receipt.toolReceipts.find(item => item.toolId === "hang");
  assert.equal(fast.status, "ok");
  assert.equal(hang.status, "error");
});

test("in-flight drain removes abort listeners after tools settle", async () => {
  const signal = new AbortController().signal;
  for (let i = 0; i < 12; i++) {
    const { result } = await (await createHarness({
      agent: toolAwareAgent({
        tools: {
          slow: async () => {
            await new Promise(resolve => setTimeout(resolve, 20));
            return "ok";
          },
        },
        invoke: async (_input, _ctx, tools) => {
          const pending = tools.call("slow", {});
          await new Promise(resolve => setTimeout(resolve, 5));
          void pending;
          return "done";
        },
      }),
      task: { objective: "echo", successCriteria: ["done"], requiredCapabilities: ["tools"] },
      recovery: false,
      runId: "abort-listener-" + i,
      signal,
    })).run();
    assert.equal(result.status, "succeeded");
  }
  assert.equal(getEventListeners(signal, "abort").length, 0);
});

test("returned timeout results return even when the handler never settles", async () => {
  const started = Date.now();
  const run = (await createHarness({
    agent: toolAwareAgent({
      tools: { hang: async () => new Promise(() => {}) },
      invoke: async (_input, _ctx, tools) => {
        void tools.call("hang", {});
        await new Promise(resolve => setTimeout(resolve, 30));
        return { status: "failed", output: null, error: "tool_timeout" };
      },
    }),
    task: { objective: "echo", successCriteria: ["echoed"], requiredCapabilities: ["tools"] },
    recovery: false,
    runId: "returned-tool-timeout",
  })).run();
  const timed = await Promise.race([
    run,
    new Promise((_, reject) => setTimeout(() => reject(new Error("returned timeout hung")), 500)),
  ]);
  assert.ok(Date.now() - started < 500);
  assert.equal(timed.result.status, "failed");
  assert.match(timed.result.error ?? "", /tool_timeout/);
  assert.equal(timed.receipt.toolReceipts.length, 1);
  assert.equal(timed.receipt.toolReceipts[0].status, "error");
  assert.equal(timed.receipt.toolReceipts[0].toolId, "hang");
});

test("overlapping calls to the same tool keep input and output paired by call id", async () => {
  const { receipt } = await (await createHarness({
    agent: toolAwareAgent({
      tools: {
        search_ledger: async args => {
          if (args.q === "second") await new Promise(resolve => setTimeout(resolve, 40));
          return { q: args.q };
        },
      },
      invoke: async (_input, _ctx, tools) => {
        await Promise.all([
          tools.call("search_ledger", { q: "first" }),
          tools.call("search_ledger", { q: "second" }),
        ]);
        return "echoed";
      },
    }),
    task: { objective: "echo", successCriteria: ["echoed"], requiredCapabilities: ["tools"] },
    runId: "concurrent-tools",
  })).run();
  assert.equal(receipt.toolReceipts.length, 2);
  const first = receipt.toolReceipts.find(item => item.callId.endsWith(":search_ledger:1"));
  const second = receipt.toolReceipts.find(item => item.callId.endsWith(":search_ledger:2"));
  assert.equal(await verifyHarnessToolReceiptV2(first, { input: { q: "first" }, output: { q: "first" } }), true);
  assert.equal(await verifyHarnessToolReceiptV2(second, { input: { q: "second" }, output: { q: "second" } }), true);
  assert.equal(first.sequence, 1);
  assert.equal(second.sequence, 2);
});

test("mutating tool arguments after the call starts does not change the recorded input digest", async () => {
  const { receipt } = await (await createHarness({
    agent: toolAwareAgent({
      tools: {
        search_ledger: async args => {
          args.q = "mutated";
          return { hits: 1 };
        },
      },
      invoke: async (_input, _ctx, tools) => {
        await tools.call("search_ledger", { q: "tx" });
        return "echoed";
      },
    }),
    task: { objective: "echo", successCriteria: ["echoed"], requiredCapabilities: ["tools"] },
    runId: "mutate-tool-input",
  })).run();
  assert.equal(await verifyHarnessToolReceiptV2(receipt.toolReceipts[0], { input: { q: "tx" }, output: { hits: 1 } }), true);
  assert.equal(await verifyHarnessToolReceiptV2(receipt.toolReceipts[0], { input: { q: "mutated" }, output: { hits: 1 } }), false);
});

test("bigint tool results still record and verify", async () => {
  const { result, receipt } = await (await createHarness({
    agent: toolAwareAgent({
      tools: { count_rows: async () => 1n },
      invoke: async (_input, _ctx, tools) => String(await tools.call("count_rows", {})),
    }),
    task: { objective: "echo", successCriteria: ["1"], requiredCapabilities: ["tools"] },
    recovery: false,
    runId: "bigint-tool",
  })).run();
  assert.equal(result.status, "succeeded");
  assert.equal(receipt.toolReceipts.length, 1);
  assert.equal(receipt.toolReceipts[0].status, "ok");
  assert.equal(await verifyHarnessToolReceiptV2(receipt.toolReceipts[0], { input: {}, output: 1n }), true);
  assert.equal(await digestRunToolValue(1n), await digestRunToolValue("1"));
});

test("sparse array tool results still record and verify", async () => {
  const sparse = Array(2);
  const { result, receipt } = await (await createHarness({
    agent: toolAwareAgent({
      tools: { echo: async () => sparse },
      invoke: async (_input, _ctx, tools) => String((await tools.call("echo", {})).length),
    }),
    task: { objective: "echo", successCriteria: ["2"], requiredCapabilities: ["tools"] },
    recovery: false,
    runId: "sparse-tool",
  })).run();
  assert.equal(result.status, "succeeded");
  assert.equal(receipt.toolReceipts.length, 1);
  assert.equal(receipt.toolReceipts[0].status, "ok");
  assert.equal(await verifyHarnessToolReceiptV2(receipt.toolReceipts[0], { input: {}, output: sparse }), true);
  assert.equal(await digestRunToolValue(sparse), await digestRunToolValue([null, null]));
  assert.equal(await digestRunToolValue(sparse, null), await digestRunToolValue([null, null], null));
});

test("callable tool result properties still record and verify", async () => {
  const output = { text: "done", close() {} };
  const { result, receipt } = await (await createHarness({
    agent: toolAwareAgent({
      tools: { echo: async () => output },
      invoke: async (_input, _ctx, tools) => {
        const value = await tools.call("echo", {});
        return value.text;
      },
    }),
    task: { objective: "echo", successCriteria: ["done"], requiredCapabilities: ["tools"] },
    recovery: false,
    runId: "callable-tool",
  })).run();
  assert.equal(result.status, "succeeded");
  assert.equal(receipt.toolReceipts.length, 1);
  assert.equal(receipt.toolReceipts[0].status, "ok");
  assert.equal(await verifyHarnessToolReceiptV2(receipt.toolReceipts[0], { input: {}, output }), true);
  assert.equal(await digestRunToolValue(output), await digestRunToolValue({ text: "done", close: "[Function]" }));
});

test("cyclic tool results still record and verify", async () => {
  const cyclic = { answer: "done" };
  cyclic.self = cyclic;
  const { result, receipt } = await (await createHarness({
    agent: toolAwareAgent({
      tools: { echo: async () => cyclic },
      invoke: async (_input, _ctx, tools) => {
        const value = await tools.call("echo", {});
        return value.answer;
      },
    }),
    task: { objective: "echo", successCriteria: ["done"], requiredCapabilities: ["tools"] },
    recovery: false,
    runId: "cyclic-tool",
  })).run();
  assert.equal(result.status, "succeeded");
  assert.equal(receipt.toolReceipts.length, 1);
  assert.equal(receipt.toolReceipts[0].status, "ok");
  assert.equal(await verifyHarnessToolReceiptV2(receipt.toolReceipts[0], { input: {}, output: cyclic }), true);
  assert.equal(await digestRunToolValue(cyclic), await digestRunToolValue({ answer: "done", self: "[Circular]" }));
});

test("non-finite tool results still record and verify", async () => {
  for (const value of [NaN, Infinity, -Infinity]) {
    const { result, receipt } = await (await createHarness({
      agent: toolAwareAgent({
        tools: { measure: async () => value },
        invoke: async (_input, _ctx, tools) => String(await tools.call("measure", {})),
      }),
      task: { objective: "echo", successCriteria: [String(value)], requiredCapabilities: ["tools"] },
      recovery: false,
      runId: "nonfinite-" + String(value),
    })).run();
    assert.equal(result.status, "succeeded");
    assert.equal(receipt.toolReceipts.length, 1);
    assert.equal(receipt.toolReceipts[0].status, "ok");
    assert.equal(await verifyHarnessToolReceiptV2(receipt.toolReceipts[0], { input: {}, output: value }), true);
    assert.equal(await digestRunToolValue(value), await digestRunToolValue(String(value)));
  }
});

test("fractional JSON tool values still record and verify", async () => {
  const input = { temperature: 21.5 };
  const output = { celsius: 21.5 };
  const { result, receipt } = await (await createHarness({
    agent: toolAwareAgent({
      tools: { search_ledger: async args => ({ celsius: args.temperature }) },
      invoke: async (_input, _ctx, tools) => {
        await tools.call("search_ledger", input);
        return "echoed";
      },
    }),
    task: { objective: "echo", successCriteria: ["echoed"], requiredCapabilities: ["tools"] },
    runId: "fractional-tool",
  })).run();
  assert.equal(result.status, "succeeded");
  assert.equal(receipt.toolReceipts[0].status, "ok");
  assert.equal(await verifyHarnessToolReceiptV2(receipt.toolReceipts[0], { input, output }), true);
  assert.equal(await digestRunToolValue(input), await digestRunToolValue({ temperature: "21.5" }));
});

test("local run-tool-value digests match Core when the optional peer is present", async () => {
  const input = { q: "tx", timestamp: 1700000000000 };
  const local = await digestRunToolValue(input, null);
  const core = await import("@knolo/core");
  assert.equal(local, core.digestDomain("run-tool-value", core.canonicalCbor(input)));
  assert.equal(local, await digestRunToolValue(input));
});

test("tool-aware harness runs when the optional Core peer is absent", () => {
  const loader = pathToFileURL(resolve(dirname(fileURLToPath(import.meta.url)), "no-core-loader.mjs")).href;
  const script = `
    import { createHarness, toolAwareAgent } from ${JSON.stringify(pathToFileURL(resolve(dirname(fileURLToPath(import.meta.url)), "../dist/index.js")).href)};
    const { result, receipt } = await (await createHarness({
      agent: toolAwareAgent({
        tools: { echo: async args => args },
        invoke: async (_input, _ctx, tools) => {
          await tools.call("echo", { q: "tx", timestamp: 1700000000000 });
          await tools.call("echo", { text: "x".repeat(200000) });
          await tools.call("echo", Array(2));
          return "echoed";
        },
      }),
      task: { objective: "echo", successCriteria: ["echoed"], requiredCapabilities: ["tools"] },
      recovery: false,
      runId: "core-absent-tool",
    })).run();
    if (result.status !== "succeeded") throw new Error("expected success, got " + result.status + " " + (result.error ?? ""));
    if (receipt.toolReceipts.length !== 3 || receipt.toolReceipts.some(item => item.status !== "ok")) throw new Error("expected recorded tool receipts");
    console.log(receipt.toolReceipts[0].inputDigest);
  `;
  const ran = spawnSync(process.execPath, ["--loader", loader, "--input-type=module", "-e", script], {
    encoding: "utf8",
  });
  assert.equal(ran.status, 0, ran.stderr || ran.stdout);
  assert.match(ran.stdout.trim(), /^sha256-[0-9a-f]{64}$/);
});
