import type { AgentTool } from "@knolo/agent-core";
import { fauxAssistantMessage, fauxToolCall } from "@knolo/ai";
import { EventStream } from "@knolo/ai/utils/event-stream";
import { Type } from "typebox";
import { afterEach, describe, expect, it } from "vitest";
import type { AgentSessionRuntime } from "../src/core/agent-session-runtime.ts";
import { INTERRUPTED_TOOL_RESULT_TEXT } from "../src/core/interrupted-turn.ts";
import { SessionManager } from "../src/core/session-manager.ts";
import { toJsonEvent } from "../src/modes/json-event.ts";
import { runPrintMode } from "../src/modes/print-mode.ts";
import { createHarness, type Harness } from "./suite/harness.ts";

function echoTool(options?: { sequential?: boolean; onExecute?: (value: string) => void | Promise<void> }): AgentTool {
	return {
		name: "echo",
		label: "echo",
		description: "Echo a value.",
		parameters: Type.Object({ value: Type.String() }),
		executionMode: options?.sequential ? "sequential" : undefined,
		execute: async (_id, params) => {
			const value = (params as { value: string }).value;
			await options?.onExecute?.(value);
			return { content: [{ type: "text", text: value }], details: {} };
		},
	};
}

function runtimeHost(harness: Harness): AgentSessionRuntime {
	return {
		session: harness.session,
		newSession: async () => ({ cancelled: true }),
		switchSession: async () => ({ cancelled: true }),
		fork: async () => ({ cancelled: true, selectedText: "" }),
		dispose: async () => {},
		setRebindSession: () => {},
		takeUnreportedDiagnostics: () => [],
	} as unknown as AgentSessionRuntime;
}

describe("runtime upgrade scenarios", () => {
	const harnesses: Harness[] = [];

	afterEach(() => {
		while (harnesses.length > 0) harnesses.pop()?.cleanup();
	});

	it("A: terminal EventStream push wakes every waiter", async () => {
		const stream = new EventStream<number, number>(
			(event) => event === 7,
			(event) => event,
		);
		const first = stream[Symbol.asyncIterator]().next();
		const second = stream[Symbol.asyncIterator]().next();
		stream.push(7);
		expect(await first).toEqual({ value: 7, done: false });
		expect(await second).toEqual({ value: undefined, done: true });
		expect(await stream.result()).toBe(7);
	});

	it("B: 64 parallel tools stay within a cap", async () => {
		let active = 0;
		let peak = 0;
		const harness = await createHarness({
			tools: [
				echoTool({
					onExecute: async () => {
						active++;
						peak = Math.max(peak, active);
						await Promise.resolve();
						active--;
					},
				}),
			],
			runLimits: { maxParallelTools: 4, maxToolCalls: 64 },
		});
		harnesses.push(harness);
		harness.setResponses([
			fauxAssistantMessage(
				Array.from({ length: 64 }, (_, index) => fauxToolCall("echo", { value: String(index) })),
				{ stopReason: "toolUse" },
			),
			fauxAssistantMessage("done"),
		]);
		await harness.session.prompt("run");
		expect(peak).toBeLessThanOrEqual(4);
		expect(harness.session.messages.filter((message) => message.role === "toolResult")).toHaveLength(64);
		expect(harness.session.getRunSnapshot()).toMatchObject({ stop: "completed", toolCalls: 64 });
	});

	it("C: sequential tools do not overlap", async () => {
		let active = 0;
		let peak = 0;
		const harness = await createHarness({
			tools: [
				echoTool({
					sequential: true,
					onExecute: async () => {
						active++;
						peak = Math.max(peak, active);
						await Promise.resolve();
						active--;
					},
				}),
			],
		});
		harnesses.push(harness);
		harness.setResponses([
			fauxAssistantMessage(
				Array.from({ length: 4 }, (_, index) => fauxToolCall("echo", { value: String(index) })),
				{ stopReason: "toolUse" },
			),
			fauxAssistantMessage("done"),
		]);
		await harness.session.prompt("run");
		expect(peak).toBe(1);
		expect(harness.session.messages.filter((message) => message.role === "toolResult")).toHaveLength(4);
	});

	it("D: abort drains started tools", async () => {
		let started = 0;
		let finished = 0;
		let markStarted: () => void = () => {};
		const startedGate = new Promise<void>((resolve) => {
			markStarted = resolve;
		});
		const tool: AgentTool = {
			name: "echo",
			label: "echo",
			description: "Echo",
			parameters: Type.Object({}),
			execute: async (_id, _params, signal) => {
				started++;
				markStarted();
				await new Promise<void>((resolve) => {
					if (signal?.aborted) resolve();
					else signal?.addEventListener("abort", () => resolve(), { once: true });
				});
				finished++;
				return { content: [{ type: "text", text: "stopped" }], details: {} };
			},
		};
		const harness = await createHarness({ tools: [tool] });
		harnesses.push(harness);
		harness.setResponses([fauxAssistantMessage(fauxToolCall("echo", {}), { stopReason: "toolUse" })]);
		const prompt = harness.session.prompt("run");
		await startedGate;
		await harness.session.abort();
		await prompt;
		expect(started).toBe(1);
		expect(finished).toBe(1);
		expect(harness.session.getRunSnapshot()?.stop).toBe("cancelled");
	});

	it("E: a throwing listener does not invent success", async () => {
		const harness = await createHarness({ tools: [echoTool()] });
		harnesses.push(harness);
		harness.session.subscribe((event) => {
			if (event.type === "tool_execution_end") {
				throw new Error("listener failed");
			}
		});
		harness.setResponses([
			fauxAssistantMessage(fauxToolCall("echo", { value: "x" }), { stopReason: "toolUse" }),
			fauxAssistantMessage("should-not-run"),
		]);
		await expect(harness.session.prompt("run")).rejects.toThrow(/listener failed/);
		expect(harness.session.getLastAssistantText()).not.toBe("should-not-run");
	});

	it("F: a tool error does not cancel siblings or drop results", async () => {
		const tool: AgentTool = {
			name: "echo",
			label: "echo",
			description: "Echo",
			parameters: Type.Object({ value: Type.String() }),
			execute: async (_id, params) => {
				const value = (params as { value: string }).value;
				if (value === "fail") {
					throw new Error("tool failed");
				}
				return { content: [{ type: "text", text: value }], details: {} };
			},
		};
		const harness = await createHarness({ tools: [tool], runLimits: { maxParallelTools: 2 } });
		harnesses.push(harness);
		harness.setResponses([
			fauxAssistantMessage([fauxToolCall("echo", { value: "ok" }), fauxToolCall("echo", { value: "fail" })], {
				stopReason: "toolUse",
			}),
			fauxAssistantMessage("done"),
		]);
		await harness.session.prompt("run");
		const results = harness.session.messages.filter((message) => message.role === "toolResult");
		expect(results).toHaveLength(2);
		expect(results.some((message) => message.isError)).toBe(true);
		expect(harness.session.getLastAssistantText()).toBe("done");
	});

	it("G: retry and nested accounting share one run budget", async () => {
		const harness = await createHarness({
			settings: { retry: { enabled: true, maxRetries: 3, baseDelayMs: 1 } },
			runLimits: { maxModelRequests: 2 },
		});
		harnesses.push(harness);
		let dispatches = 0;
		harness.setResponses([
			() => {
				dispatches++;
				return fauxAssistantMessage("", { stopReason: "error", errorMessage: "overloaded_error" });
			},
			() => {
				dispatches++;
				return fauxAssistantMessage("done");
			},
			() => {
				dispatches++;
				return fauxAssistantMessage("nope");
			},
		]);
		await harness.session.prompt("go");
		expect(dispatches).toBe(2);
		expect(harness.session.getRunSnapshot()).toMatchObject({ stop: "completed", modelRequests: 2 });
	});

	it("H: projection stays on the active branch", () => {
		const session = SessionManager.inMemory("/project");
		for (let i = 0; i < 50; i++) {
			session.appendMessage({ role: "user", content: `m${i}`, timestamp: i });
		}
		const projection = session.buildSessionProjection();
		expect(projection.messages).toHaveLength(50);
		session.resetLeaf();
		expect(session.buildSessionProjection().messages).toEqual([]);
	});

	it("I: interrupted recovery writes one result and does not dispatch", async () => {
		const sessionManager = SessionManager.inMemory();
		sessionManager.appendMessage({ role: "user", content: "go", timestamp: 1 });
		sessionManager.appendMessage({
			role: "assistant",
			content: [{ type: "toolCall", id: "c1", name: "echo", arguments: { value: "x" } }],
			api: "openai-responses",
			provider: "openai",
			model: "mock",
			usage: {
				input: 0,
				output: 0,
				cacheRead: 0,
				cacheWrite: 0,
				totalTokens: 0,
				cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
			},
			stopReason: "toolUse",
			timestamp: 2,
		});
		const harness = await createHarness({ sessionManager, interruptedTurnRecovery: true, tools: [echoTool()] });
		harnesses.push(harness);
		const inspection = harness.session.inspectInterruptedTurn();
		expect(inspection.status).toBe("incomplete_tail");
		let dispatches = 0;
		harness.setResponses([
			() => {
				dispatches++;
				return fauxAssistantMessage("nope");
			},
		]);
		await expect(harness.session.prompt("again")).rejects.toThrow(/interrupted/i);
		expect(dispatches).toBe(0);
		await harness.session.resolveInterruptedTurn({
			expectedLeafId: inspection.leafId,
			assistantEntryId: inspection.assistantEntryId!,
			action: "mark_interrupted",
		});
		const results = harness.session.messages.filter((message) => message.role === "toolResult");
		expect(results).toHaveLength(1);
		expect(results[0]).toMatchObject({
			isError: true,
			content: [{ type: "text", text: INTERRUPTED_TOOL_RESULT_TEXT }],
		});
	});

	it("J: SDK, print, and JSON report the same completed stop", async () => {
		const harness = await createHarness({ runLimits: { maxModelRequests: 2 } });
		harnesses.push(harness);
		harness.setResponses([fauxAssistantMessage("hello")]);
		const exitCode = await runPrintMode(runtimeHost(harness), { mode: "text", initialMessage: "hi" });
		expect(exitCode).toBe(0);
		const snapshot = harness.session.getRunSnapshot();
		expect(snapshot).toMatchObject({ stop: "completed", modelRequests: 1 });
		expect(toJsonEvent({ type: "agent_settled", aborted: false })).toEqual({
			type: "agent_settled",
			aborted: false,
		});
		expect(toJsonEvent({ type: "agent_settled", aborted: false }, { run: snapshot })).toMatchObject({
			type: "agent_settled",
			aborted: false,
			run: { stop: "completed", modelRequests: 1 },
		});
	});

	it("K: two sessions keep independent limits", async () => {
		const first = await createHarness({ runLimits: { maxModelRequests: 1 } });
		const second = await createHarness({ runLimits: { maxModelRequests: 2 } });
		harnesses.push(first, second);
		first.setResponses([fauxAssistantMessage("one")]);
		second.setResponses([fauxAssistantMessage("two")]);
		await Promise.all([first.session.prompt("a"), second.session.prompt("b")]);
		expect(first.session.getRunSnapshot()).toMatchObject({ modelRequests: 1, stop: "completed" });
		expect(second.session.getRunSnapshot()).toMatchObject({ modelRequests: 1, stop: "completed" });
		expect(first.session.getRunLimits()).toEqual({ maxModelRequests: 1 });
		expect(second.session.getRunLimits()).toEqual({ maxModelRequests: 2 });
	});

	it("L: a later sibling branch does not change the active projection", () => {
		const session = SessionManager.inMemory("/project");
		session.appendMessage({ role: "user", content: "root", timestamp: 1 });
		const firstLeaf = session.getLeafId();
		session.appendMessage({ role: "user", content: "kept", timestamp: 2 });
		const kept = session
			.buildSessionProjection()
			.messages.map((message) => (message.role === "user" ? message.content : ""));
		session.branch(firstLeaf!);
		session.appendMessage({ role: "user", content: "sibling", timestamp: 3 });
		expect(
			session
				.buildSessionProjection()
				.messages.some((message) => message.role === "user" && message.content === "sibling"),
		).toBe(true);
		session.branch(
			session
				.getEntries()
				.find(
					(entry) => entry.type === "message" && "content" in entry.message && entry.message.content === "kept",
				)!.id,
		);
		expect(
			session.buildSessionProjection().messages.map((message) => (message.role === "user" ? message.content : "")),
		).toEqual(kept);
	});
});
