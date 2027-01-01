import { Agent, type AgentTool, type StreamFn } from "@knolo/agent-core";
import type { Model } from "@knolo/ai";
import { getActiveRunLogRecorder } from "../../extensions/runlog/active.ts";
import { withChildRunLog } from "../../extensions/runlog/child.ts";
import { assembleChildPrompt } from "./context.ts";
import type { Assignment, AttemptOutcome } from "./contracts.ts";
import { acceptSubmission } from "./report.ts";
import { listSnapshot, readSnapshot, type Snapshot, searchSnapshot } from "./snapshot.ts";

export const MANAGED_CHILD_TOOLS = ["list_snapshot", "read_snapshot", "search_snapshot", "submit_report"] as const;

export type ChildClock = {
	now: () => number;
};

export type ChildUsage = {
	input?: number;
	output?: number;
	estimated: boolean;
};

export type ChildRunRequest = {
	assignment: Assignment;
	snapshot: Snapshot;
	model: Model<any>;
	streamFn: StreamFn;
	signal: AbortSignal;
	sessionId: string;
	cwd?: string;
	reserveModelRequest?: () => boolean;
	onUsage?: (usage: ChildUsage) => void;
	history?: readonly string[];
	contextMode?: "brief" | "selected-history" | "follow-up";
};

export type ChildRunner = (request: ChildRunRequest) => Promise<AttemptOutcome>;

function textResult(text: string, details: unknown = {}) {
	return { content: [{ type: "text" as const, text }], details };
}

export function createSnapshotTools(
	snapshot: Snapshot,
	_assignment: Assignment,
	onSubmit: (value: unknown) => void,
): AgentTool[] {
	return [
		{
			name: "list_snapshot",
			label: "List snapshot",
			description: "List authorized snapshot files.",
			parameters: { type: "object", properties: {}, additionalProperties: false },
			execute: async () => {
				const files = listSnapshot(snapshot);
				return textResult(files.join("\n"), { files });
			},
		},
		{
			name: "read_snapshot",
			label: "Read snapshot",
			description: "Read an authorized snapshot file.",
			parameters: {
				type: "object",
				properties: {
					path: { type: "string" },
					start: { type: "number" },
					end: { type: "number" },
				},
				required: ["path"],
				additionalProperties: false,
			},
			execute: async (_id, params) => {
				const request = params as { path: string; start?: number; end?: number };
				const read = readSnapshot(snapshot, String(request.path), request.start ?? 0, request.end);
				return textResult(read.text, read);
			},
		},
		{
			name: "search_snapshot",
			label: "Search snapshot",
			description: "Search authorized snapshot files.",
			parameters: {
				type: "object",
				properties: { query: { type: "string" } },
				required: ["query"],
				additionalProperties: false,
			},
			execute: async (_id, params) => {
				const matches = searchSnapshot(snapshot, String((params as { query: string }).query));
				return textResult(JSON.stringify(matches), { matches });
			},
		},
		{
			name: "submit_report",
			label: "Submit report",
			description: "Submit the structured report for this assignment.",
			parameters: { type: "object", additionalProperties: true },
			execute: async (_id, params) => {
				onSubmit(params);
				return { ...textResult("Report staged."), terminate: true };
			},
		},
	] as AgentTool[];
}

function lastAssistant(agent: Agent) {
	return [...agent.state.messages].reverse().find((message) => message.role === "assistant");
}

export function sumChildUsage(agent: Agent): ChildUsage {
	let input = 0;
	let output = 0;
	let estimated = false;
	let seen = false;
	for (const message of agent.state.messages) {
		if (message.role !== "assistant") continue;
		seen = true;
		if (!message.usage) {
			estimated = true;
			continue;
		}
		input += message.usage.input ?? 0;
		output += message.usage.output ?? 0;
	}
	return { input, output, estimated: estimated || !seen };
}

function toolNamesOf(message: { content: Array<{ type: string; name?: string }> }): string[] {
	return message.content.filter((part) => part.type === "toolCall").map((part) => part.name ?? "");
}

export async function runManagedChild(request: ChildRunRequest): Promise<AttemptOutcome> {
	if (request.signal.aborted) return { kind: "cancelled" };
	let staged: unknown;
	const tools = createSnapshotTools(request.snapshot, request.assignment, (value) => {
		staged = value;
	});
	if (tools.map((tool) => tool.name).join(",") !== MANAGED_CHILD_TOOLS.join(",")) {
		return { kind: "failed", reason: "protocol" };
	}

	const baseStreamFn: StreamFn = async (model, context, options) => {
		if (request.reserveModelRequest && !request.reserveModelRequest()) {
			throw Object.assign(new Error("Child model budget exhausted"), { code: "budget" });
		}
		return request.streamFn(model, context, options);
	};

	return withChildRunLog(
		{
			agentId: "knolo-agent-child",
			cwd: request.cwd ?? process.cwd(),
			question: request.assignment.question,
			model: request.model,
			streamFn: baseStreamFn,
			tools,
			parentSessionId: request.assignment.parentSessionId,
		},
		async ({ streamFn, tools: recordedTools }) => {
			const agent = new Agent({
				streamFn,
				sessionId: request.sessionId,
				initialState: {
					systemPrompt: assembleChildPrompt(request.assignment, {
						snapshotPaths: listSnapshot(request.snapshot),
						mode: request.contextMode ?? (request.history?.length ? "selected-history" : "brief"),
						history: request.history,
					}),
					model: request.model,
					tools: recordedTools,
				},
				runLimits: { maxModelRequests: request.assignment.maxTurns },
			});
			const unsubscribe = agent.subscribe(async (event) => {
				const childRecorder = getActiveRunLogRecorder();
				if (!childRecorder || event.type !== "message_end" || event.message.role !== "assistant") return;
				await childRecorder.recordFinishedResponse(event.message);
			});

			const abort = () => agent.abort();
			request.signal.addEventListener("abort", abort, { once: true });
			let correctionUsed = false;
			try {
				if (request.signal.aborted) {
					abort();
					return { kind: "cancelled" };
				}
				await agent.prompt(request.assignment.question);
				for (;;) {
					if (request.signal.aborted) return { kind: "cancelled" };
					const last = lastAssistant(agent);
					if (!last || last.role !== "assistant") return { kind: "failed", reason: "incomplete" };
					if (last.stopReason === "length") return { kind: "failed", reason: "truncated" };
					if (last.stopReason === "error") return { kind: "failed", reason: "provider" };
					if (last.stopReason === "aborted") return { kind: "cancelled" };
					request.onUsage?.(sumChildUsage(agent));
					const names = toolNamesOf(last);
					const acceptance = acceptSubmission(
						request.assignment,
						request.snapshot,
						names.map((name) => ({ name })),
						staged,
						correctionUsed,
					);
					if (acceptance.ok) return { kind: "reported", report: acceptance.report };
					if (!acceptance.correctionAllowed || correctionUsed) return { kind: "failed", reason: "protocol" };
					correctionUsed = true;
					staged = undefined;
					await agent.prompt(`Correct the report: ${acceptance.error}`);
				}
			} catch (error) {
				if (request.signal.aborted) return { kind: "cancelled" };
				if (error instanceof Error && "code" in error && error.code === "budget") {
					return { kind: "failed", reason: "budget" };
				}
				return { kind: "failed", reason: "provider" };
			} finally {
				unsubscribe();
				request.signal.removeEventListener("abort", abort);
			}
		},
		(outcome) => (outcome.kind === "reported" ? "ok" : "error"),
	);
}
