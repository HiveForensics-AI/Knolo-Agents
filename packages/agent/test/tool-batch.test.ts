import { type AssistantMessage, createAssistantMessageEventStream, type Model, type UserMessage } from "@knolo/ai";
import { obj, str } from "@knolo/schema";
import { describe, expect, it } from "vitest";
import { Agent } from "../src/agent.ts";
import { agentLoop, runAgentLoop } from "../src/agent-loop.ts";
import type { AgentEvent, AgentLoopConfig, AgentMessage, AgentTool } from "../src/types.ts";

function createModel(): Model<"openai-responses"> {
	return {
		id: "mock",
		name: "mock",
		api: "openai-responses",
		provider: "openai",
		baseUrl: "https://example.invalid",
		reasoning: false,
		input: ["text"],
		cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
		contextWindow: 8192,
		maxTokens: 2048,
	};
}

function createUserMessage(text: string): UserMessage {
	return { role: "user", content: text, timestamp: Date.now() };
}

function identityConverter(messages: AgentMessage[]) {
	return messages.filter(
		(message) =>
			message.role === "system" ||
			message.role === "user" ||
			message.role === "assistant" ||
			message.role === "toolResult",
	) as never;
}

function createAssistantMessage(content: AssistantMessage["content"], stopReason: AssistantMessage["stopReason"]) {
	return {
		role: "assistant" as const,
		content,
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
		stopReason,
		timestamp: Date.now(),
	};
}

async function waitFor(predicate: () => boolean): Promise<void> {
	for (let i = 0; i < 200; i++) {
		if (predicate()) return;
		await new Promise((resolve) => setImmediate(resolve));
	}
	throw new Error("condition not reached");
}

describe("parallel tool batch limits", () => {
	it.each([1, 4, 8, undefined] as const)("starts at most %s tool bodies concurrently", async (cap) => {
		const schema = obj({ value: str() });
		let active = 0;
		let peak = 0;
		let started = 0;
		const release = Promise.withResolvers<void>();
		const tool: AgentTool<typeof schema, { value: string }> = {
			name: "echo",
			label: "Echo",
			description: "Echo",
			parameters: schema,
			async execute(_id, params) {
				active++;
				started++;
				peak = Math.max(peak, active);
				await release.promise;
				active--;
				return { content: [{ type: "text", text: params.value }], details: { value: params.value } };
			},
		};
		const calls = Array.from({ length: 64 }, (_, index) => ({
			type: "toolCall" as const,
			id: `tool-${index}`,
			name: "echo",
			arguments: { value: String(index) },
		}));
		let turn = 0;
		const config: AgentLoopConfig = {
			model: createModel(),
			convertToLlm: identityConverter,
			...(cap === undefined ? {} : { maxParallelTools: cap }),
		};
		const stream = agentLoop([createUserMessage("run")], { messages: [], tools: [tool] }, config, undefined, () => {
			const response = createAssistantMessageEventStream();
			queueMicrotask(() => {
				if (turn++ === 0) {
					response.push({
						type: "done",
						reason: "toolUse",
						message: createAssistantMessage(calls, "toolUse"),
					});
				} else {
					response.push({
						type: "done",
						reason: "stop",
						message: createAssistantMessage([{ type: "text", text: "done" }], "stop"),
					});
				}
			});
			return response;
		});
		const consumed = (async () => {
			for await (const event of stream) void event;
		})();
		const expectedPeak = cap ?? 64;
		await waitFor(() => started >= expectedPeak && active === expectedPeak);
		expect(peak).toBe(expectedPeak);
		release.resolve();
		await consumed;
		const messages = await stream.result();
		expect(messages.filter((message) => message.role === "toolResult")).toHaveLength(64);
		expect(peak).toBe(expectedPeak);
	});

	it("rejects a non-positive maxParallelTools value", async () => {
		expect(() => new Agent({ streamFn: () => createAssistantMessageEventStream(), maxParallelTools: 0 })).toThrow(
			/positive safe integer/,
		);
	});

	it("drains started tools after a tool_execution_end sink throws", async () => {
		const schema = obj({ value: str() });
		let active = 0;
		const honorStarted = Promise.withResolvers<void>();
		const ignoreStarted = Promise.withResolvers<void>();
		const releaseIgnore = Promise.withResolvers<void>();
		const honor: AgentTool<typeof schema, { value: string }> = {
			name: "honor",
			label: "Honor",
			description: "Honors abort",
			parameters: schema,
			async execute() {
				active++;
				honorStarted.resolve();
				active--;
				return { content: [{ type: "text", text: "honored" }], details: { value: "honor" } };
			},
		};
		const ignore: AgentTool<typeof schema, { value: string }> = {
			name: "ignore",
			label: "Ignore",
			description: "Ignores abort until released",
			parameters: schema,
			async execute() {
				active++;
				ignoreStarted.resolve();
				await releaseIgnore.promise;
				active--;
				return { content: [{ type: "text", text: "ignored" }], details: { value: "ignore" } };
			},
		};
		const failure = new Error("end sink");
		let ends = 0;
		const eventsAfterReject: AgentEvent[] = [];
		let rejected = false;
		const run = runAgentLoop(
			[createUserMessage("run")],
			{ messages: [], tools: [honor, ignore] },
			{ model: createModel(), convertToLlm: identityConverter },
			async (event) => {
				if (rejected) eventsAfterReject.push(event);
				if (event.type === "tool_execution_end") {
					ends++;
					if (ends === 1) throw failure;
				}
			},
			undefined,
			() => {
				const response = createAssistantMessageEventStream();
				queueMicrotask(() => {
					response.push({
						type: "done",
						reason: "toolUse",
						message: createAssistantMessage(
							[
								{ type: "toolCall", id: "t1", name: "honor", arguments: { value: "a" } },
								{ type: "toolCall", id: "t2", name: "ignore", arguments: { value: "b" } },
							],
							"toolUse",
						),
					});
				});
				return response;
			},
		);
		const outcome = run.then(
			() => "resolved" as const,
			(error) => error,
		);
		await Promise.all([honorStarted.promise, ignoreStarted.promise]);
		await waitFor(() => ends === 1);
		expect(await Promise.race([outcome, Promise.resolve("pending" as const)])).toBe("pending");
		expect(active).toBe(1);
		releaseIgnore.resolve();
		expect(await outcome).toBe(failure);
		rejected = true;
		expect(active).toBe(0);
		expect(eventsAfterReject).toEqual([]);
	});
});

describe("observer failures", () => {
	it("rejects the prompt when a subscriber throws and does not synthesize a provider failure", async () => {
		const failure = new Error("observer");
		const agent = new Agent({
			streamFn: () => {
				const stream = createAssistantMessageEventStream();
				queueMicrotask(() => {
					stream.push({
						type: "done",
						reason: "stop",
						message: createAssistantMessage([{ type: "text", text: "ok" }], "stop"),
					});
				});
				return stream;
			},
		});
		const events: string[] = [];
		agent.subscribe((event) => {
			events.push(event.type);
			if (event.type === "agent_end") throw failure;
		});
		await expect(agent.prompt("hello")).rejects.toBe(failure);
		expect(events.filter((type) => type === "agent_end")).toHaveLength(1);
		await agent.waitForIdle();
	});
});
