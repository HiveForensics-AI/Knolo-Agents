import type { AgentTool, StreamFn } from "@knolo/agent-core";
import type { Model } from "@knolo/ai";
import { VERSION } from "../../config.ts";
import { getActiveRunLogRecorder, setActiveRunLogRecorder } from "./active.ts";
import { RunLogRecorder } from "./recorder.ts";

export async function withChildRunLog<T>(
	input: {
		agentId: string;
		cwd: string;
		question: string;
		model: Model<any>;
		streamFn: StreamFn;
		tools: AgentTool[];
	},
	run: (wrapped: { streamFn: StreamFn; tools: AgentTool[] }) => Promise<T>,
): Promise<T> {
	const parent = getActiveRunLogRecorder();
	if (!parent?.settings.enabled || !parent.runId) {
		return run({ streamFn: input.streamFn, tools: input.tools });
	}
	const child = new RunLogRecorder({
		settings: parent.settings,
		agentId: input.agentId,
		agentVersion: VERSION,
		cwd: input.cwd,
		input: { question: input.question },
		parentRun: { runId: parent.runId, ...(parent.seal?.runRoot ? { root: parent.seal.runRoot } : {}) },
	});
	await child.start();
	if (child.runId) await parent.recordChildRun(child.runId, input.agentId);
	setActiveRunLogRecorder(child);
	const streamFn: StreamFn = async (model, context, options) => {
		child.holdProviderRequest({
			provider: model.provider,
			modelId: model.id,
			payload: context,
		});
		try {
			const stream = await input.streamFn(model, context, options);
			return stream;
		} catch (error) {
			await child.recordProviderError(error);
			throw error;
		}
	};
	const tools = input.tools.map((tool) => wrapChildTool(tool, child));
	try {
		const result = await run({ streamFn, tools });
		const seal = await child.complete({ answer: "", status: "ok" });
		if (child.runId && seal) await parent.recordChildResult(child.runId, seal.runRoot);
		return result;
	} catch (error) {
		const seal = await child.complete({
			answer: error instanceof Error ? error.message : String(error),
			status: "error",
		});
		if (child.runId && seal) await parent.recordChildResult(child.runId, seal.runRoot);
		throw error;
	} finally {
		setActiveRunLogRecorder(parent);
	}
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
