import type { AgentTool, StreamFn } from "@knolo/agent-core";
import type { Model } from "@knolo/ai";
import { VERSION } from "../../config.ts";
import { isCacheWarmingRequest } from "../../core/cache-warmer.ts";
import { getActiveRunLogRecorder, runWithRunLogRecorder } from "./active.ts";
import { RunLogRecorder } from "./recorder.ts";

export async function withChildRunLog<T>(
	input: {
		agentId: string;
		cwd: string;
		question: string;
		model: Model<any>;
		streamFn: StreamFn;
		tools: AgentTool[];
		parentSessionId?: string;
	},
	run: (wrapped: { streamFn: StreamFn; tools: AgentTool[] }) => Promise<T>,
	statusOf: (result: T) => "ok" | "error" = () => "ok",
): Promise<T> {
	const parent = getActiveRunLogRecorder(input.parentSessionId);
	if (!parent?.settings.enabled || !parent.runId) {
		return run({ streamFn: input.streamFn, tools: input.tools });
	}
	const child = new RunLogRecorder({
		settings: parent.settings,
		agentId: input.agentId,
		agentVersion: VERSION,
		cwd: parent.cwd,
		input: { question: input.question },
		parentRun: { runId: parent.runId, ...(parent.seal?.runRoot ? { root: parent.seal.runRoot } : {}) },
	});
	await child.start();
	if (child.runId) await parent.recordChildRun(child.runId, input.agentId);
	return runWithRunLogRecorder(child, async () => {
		const streamFn: StreamFn = async (model, context, options) => {
			const previousOnPayload = options?.onPayload;
			const recordedOptions = {
				...options,
				onPayload: async (payload: unknown, payloadModel: typeof model) => {
					const next = previousOnPayload ? await previousOnPayload(payload, payloadModel) : payload;
					if (isCacheWarmingRequest()) return next;
					const requestModel = payloadModel ?? model;
					child.holdProviderRequest({
						provider: requestModel.provider,
						modelId: requestModel.id,
						payload: next ?? payload,
					});
					return next;
				},
			};
			try {
				const stream = await input.streamFn(model, context, recordedOptions);
				return stream;
			} catch (error) {
				await child.recordProviderError(error);
				throw error;
			}
		};
		const tools = input.tools.map((tool) => wrapChildTool(tool, child));
		try {
			const result = await run({ streamFn, tools });
			const status = statusOf(result);
			const seal = await child.complete({
				answer: status === "ok" ? "" : "child run failed",
				status,
			});
			if (child.runId && seal) await parent.recordChildResult(child.runId, seal.runRoot);
			return result;
		} catch (error) {
			const seal = await child.complete({
				answer: error instanceof Error ? error.message : String(error),
				status: "error",
			});
			if (child.runId && seal) await parent.recordChildResult(child.runId, seal.runRoot);
			throw error;
		}
	});
}

function wrapChildTool(tool: AgentTool, child: RunLogRecorder): AgentTool {
	return {
		...tool,
		execute: async (toolCallId, params, signal, onUpdate) => {
			await child.recordToolCall({
				callId: toolCallId,
				tool: tool.name,
				args: params,
				decision: "allow",
			});
			try {
				const result = await tool.execute(toolCallId, params, signal, onUpdate);
				await child.recordToolResult({
					callId: toolCallId,
					tool: tool.name,
					output: result.content,
					isError: false,
					details: result.details,
					structuredContent: result.structuredContent,
				});
				return result;
			} catch (error) {
				await child.recordToolResult({
					callId: toolCallId,
					tool: tool.name,
					output: { error: error instanceof Error ? error.message : String(error) },
					isError: true,
				});
				throw error;
			}
		},
	};
}
