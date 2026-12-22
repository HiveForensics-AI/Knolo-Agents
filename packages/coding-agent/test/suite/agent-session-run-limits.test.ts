import { fauxAssistantMessage, fauxToolCall } from "@knolo/ai";
import { Type } from "typebox";
import { afterEach, describe, expect, it } from "vitest";
import type { ExtensionAPI } from "../../src/core/extensions/types.ts";
import { createHarness, type Harness } from "./harness.ts";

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
			const first = await ctx.executeTool("child", {});
			const second = await ctx.executeTool("child", {});
			const text = [first, second]
				.map((outcome) => (outcome.result.content[0] as { text: string }).text)
				.join(" | ");
			return { content: [{ type: "text", text }], details: {} };
		},
	});
}

describe("AgentSession run limits", () => {
	const harnesses: Harness[] = [];

	afterEach(() => {
		while (harnesses.length > 0) harnesses.pop()?.cleanup();
	});

	it("shares one budget across retry and nested calls, then stops with model_limit", async () => {
		const harness = await createHarness({
			initialActiveToolNames: ["parent", "child"],
			extensionFactories: [nestedParentExtension],
			settings: { retry: { enabled: true, maxRetries: 3, baseDelayMs: 1 } },
			runLimits: { maxModelRequests: 2 },
		});
		harnesses.push(harness);
		await harness.session.bindExtensions({});

		let dispatches = 0;
		const retryEvents: string[] = [];
		harness.session.subscribe((event) => {
			if (event.type === "auto_retry_start") retryEvents.push(`start:${event.attempt}`);
		});
		harness.setResponses([
			() => {
				dispatches++;
				return fauxAssistantMessage("", { stopReason: "error", errorMessage: "overloaded_error" });
			},
			() => {
				dispatches++;
				return fauxAssistantMessage([fauxToolCall("parent", {})], { stopReason: "toolUse" });
			},
			() => {
				dispatches++;
				return fauxAssistantMessage("should-not-run");
			},
		]);

		let settledSnapshot: ReturnType<typeof harness.session.getRunSnapshot>;
		harness.session.subscribe((event) => {
			if (event.type === "agent_settled") settledSnapshot = harness.session.getRunSnapshot();
		});
		await harness.session.prompt("go");

		const snapshot = harness.session.getRunSnapshot();
		expect(settledSnapshot).toMatchObject({ state: "settled", stop: "model_limit" });
		const toolResults = harness.session.messages.filter((message) => message.role === "toolResult");
		expect(dispatches).toBe(2);
		expect(retryEvents).toEqual(["start:1"]);
		expect(toolResults).toHaveLength(1);
		expect(toolResults[0]).toMatchObject({
			toolName: "parent",
			nestedCalls: {
				calls: [
					{ name: "child", status: "ok" },
					{ name: "child", status: "ok" },
				],
			},
		});
		expect(snapshot).toMatchObject({
			state: "settled",
			stop: "model_limit",
			modelRequests: 2,
			toolCalls: 3,
			nestedCalls: 2,
		});
	});

	it("settles completed when the second request finishes with text", async () => {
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
				return fauxAssistantMessage("should-not-run");
			},
		]);

		await harness.session.prompt("go");

		expect(dispatches).toBe(2);
		expect(harness.session.getRunSnapshot()).toMatchObject({
			state: "settled",
			stop: "completed",
			modelRequests: 2,
		});
	});

	it("does not emit auto_retry_start when the model budget cannot admit a retry", async () => {
		const harness = await createHarness({
			settings: { retry: { enabled: true, maxRetries: 3, baseDelayMs: 1 } },
			runLimits: { maxModelRequests: 1 },
		});
		harnesses.push(harness);

		let dispatches = 0;
		const retryEvents: string[] = [];
		harness.session.subscribe((event) => {
			if (event.type === "auto_retry_start" || event.type === "auto_retry_end") retryEvents.push(event.type);
		});
		harness.setResponses([
			() => {
				dispatches++;
				return fauxAssistantMessage("", { stopReason: "error", errorMessage: "overloaded_error" });
			},
			() => {
				dispatches++;
				return fauxAssistantMessage("should-not-run");
			},
		]);

		await harness.session.prompt("go");

		expect(dispatches).toBe(1);
		expect(retryEvents).toEqual([]);
		expect(harness.session.getRunSnapshot()).toMatchObject({
			state: "settled",
			stop: "model_limit",
			modelRequests: 1,
		});
	});
});
