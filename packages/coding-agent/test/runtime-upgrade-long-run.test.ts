import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AgentTool } from "@knolo/agent-core";
import { fauxAssistantMessage, fauxToolCall } from "@knolo/ai";
import { Type } from "typebox";
import { afterEach, describe, expect, it } from "vitest";
import type { ExtensionAPI } from "../src/core/extensions/types.ts";
import { INTERRUPTED_TOOL_RESULT_TEXT } from "../src/core/interrupted-turn.ts";
import { SessionManager } from "../src/core/session-manager.ts";
import { createHarness, type Harness } from "./suite/harness.ts";

function echoTool(): AgentTool {
	return {
		name: "echo",
		label: "echo",
		description: "Echo a value.",
		parameters: Type.Object({ value: Type.String() }),
		execute: async (_id, params) => ({
			content: [{ type: "text", text: (params as { value: string }).value }],
			details: {},
		}),
	};
}

function nestedParentExtension(knolo: ExtensionAPI): void {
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
		description: "Calls child twice.",
		parameters: Type.Object({}),
		execute: async (_id, _params, _signal, _onUpdate, ctx) => {
			await ctx.executeTool("child", {});
			await ctx.executeTool("child", {});
			return { content: [{ type: "text", text: "parent-ok" }], details: {} };
		},
	});
}

function compactSummaryExtension(knolo: ExtensionAPI): void {
	knolo.on("session_before_compact", async (event) => ({
		compaction: {
			summary: "runtime-upgrade-long-run compacted history",
			firstKeptEntryId: event.preparation.firstKeptEntryId,
			tokensBefore: event.preparation.tokensBefore,
			details: { source: "runtime-upgrade-long-run" },
		},
	}));
}

describe("offline runtime upgrade long run", () => {
	const harnesses: Harness[] = [];
	const roots: string[] = [];

	afterEach(() => {
		while (harnesses.length > 0) harnesses.pop()?.cleanup();
		while (roots.length > 0) {
			const root = roots.pop();
			if (root) rmSync(root, { recursive: true, force: true });
		}
	});

	it("chains retry, 64 tools, nested calls, compaction, interruption, and recovery", async () => {
		const root = mkdtempSync(join(tmpdir(), "knolo-runtime-upgrade-"));
		roots.push(root);
		const workspace = join(root, "workspace");
		const sessionDir = join(root, "sessions");
		mkdirSync(workspace, { recursive: true });
		const sessionManager = SessionManager.create(workspace, sessionDir);

		const harness = await createHarness({
			cwd: workspace,
			sessionManager,
			tools: [echoTool()],
			initialActiveToolNames: ["echo", "parent", "child"],
			extensionFactories: [nestedParentExtension, compactSummaryExtension],
			settings: {
				retry: { enabled: true, maxRetries: 3, baseDelayMs: 1 },
				compaction: { enabled: false, keepRecentTokens: 50, reserveTokens: 50 },
			},
			interruptedTurnRecovery: true,
			runLimits: { maxModelRequests: 8, maxToolCalls: 80, maxParallelTools: 8, maxNestedDepth: 2 },
		});
		harnesses.push(harness);
		await harness.session.bindExtensions({});

		let dispatches = 0;
		harness.setResponses([
			() => {
				dispatches++;
				return fauxAssistantMessage("", { stopReason: "error", errorMessage: "overloaded_error" });
			},
			() => {
				dispatches++;
				return fauxAssistantMessage("retried");
			},
		]);
		await harness.session.prompt("start");
		expect(dispatches).toBe(2);
		expect(harness.session.getRunSnapshot()).toMatchObject({ stop: "completed", modelRequests: 2 });

		harness.setResponses([
			fauxAssistantMessage(
				Array.from({ length: 64 }, (_, index) => fauxToolCall("echo", { value: String(index) })),
				{ stopReason: "toolUse" },
			),
			fauxAssistantMessage("tools-done"),
		]);
		await harness.session.prompt("tools");
		expect(harness.session.messages.filter((message) => message.role === "toolResult")).toHaveLength(64);
		expect(harness.session.getRunSnapshot()).toMatchObject({ stop: "completed", toolCalls: 64 });

		harness.setResponses([
			fauxAssistantMessage([fauxToolCall("parent", {})], { stopReason: "toolUse" }),
			fauxAssistantMessage("nested-done"),
		]);
		await harness.session.prompt("nested");
		const parentResult = harness.session.messages.find(
			(message) => message.role === "toolResult" && message.toolName === "parent",
		);
		expect(parentResult).toMatchObject({
			nestedCalls: { calls: [{ name: "child" }, { name: "child" }] },
		});
		expect(harness.session.getRunSnapshot()).toMatchObject({ nestedCalls: 2 });

		harness.setResponses([
			fauxAssistantMessage(`old-history:${"a".repeat(800)}`),
			fauxAssistantMessage(`recent-history:${"b".repeat(800)}`),
		]);
		await harness.session.prompt("seed old history");
		await harness.session.prompt("seed recent history");
		await harness.session.compact();
		expect(harness.sessionManager.getBranch().some((entry) => entry.type === "compaction")).toBe(true);

		harness.sessionManager.appendMessage({
			role: "assistant",
			content: [{ type: "toolCall", id: "crash-1", name: "echo", arguments: { value: "x" } }],
			api: harness.getModel().api,
			provider: harness.getModel().provider,
			model: harness.getModel().id,
			usage: {
				input: 0,
				output: 0,
				cacheRead: 0,
				cacheWrite: 0,
				totalTokens: 0,
				cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
			},
			stopReason: "toolUse",
			timestamp: Date.now(),
		});
		harness.session.agent.state.messages = harness.sessionManager.buildSessionContext().messages;
		const inspection = harness.session.inspectInterruptedTurn();
		expect(inspection.status).toBe("incomplete_tail");
		await harness.session.resolveInterruptedTurn({
			expectedLeafId: inspection.leafId,
			assistantEntryId: inspection.assistantEntryId!,
			action: "mark_interrupted",
		});
		expect(harness.session.inspectInterruptedTurn().status).toBe("clean");
		const recovered = harness.session.messages.filter(
			(message) => message.role === "toolResult" && message.toolCallId === "crash-1",
		);
		expect(recovered).toHaveLength(1);
		expect(recovered[0]).toMatchObject({
			isError: true,
			content: [{ type: "text", text: INTERRUPTED_TOOL_RESULT_TEXT }],
		});

		const sessionFile = harness.sessionManager.getSessionFile();
		expect(sessionFile).toBeDefined();
		harness.cleanup();
		harnesses.pop();

		const resumedManager = SessionManager.open(sessionFile!, sessionDir, workspace);
		const resumed = await createHarness({
			cwd: workspace,
			sessionManager: resumedManager,
			tools: [echoTool()],
			interruptedTurnRecovery: true,
		});
		harnesses.push(resumed);
		resumed.session.agent.state.messages = resumed.sessionManager.buildSessionContext().messages;
		expect(resumed.session.inspectInterruptedTurn().status).toBe("clean");
		expect(
			resumed.session.messages.filter(
				(message) => message.role === "toolResult" && message.toolCallId === "crash-1",
			),
		).toHaveLength(1);
	});
});
