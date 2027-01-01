import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AgentTool } from "@knolo/agent-core";
import {
	type Api,
	type AssistantMessage,
	createAssistantMessageEventStream,
	fauxAssistantMessage,
	fauxToolCall,
	type Model,
	normalizeContext,
} from "@knolo/ai";
import { streamSimple } from "@knolo/ai/compat";
import { readRunLog, verifyRunLog, verifyRunTree } from "@knolo/runlog";
import { Type } from "typebox";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AuthStorage } from "../../src/core/auth-storage.ts";
import type { ExtensionAPI } from "../../src/core/extensions/index.ts";
import { DefaultResourceLoader } from "../../src/core/resource-loader.ts";
import { createAgentSession } from "../../src/core/sdk.ts";
import { SessionManager } from "../../src/core/session-manager.ts";
import { SettingsManager } from "../../src/core/settings-manager.ts";
import { builtInExtensions } from "../../src/extensions/index.ts";
import { getActiveRunLogRecorder, setActiveRunLogRecorder } from "../../src/extensions/runlog/active.ts";
import { withChildRunLog } from "../../src/extensions/runlog/child.ts";
import { createRunLogRecorder } from "../../src/extensions/runlog/index.ts";
import { RunLogRecorder } from "../../src/extensions/runlog/recorder.ts";
import { extractRetrievalLink } from "../../src/extensions/runlog/retrieval.ts";
import { createModelRegistry, getModelRuntime } from "../model-runtime-test-utils.ts";
import { createHarness, type Harness } from "./harness.ts";

const DIGEST = `sha256-${"ab".repeat(32)}`;

describe("Knolo Agent run-log recorder", () => {
	const harnesses: Harness[] = [];
	const tempDirs: string[] = [];

	afterEach(() => {
		while (harnesses.length > 0) harnesses.pop()?.cleanup();
		while (tempDirs.length > 0) {
			const dir = tempDirs.pop();
			if (!dir) continue;
			try {
				chmodSync(dir, 0o700);
				for (const name of readdirSync(dir)) chmodSync(join(dir, name), 0o700);
			} catch {
				// The directory may already be gone.
			}
			rmSync(dir, { recursive: true, force: true });
		}
	});

	function runDir(): string {
		const dir = join(tmpdir(), `knolo-runlog-${Date.now()}-${Math.random().toString(16).slice(2)}`);
		mkdirSync(dir, { recursive: true });
		tempDirs.push(dir);
		return dir;
	}

	async function recordedHarness(options: Parameters<typeof createHarness>[0] = {}) {
		const dir = runDir();
		const harness = await createHarness({
			...options,
			settings: { runLog: { enabled: true, dir }, ...options.settings },
			extensionFactories: [
				...builtInExtensions.filter((item) => typeof item !== "function" && item.name === "runlog"),
				...(options.extensionFactories ?? []),
			],
		});
		harnesses.push(harness);
		return { harness, dir };
	}

	function latestRun(dir: string): string {
		const entries = readdirSync(dir).filter((name) => existsSync(join(dir, name, "run.jsonl")));
		if (entries.length === 0) throw new Error("no run log written");
		return join(dir, entries.sort().at(-1)!);
	}

	it("records a model call, retrieval, tool call, and final answer", async () => {
		const retrieve: AgentTool = {
			name: "knolo_query",
			label: "Knolo query",
			description: "Query a pack",
			parameters: Type.Object({ q: Type.String() }),
			execute: async () => ({
				content: [{ type: "text", text: "hit" }],
				details: {
					receiptId: "rcpt_1",
					receiptDigest: DIGEST,
					packDigest: DIGEST,
					packDigestType: "image-bytes",
				},
			}),
		};
		const { harness, dir } = await recordedHarness({ tools: [retrieve] });
		harness.setResponses([
			fauxAssistantMessage(fauxToolCall("knolo_query", { q: "policy" }), { stopReason: "toolUse" }),
			fauxAssistantMessage("Refunds are available within 30 days."),
		]);
		await harness.session.prompt("refund policy");
		const logDir = latestRun(dir);
		const report = await verifyRunLog(logDir, { requireLinkedEvidence: false, skipCheckpoints: true });
		expect(report.ok).toBe(true);
		const entries = await readRunLog(logDir);
		expect(entries.some((entry) => entry.kind === "model.call")).toBe(true);
		expect(entries.some((entry) => entry.kind === "tool.call")).toBe(true);
		expect(entries.some((entry) => entry.kind === "retrieval")).toBe(true);
		expect(entries.some((entry) => entry.kind === "approval" && entry.data.decision === "allow")).toBe(true);
		expect(entries.at(-1)?.kind).toBe("run.completed");
	});

	it("records mutated tool arguments from an earlier handler", async () => {
		const echo: AgentTool = {
			name: "echo",
			label: "Echo",
			description: "Echo text",
			parameters: Type.Object({ text: Type.String() }),
			execute: async (_id, params) => ({
				content: [{ type: "text", text: String((params as { text: string }).text) }],
				details: {},
			}),
		};
		const mutate = (knolo: ExtensionAPI) => {
			knolo.on("tool_call", (event) => {
				if (event.toolName === "echo") event.input.text = "mutated";
			});
		};
		const { harness, dir } = await recordedHarness({ tools: [echo], extensionFactories: [mutate] });
		harness.setResponses([
			fauxAssistantMessage(fauxToolCall("echo", { text: "original" }), { stopReason: "toolUse" }),
			fauxAssistantMessage("done"),
		]);
		await harness.session.prompt("go");
		const secrets = readFileSync(join(latestRun(dir), "run.secrets.jsonl"), "utf8");
		expect(secrets).toContain("mutated");
		expect(secrets).not.toContain("original");
	});

	it("records a blocked tool as deny and does not execute it", async () => {
		const runs: string[] = [];
		const echo: AgentTool = {
			name: "echo",
			label: "Echo",
			description: "Echo text",
			parameters: Type.Object({ text: Type.String() }),
			execute: async (_id, params) => {
				runs.push(String((params as { text: string }).text));
				return { content: [{ type: "text", text: "ran" }], details: {} };
			},
		};
		const block = (knolo: ExtensionAPI) => {
			knolo.on("tool_call", () => ({ block: true, reason: "no" }));
		};
		const { harness, dir } = await recordedHarness({ tools: [echo], extensionFactories: [block] });
		harness.setResponses([
			fauxAssistantMessage(fauxToolCall("echo", { text: "secret-value" }), { stopReason: "toolUse" }),
			fauxAssistantMessage("stopped"),
		]);
		await harness.session.prompt("go");
		expect(runs).toEqual([]);
		const entries = await readRunLog(latestRun(dir));
		expect(entries.some((entry) => entry.kind === "approval" && entry.data.decision === "deny")).toBe(true);
		expect(entries.some((entry) => entry.kind === "tool.result" && entry.data.status === "error")).toBe(true);
	});

	it("records a tool error", async () => {
		const boom: AgentTool = {
			name: "boom",
			label: "Boom",
			description: "Fails",
			parameters: Type.Object({}),
			execute: async () => {
				throw new Error("tool failed");
			},
		};
		const { harness, dir } = await recordedHarness({ tools: [boom] });
		harness.setResponses([
			fauxAssistantMessage(fauxToolCall("boom", {}), { stopReason: "toolUse" }),
			fauxAssistantMessage("after error"),
		]);
		await harness.session.prompt("go");
		const entries = await readRunLog(latestRun(dir));
		expect(entries.some((entry) => entry.kind === "tool.result" && entry.data.status === "error")).toBe(true);
	});

	it("does not write a run log when recording is disabled", async () => {
		const dir = runDir();
		const harness = await createHarness({
			settings: { runLog: { enabled: false, dir } },
			extensionFactories: builtInExtensions.filter((item) => typeof item !== "function" && item.name === "runlog"),
		});
		harnesses.push(harness);
		harness.setResponses([fauxAssistantMessage("hello")]);
		await harness.session.prompt("hi");
		expect(readdirSync(dir)).toEqual([]);
	});

	it("keeps secrets and authorization headers out of the log", async () => {
		const { harness, dir } = await recordedHarness();
		harness.setResponses([fauxAssistantMessage("ok")]);
		await harness.session.prompt("hi");
		const logDir = latestRun(dir);
		const text = `${readFileSync(join(logDir, "run.jsonl"), "utf8")}\n${readFileSync(join(logDir, "run.secrets.jsonl"), "utf8")}`;
		expect(text.toLowerCase()).not.toContain("authorization");
		expect(text).not.toContain("Bearer ");
	});

	it("does not require a retrieval receipt for a denied retrieval call", async () => {
		const retrieve: AgentTool = {
			name: "knolo_query",
			label: "Knolo query",
			description: "Query a pack",
			parameters: Type.Object({ q: Type.String() }),
			execute: async () => ({
				content: [{ type: "text", text: "hit" }],
				details: { hits: 1 },
			}),
		};
		const block = (knolo: ExtensionAPI) => {
			knolo.on("tool_call", () => ({ block: true, reason: "no" }));
		};
		const { harness, dir } = await recordedHarness({ tools: [retrieve], extensionFactories: [block] });
		harness.setResponses([
			fauxAssistantMessage(fauxToolCall("knolo_query", { q: "policy" }), { stopReason: "toolUse" }),
			fauxAssistantMessage("stopped"),
		]);
		await harness.session.prompt("refund policy");
		const { verifyRecordedRunLog } = await import("../../src/extensions/runlog/verify.ts");
		const report = await verifyRecordedRunLog(latestRun(dir), { strictRetrieval: true });
		expect(report.ok).toBe(true);
	});

	it("fails strict verification when a retrieval has no receipt", async () => {
		const retrieve: AgentTool = {
			name: "knolo_query",
			label: "Knolo query",
			description: "Query a pack",
			parameters: Type.Object({ q: Type.String() }),
			execute: async () => ({
				content: [{ type: "text", text: "hit" }],
				details: { hits: 1 },
			}),
		};
		const { harness, dir } = await recordedHarness({ tools: [retrieve] });
		harness.setResponses([
			fauxAssistantMessage(fauxToolCall("knolo_query", { q: "policy" }), { stopReason: "toolUse" }),
			fauxAssistantMessage("done"),
		]);
		await harness.session.prompt("refund policy");
		const { verifyRecordedRunLog } = await import("../../src/extensions/runlog/verify.ts");
		const report = await verifyRecordedRunLog(latestRun(dir), { strictRetrieval: true });
		expect(report.ok).toBe(false);
		if (!report.ok) expect(report.code).toBe("RETRIEVAL_RECEIPT_MISSING");
	});

	it("createRunLogRecorder is a no-op factory when settings stay disabled", () => {
		expect(typeof createRunLogRecorder()).toBe("function");
	});

	it("records retries as separate model-call attempts", async () => {
		const { harness, dir } = await recordedHarness({
			settings: { retry: { enabled: true, maxRetries: 2, baseDelayMs: 1 } },
		});
		harness.setResponses([
			fauxAssistantMessage("", { stopReason: "error", errorMessage: "overloaded_error" }),
			fauxAssistantMessage("recovered"),
		]);
		await harness.session.prompt("retry please");
		const entries = await readRunLog(latestRun(dir));
		const calls = entries.filter((entry) => entry.kind === "model.call");
		expect(calls).toHaveLength(2);
		expect(calls.map((entry) => entry.data.attempt)).toEqual([1, 2]);
		expect(entries.at(-1)?.kind).toBe("run.completed");
	});

	it("records nested tool calls with parent ids", async () => {
		const nested = (knolo: ExtensionAPI) => {
			knolo.registerTool({
				name: "child",
				label: "child",
				description: "Nested child.",
				parameters: Type.Object({}),
				execute: async () => ({ content: [{ type: "text", text: "child-ok" }], details: {} }),
			});
			knolo.registerTool({
				name: "parent",
				label: "parent",
				description: "Calls child.",
				parameters: Type.Object({}),
				execute: async (_id, _params, _signal, _onUpdate, ctx) => {
					const result = await ctx.executeTool("child", {});
					return { content: result.result.content, details: {} };
				},
			});
		};
		const { harness, dir } = await recordedHarness({
			initialActiveToolNames: ["parent", "child"],
			extensionFactories: [nested],
		});
		await harness.session.bindExtensions({});
		harness.setResponses([
			fauxAssistantMessage(fauxToolCall("parent", {}), { stopReason: "toolUse" }),
			fauxAssistantMessage("nested done"),
		]);
		await harness.session.prompt("nest");
		const entries = await readRunLog(latestRun(dir));
		const calls = entries.filter((entry) => entry.kind === "tool.call");
		expect(calls.some((entry) => entry.data.tool === "parent")).toBe(true);
		expect(
			calls.some((entry) => typeof entry.data.parentCallId === "string" && String(entry.data.callId).includes("/")),
		).toBe(true);
	});

	it("records an aborted run as failed", async () => {
		const blocker: AgentTool = {
			name: "wait",
			label: "Wait",
			description: "Wait until aborted",
			parameters: Type.Object({}),
			execute: async (_id, _params, signal) => {
				await new Promise<void>((resolve, reject) => {
					const timer = setTimeout(resolve, 5_000);
					signal?.addEventListener(
						"abort",
						() => {
							clearTimeout(timer);
							reject(new Error("aborted"));
						},
						{ once: true },
					);
				});
				return { content: [{ type: "text", text: "late" }], details: {} };
			},
		};
		const { harness, dir } = await recordedHarness({ tools: [blocker] });
		harness.setResponses([
			fauxAssistantMessage(fauxToolCall("wait", {}), { stopReason: "toolUse" }),
			fauxAssistantMessage("should not finish"),
		]);
		const started = new Promise<void>((resolve) => {
			harness.session.subscribe((event) => {
				if (event.type === "tool_execution_start") resolve();
			});
		});
		const pending = harness.session.prompt("wait");
		await started;
		await harness.session.abort();
		await pending.catch(() => undefined);
		const entries = await readRunLog(latestRun(dir));
		expect(entries.at(-1)?.kind).toBe("run.failed");
	});

	it("stops before executing a tool when the run-log write fails", async () => {
		const runs: string[] = [];
		const echo: AgentTool = {
			name: "echo",
			label: "Echo",
			description: "Echo text",
			parameters: Type.Object({ text: Type.String() }),
			execute: async () => {
				runs.push("ran");
				return { content: [{ type: "text", text: "ran" }], details: {} };
			},
		};
		const { harness, dir } = await recordedHarness({
			tools: [echo],
			extensionFactories: [
				(knolo: ExtensionAPI) => {
					knolo.on("tool_call", () => {
						chmodSync(latestRun(dir), 0o500);
					});
				},
			],
		});
		harness.setResponses([
			fauxAssistantMessage(fauxToolCall("echo", { text: "nope" }), { stopReason: "toolUse" }),
			fauxAssistantMessage("after"),
		]);
		await harness.session.prompt("go").catch(() => undefined);
		chmodSync(latestRun(dir), 0o700);
		expect(runs).toEqual([]);
	});

	it("links a child run into the parent log", async () => {
		const dir = runDir();
		const parent = new RunLogRecorder({
			settings: { enabled: true, dir, strictRetrieval: true },
			agentId: "knolo-agent",
			agentVersion: "1.12.0",
			cwd: dir,
			input: { prompt: "parent" },
		});
		await parent.start();
		setActiveRunLogRecorder(parent);
		const { harness } = await recordedHarness();
		const model = harness.getModel();
		harness.setResponses([fauxAssistantMessage("child answer")]);
		try {
			await withChildRunLog(
				{
					agentId: "knolo-agent-child",
					cwd: dir,
					question: "child question",
					model,
					streamFn: streamSimple,
					tools: [],
				},
				async ({ streamFn }) => {
					const stream = await streamFn(
						model,
						normalizeContext({ messages: [{ role: "user", content: "child question", timestamp: Date.now() }] }),
						{ temperature: 0.2 },
					);
					let finished: unknown;
					for await (const event of stream) {
						if (event.type === "done") finished = event.message;
						else if (event.type === "error") finished = event.error;
					}
					await getActiveRunLogRecorder()?.recordFinishedResponse(finished);
				},
			);
			const parentSeal = await parent.complete({ answer: "parent done", status: "ok" });
			expect(parentSeal?.runRoot).toMatch(/^sha256-/);
			const parentDir = parent.dir!;
			const parentEntries = await readRunLog(parentDir);
			expect(parentEntries.some((entry) => entry.kind === "child.started")).toBe(true);
			expect(parentEntries.some((entry) => entry.kind === "child.completed")).toBe(true);
			const childDir = readdirSync(dir)
				.map((name) => join(dir, name))
				.find((path) => path !== parentDir && existsSync(join(path, "run.jsonl")));
			expect(childDir).toBeTruthy();
			const childCalls = (await readRunLog(childDir!)).filter((entry) => entry.kind === "model.call");
			expect(childCalls).toHaveLength(1);
			expect(childCalls[0]?.data.params).toMatchObject({ temperature: "0.2" });
			const childDirs = readdirSync(dir)
				.map((name) => join(dir, name))
				.filter((path) => path !== parentDir && existsSync(join(path, "run.jsonl")));
			expect(childDirs.length).toBeGreaterThan(0);
			const report = await verifyRunTree(parentDir, {
				resolveRun: async (runId) => {
					for (const childDir of childDirs) {
						const entries = await readRunLog(childDir);
						if (entries[0]?.runId === runId) return childDir;
					}
					return null;
				},
			});
			expect(report.ok).toBe(true);
		} finally {
			setActiveRunLogRecorder(undefined);
		}
	});

	it("stores child run logs under the parent session workspace", async () => {
		const workspace = runDir();
		const parent = new RunLogRecorder({
			settings: { enabled: true, strictRetrieval: true },
			agentId: "knolo-agent",
			agentVersion: "1.12.0",
			cwd: workspace,
			input: { prompt: "parent" },
		});
		await parent.start();
		setActiveRunLogRecorder(parent);
		const processRoot = join(process.cwd(), ".knolo-agent", "runlogs");
		const before = existsSync(processRoot) ? new Set(readdirSync(processRoot)) : new Set<string>();
		const { harness } = await recordedHarness();
		const model = harness.getModel();
		harness.setResponses([fauxAssistantMessage("child answer")]);
		try {
			await withChildRunLog(
				{
					agentId: "knolo-agent-child",
					cwd: process.cwd(),
					question: "child question",
					model,
					streamFn: streamSimple,
					tools: [],
				},
				async ({ streamFn }) => {
					const stream = await streamFn(
						model,
						normalizeContext({ messages: [{ role: "user", content: "child question", timestamp: Date.now() }] }),
					);
					let finished: unknown;
					for await (const event of stream) {
						if (event.type === "done") finished = event.message;
						else if (event.type === "error") finished = event.error;
					}
					await getActiveRunLogRecorder()?.recordFinishedResponse(finished);
				},
			);
			await parent.complete({ answer: "parent done", status: "ok" });
			const workspaceRoot = join(workspace, ".knolo-agent", "runlogs");
			const workspaceRuns = readdirSync(workspaceRoot).filter((name) =>
				existsSync(join(workspaceRoot, name, "run.jsonl")),
			);
			expect(workspaceRuns.length).toBeGreaterThanOrEqual(2);
			const leaked = existsSync(processRoot) ? readdirSync(processRoot).filter((name) => !before.has(name)) : [];
			expect(leaked).toEqual([]);
		} finally {
			setActiveRunLogRecorder(undefined);
		}
	});

	it("keeps overlapping child runs linked to the parent", async () => {
		const dir = runDir();
		const parent = new RunLogRecorder({
			settings: { enabled: true, dir, strictRetrieval: true },
			agentId: "knolo-agent",
			agentVersion: "1.12.0",
			cwd: dir,
			input: { prompt: "parent" },
		});
		await parent.start();
		setActiveRunLogRecorder(parent);
		const { harness } = await recordedHarness();
		const model = harness.getModel();
		const childRunIds: string[] = [];
		try {
			await Promise.all(
				["child-a", "child-b"].map((question) =>
					withChildRunLog(
						{
							agentId: "knolo-agent-child",
							cwd: dir,
							question,
							model,
							streamFn: streamSimple,
							tools: [],
						},
						async () => {
							await new Promise((resolve) => setTimeout(resolve, 20));
							const active = getActiveRunLogRecorder();
							expect(active?.runId).toBeTruthy();
							expect(active?.runId).not.toBe(parent.runId);
							childRunIds.push(active!.runId!);
						},
					),
				),
			);
			expect(new Set(childRunIds).size).toBe(2);
			await parent.complete({ answer: "parent done", status: "ok" });
			const parentDir = parent.dir!;
			const parentEntries = await readRunLog(parentDir);
			expect(parentEntries.filter((entry) => entry.kind === "child.started")).toHaveLength(2);
			expect(parentEntries.filter((entry) => entry.kind === "child.completed")).toHaveLength(2);
			const childDirs = readdirSync(dir)
				.map((name) => join(dir, name))
				.filter((path) => path !== parentDir && existsSync(join(path, "run.jsonl")));
			expect(childDirs).toHaveLength(2);
			for (const childDir of childDirs) {
				const started = (await readRunLog(childDir))[0];
				expect(started?.kind).toBe("run.started");
				expect(started?.data.parentRunId).toBe(parent.runId);
			}
			const report = await verifyRunTree(parentDir, {
				resolveRun: async (runId) => {
					for (const childDir of childDirs) {
						const entries = await readRunLog(childDir);
						if (entries[0]?.runId === runId) return childDir;
					}
					return null;
				},
			});
			expect(report.ok).toBe(true);
		} finally {
			setActiveRunLogRecorder(undefined);
		}
	});

	it("keeps overlapping SDK sessions on their own run logs", async () => {
		const hold = (name: string) => {
			let release: () => void = () => undefined;
			const held = new Promise<void>((resolve) => {
				release = resolve;
			});
			const tool: AgentTool = {
				name,
				label: name,
				description: name,
				parameters: Type.Object({}),
				execute: async () => {
					await held;
					return { content: [{ type: "text", text: "released" }], details: {} };
				},
			};
			return { tool, release: () => release() };
		};
		const waitStarted = (harness: Harness) =>
			new Promise<void>((resolve) => {
				harness.session.subscribe((event) => {
					if (event.type === "tool_execution_start") resolve();
				});
			});
		const recordChild = async (parentSessionId: string, model: Harness["models"][number], question: string) => {
			await withChildRunLog(
				{
					agentId: "knolo-agent-child",
					cwd: process.cwd(),
					question,
					model,
					streamFn: streamSimple,
					tools: [],
					parentSessionId,
				},
				async ({ streamFn }) => {
					const stream = await streamFn(
						model,
						normalizeContext({ messages: [{ role: "user", content: question, timestamp: Date.now() }] }),
					);
					let finished: unknown;
					for await (const event of stream) {
						if (event.type === "done") finished = event.message;
						else if (event.type === "error") finished = event.error;
					}
					await getActiveRunLogRecorder()?.recordFinishedResponse(finished);
				},
			);
		};
		const parentRuns = (dir: string) =>
			readdirSync(dir)
				.map((name) => join(dir, name))
				.filter((path) => existsSync(join(path, "run.jsonl")));

		const holdA = hold("wait_a");
		const holdB = hold("wait_b");
		const sessionA = await recordedHarness({ provider: "faux-runlog-a", tools: [holdA.tool] });
		const sessionB = await recordedHarness({ provider: "faux-runlog-b", tools: [holdB.tool] });
		const childModels = await recordedHarness({ provider: "faux-runlog-child" });
		sessionA.harness.setResponses([
			fauxAssistantMessage(fauxToolCall("wait_a", {}), { stopReason: "toolUse" }),
			fauxAssistantMessage("a done"),
		]);
		sessionB.harness.setResponses([
			fauxAssistantMessage(fauxToolCall("wait_b", {}), { stopReason: "toolUse" }),
			fauxAssistantMessage("b done"),
		]);
		const startedA = waitStarted(sessionA.harness);
		const startedB = waitStarted(sessionB.harness);
		const pendingA = sessionA.harness.session.prompt("session a");
		const pendingB = sessionB.harness.session.prompt("session b");
		await Promise.all([startedA, startedB]);

		const disabled = await createHarness({
			provider: "faux-runlog-disabled",
			settings: { runLog: { enabled: false } },
			extensionFactories: [
				...builtInExtensions.filter((item) => typeof item !== "function" && item.name === "runlog"),
			],
		});
		harnesses.push(disabled);
		disabled.setResponses([fauxAssistantMessage("disabled")]);
		await disabled.session.prompt("disabled session");

		childModels.harness.setResponses([
			fauxAssistantMessage("child a"),
			fauxAssistantMessage("child b"),
			fauxAssistantMessage("child a after disabled"),
		]);
		await recordChild(sessionA.harness.sessionManager.getSessionId(), childModels.harness.getModel(), "child a");
		await recordChild(sessionB.harness.sessionManager.getSessionId(), childModels.harness.getModel(), "child b");
		await recordChild(
			sessionA.harness.sessionManager.getSessionId(),
			childModels.harness.getModel(),
			"child a after disabled",
		);

		holdA.release();
		holdB.release();
		await Promise.all([pendingA, pendingB]);

		const runsA = parentRuns(sessionA.dir);
		const runsB = parentRuns(sessionB.dir);
		expect(runsA.length).toBeGreaterThanOrEqual(3);
		expect(runsB.length).toBeGreaterThanOrEqual(2);
		const findParent = async (runs: string[]) => {
			for (const path of runs) {
				const started = (await readRunLog(path))[0];
				if (started?.kind === "run.started" && started.data.agentId === "knolo-agent") return path;
			}
			return undefined;
		};
		const parentA = await findParent(runsA);
		const parentB = await findParent(runsB);
		expect(parentA).toBeTruthy();
		expect(parentB).toBeTruthy();
		const parentAEntries = await readRunLog(parentA!);
		const parentBEntries = await readRunLog(parentB!);
		expect(parentAEntries.filter((entry) => entry.kind === "child.started")).toHaveLength(2);
		expect(parentBEntries.filter((entry) => entry.kind === "child.started")).toHaveLength(1);
		const parentAId = parentAEntries[0]?.runId;
		const parentBId = parentBEntries[0]?.runId;
		for (const childDir of runsA.filter((path) => path !== parentA)) {
			expect((await readRunLog(childDir))[0]?.data.parentRunId).toBe(parentAId);
		}
		for (const childDir of runsB.filter((path) => path !== parentB)) {
			expect((await readRunLog(childDir))[0]?.data.parentRunId).toBe(parentBId);
		}
	});

	it("seals a setup error that never produced a provider payload", async () => {
		const { harness, dir } = await recordedHarness();
		harness.session.agent.streamFunction = (model) => {
			const stream = createAssistantMessageEventStream();
			queueMicrotask(() => {
				const error = {
					...fauxAssistantMessage("", {
						stopReason: "error",
						errorMessage: "Provider is not configured: faux",
					}),
					api: model.api,
					provider: model.provider,
					model: model.id,
				};
				stream.push({ type: "error", reason: "error", error });
			});
			return stream;
		};
		await harness.session.prompt("hi").catch(() => undefined);
		const logDir = latestRun(dir);
		const entries = await readRunLog(logDir);
		expect(entries.some((entry) => entry.kind === "model.call" && entry.data.finishReason === "error")).toBe(true);
		expect(entries.at(-1)?.kind).toBe("run.failed");
		const report = await verifyRunLog(logDir, { requireLinkedEvidence: false, skipCheckpoints: true });
		expect(report.ok).toBe(true);
	});

	it("seals a failed child outcome as an error", async () => {
		const dir = runDir();
		const parent = new RunLogRecorder({
			settings: { enabled: true, dir, strictRetrieval: true },
			agentId: "knolo-agent",
			agentVersion: "1.12.0",
			cwd: dir,
			input: { prompt: "parent" },
		});
		await parent.start();
		setActiveRunLogRecorder(parent);
		const { harness } = await recordedHarness();
		try {
			const outcome = await withChildRunLog(
				{
					agentId: "knolo-agent-child",
					cwd: dir,
					question: "fail",
					model: harness.getModel(),
					streamFn: streamSimple,
					tools: [],
				},
				async (): Promise<{ kind: "failed" | "reported"; reason?: "provider" }> => ({
					kind: "failed",
					reason: "provider",
				}),
				(result) => (result.kind === "reported" ? "ok" : "error"),
			);
			expect(outcome.kind).toBe("failed");
			await parent.complete({ answer: "parent done", status: "ok" });
			const childDir = readdirSync(dir)
				.map((name) => join(dir, name))
				.find((path) => path !== parent.dir && existsSync(join(path, "run.jsonl")));
			expect(childDir).toBeTruthy();
			const entries = await readRunLog(childDir!);
			expect(entries.at(-1)?.kind).toBe("run.failed");
		} finally {
			setActiveRunLogRecorder(undefined);
		}
	});

	it("unwraps MCP structured results before extracting retrieval receipts", () => {
		const link = extractRetrievalLink({
			details: { server: "knolo", tool: "query" },
			structuredContent: {
				content: [{ type: "text", text: "hit" }],
				structuredContent: {
					receiptId: "rcpt_mcp",
					receiptDigest: DIGEST,
					packDigest: DIGEST,
					packDigestType: "image-bytes",
				},
			},
		});
		expect(link).toEqual({
			receiptId: "rcpt_mcp",
			receiptDigest: DIGEST,
			packDigest: DIGEST,
			packDigestType: "image-bytes",
		});
	});

	it("records a retrieval receipt nested in an MCP structured result", async () => {
		const retrieve: AgentTool = {
			name: "knolo_query",
			label: "Knolo query",
			description: "Query a pack",
			parameters: Type.Object({ q: Type.String() }),
			execute: async () => ({
				content: [{ type: "text", text: "hit" }],
				details: { server: "knolo", tool: "query" },
				structuredContent: {
					content: [{ type: "text", text: "hit" }],
					structuredContent: {
						receiptId: "rcpt_mcp",
						receiptDigest: DIGEST,
						packDigest: DIGEST,
						packDigestType: "image-bytes",
					},
				},
			}),
		};
		const { harness, dir } = await recordedHarness({ tools: [retrieve] });
		harness.setResponses([
			fauxAssistantMessage(fauxToolCall("knolo_query", { q: "policy" }), { stopReason: "toolUse" }),
			fauxAssistantMessage("Refunds are available within 30 days."),
		]);
		await harness.session.prompt("refund policy");
		const logDir = latestRun(dir);
		const entries = await readRunLog(logDir);
		expect(entries.some((entry) => entry.kind === "retrieval" && entry.data.receiptId === "rcpt_mcp")).toBe(true);
		const { verifyRecordedRunLog } = await import("../../src/extensions/runlog/verify.ts");
		const report = await verifyRecordedRunLog(logDir, { strictRetrieval: true });
		expect(report.ok).toBe(true);
	});

	it("records the routed physical model rather than the virtual selection", async () => {
		const { harness, dir } = await recordedHarness({
			models: [
				{ id: "small", contextWindow: 1000 },
				{ id: "large", contextWindow: 50_000, maxTokens: 4000, reasoning: true },
			],
			extensionFactories: [
				(knolo) => {
					knolo.registerVirtualModel({
						provider: "router",
						id: "auto",
						name: "Auto",
						thinkingLevels: ["low", "high"],
						contextWindow: 1000,
						route(_request, ctx) {
							return { model: ctx.modelRegistry.find("faux", "large")!, thinkingLevel: "high" };
						},
					});
				},
			],
		});
		const runtime = harness.session.modelRuntime;
		harness.session.agent.streamFunction = (model, context, options) => runtime.streamSimple(model, context, options);
		await harness.session.setModel(runtime.getModel("router", "auto")!);
		harness.session.setThinkingLevel("high");
		harness.setResponses([fauxAssistantMessage("done")]);
		await harness.session.prompt("hello");
		expect(harness.session.model).toMatchObject({ provider: "router", id: "auto" });
		const calls = (await readRunLog(latestRun(dir))).filter((entry) => entry.kind === "model.call");
		expect(calls).toHaveLength(1);
		expect(calls[0]?.data).toMatchObject({ provider: "faux", modelId: "large" });
	});

	it("records the agent request when a cache-warm refresh fires during the call", async () => {
		const dir = runDir();
		const cwd = join(dir, "project");
		const agentDir = join(dir, "agent");
		mkdirSync(cwd, { recursive: true });
		mkdirSync(agentDir, { recursive: true });
		const model: Model<Api> = {
			id: "cache-model",
			name: "Cache Model",
			api: "anthropic-messages",
			provider: "cache-provider",
			baseUrl: "https://cache.invalid/v1",
			reasoning: false,
			input: ["text"],
			cost: { input: 10, output: 50, cacheRead: 0.25, cacheWrite: 12.5 },
			contextWindow: 128000,
			maxTokens: 4096,
			promptCache: { short: 300 },
		};
		const done = (promptTokens: number): AssistantMessage => ({
			role: "assistant",
			content: [{ type: "text", text: "ok" }],
			api: model.api,
			provider: model.provider,
			model: model.id,
			usage: {
				input: 0,
				output: 1,
				cacheRead: promptTokens,
				cacheWrite: 0,
				totalTokens: promptTokens + 1,
				cost: { input: 0, output: 0, cacheRead: 0.01, cacheWrite: 0, total: 0.01 },
			},
			stopReason: "stop",
			timestamp: Date.now(),
		});
		let releaseFirst: () => void = () => undefined;
		const firstHeld = new Promise<void>((resolve) => {
			releaseFirst = resolve;
		});
		let resolveFirstStarted: () => void = () => undefined;
		const firstStarted = new Promise<void>((resolve) => {
			resolveFirstStarted = resolve;
		});
		let resolveRefresh: () => void = () => undefined;
		const refreshStarted = new Promise<void>((resolve) => {
			resolveRefresh = resolve;
		});
		const settingsManager = SettingsManager.inMemory({
			cacheWarming: "streaming",
			runLog: { enabled: true, dir },
		});
		const resourceLoader = new DefaultResourceLoader({
			cwd,
			agentDir,
			settingsManager,
			extensionFactories: builtInExtensions,
		});
		await resourceLoader.reload();
		const authStorage = AuthStorage.create(join(agentDir, "auth.json"));
		await authStorage.modify(model.provider, async () => ({ type: "api_key", key: "test-api-key" }));
		const modelRegistry = await createModelRegistry(authStorage, join(agentDir, "models.json"));
		modelRegistry.registerProvider(model.provider, {
			api: model.api,
			streamSimple: (_requestModel, context, options) => {
				const stream = createAssistantMessageEventStream();
				void (async () => {
					const payload = {
						model: model.id,
						messages: context.messages,
						...(options?.maxTokens !== undefined ? { maxTokens: options.maxTokens } : {}),
					};
					await options?.onPayload?.(payload, model);
					if (options?.maxTokens === 1) {
						resolveRefresh();
						stream.end(done(100_000));
						return;
					}
					resolveFirstStarted();
					await firstHeld;
					stream.end(done(100_000));
				})();
				return stream;
			},
		});
		const sessionManager = SessionManager.inMemory(cwd);
		sessionManager.appendMessage({ role: "user", content: "seed", timestamp: Date.now() });
		sessionManager.appendMessage(done(100_000));
		const { session } = await createAgentSession({
			cwd,
			agentDir,
			model,
			modelRuntime: getModelRuntime(modelRegistry),
			settingsManager,
			sessionManager,
			resourceLoader,
		});
		vi.useFakeTimers();
		try {
			const pending = session.prompt("hello");
			await firstStarted;
			await vi.advanceTimersByTimeAsync(270_000);
			await refreshStarted;
			releaseFirst();
			await pending;
			const calls = (await readRunLog(latestRun(dir))).filter((entry) => entry.kind === "model.call");
			expect(calls).toHaveLength(1);
			expect(calls[0]?.data.params).not.toMatchObject({ maxTokens: 1 });
			const secrets = readFileSync(join(latestRun(dir), "run.secrets.jsonl"), "utf8");
			expect(secrets).not.toContain('"maxTokens":1');
		} finally {
			vi.useRealTimers();
			session.dispose();
			modelRegistry.unregisterProvider(model.provider);
		}
	});
});
