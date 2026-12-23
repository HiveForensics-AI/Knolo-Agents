import type { AgentMessage } from "@knolo/agent-core";
import type { AssistantMessage, ToolResultMessage } from "@knolo/ai";
import type { SessionEntry, SessionMessageEntry, SessionProjection } from "./session-manager.ts";

export const INTERRUPTED_TOOL_RESULT_TEXT =
	"Execution was interrupted. The external effect is unknown. Inspect existing state before attempting this operation again.";

export type InterruptedTurnStatus = "clean" | "incomplete_tail" | "ambiguous";

export interface InterruptedToolCallInspection {
	toolCallId: string;
	toolName: string;
	position: number;
	status: "result_present" | "missing";
}

export interface InterruptedTurnInspection {
	status: InterruptedTurnStatus;
	leafId: string | null;
	assistantEntryId?: string;
	calls: InterruptedToolCallInspection[];
}

export class InterruptedTurnError extends Error {
	readonly code: "disabled" | "busy" | "stale" | "ambiguous" | "idle_required" | "clean";

	constructor(code: InterruptedTurnError["code"], message: string) {
		super(message);
		this.name = "InterruptedTurnError";
		this.code = code;
	}
}

function isMessageEntry(entry: SessionEntry): entry is SessionMessageEntry {
	return entry.type === "message";
}

function toolCallsOf(message: AgentMessage): Array<{ id: string; name: string }> | undefined {
	if (message.role !== "assistant") return undefined;
	const calls: Array<{ id: string; name: string }> = [];
	for (const block of (message as AssistantMessage).content) {
		if (block.type !== "toolCall") continue;
		if (!block.id || !block.name) return undefined;
		calls.push({ id: block.id, name: block.name });
	}
	return calls;
}

function isConversationalBoundary(message: AgentMessage): boolean {
	return message.role === "user" || message.role === "assistant" || message.role === "custom";
}

/**
 * Inspect the active branch for an interrupted top-level tool group.
 * Returns IDs, names, and statuses only. The inspector itself has no write effects.
 */
export function inspectInterruptedTurn(
	branch: readonly SessionEntry[],
	leafId: string | null,
	projection?: SessionProjection,
): InterruptedTurnInspection {
	const messageEntries = branch.filter(isMessageEntry);
	let assistantIndex = -1;
	for (let index = messageEntries.length - 1; index >= 0; index--) {
		const calls = toolCallsOf(messageEntries[index]!.message);
		if (calls && calls.length > 0) {
			assistantIndex = index;
			break;
		}
	}

	if (assistantIndex < 0) {
		return { status: "clean", leafId, calls: [] };
	}

	const assistantEntry = messageEntries[assistantIndex]!;
	const calls = toolCallsOf(assistantEntry.message);
	if (!calls) {
		return { status: "ambiguous", leafId, assistantEntryId: assistantEntry.id, calls: [] };
	}

	const seen = new Set<string>();
	for (const call of calls) {
		if (seen.has(call.id)) {
			return {
				status: "ambiguous",
				leafId,
				assistantEntryId: assistantEntry.id,
				calls: calls.map((item, position) => ({
					toolCallId: item.id,
					toolName: item.name,
					position,
					status: "missing",
				})),
			};
		}
		seen.add(call.id);
	}

	const following = messageEntries.slice(assistantIndex + 1);
	const results: ToolResultMessage[] = [];
	let sawLaterBoundary = false;
	for (const entry of following) {
		if (entry.message.role === "toolResult") {
			if (sawLaterBoundary) {
				return {
					status: "ambiguous",
					leafId,
					assistantEntryId: assistantEntry.id,
					calls: calls.map((item, position) => ({
						toolCallId: item.id,
						toolName: item.name,
						position,
						status: "missing",
					})),
				};
			}
			results.push(entry.message);
			continue;
		}
		if (isConversationalBoundary(entry.message)) {
			sawLaterBoundary = true;
		}
	}
	if (sawLaterBoundary) {
		const complete =
			results.length === calls.length && results.every((result, index) => result.toolCallId === calls[index]?.id);
		if (complete) {
			return {
				status: "clean",
				leafId,
				assistantEntryId: assistantEntry.id,
				calls: calls.map((item, position) => ({
					toolCallId: item.id,
					toolName: item.name,
					position,
					status: "result_present",
				})),
			};
		}
		return {
			status: "ambiguous",
			leafId,
			assistantEntryId: assistantEntry.id,
			calls: calls.map((item, position) => ({
				toolCallId: item.id,
				toolName: item.name,
				position,
				status: "missing",
			})),
		};
	}

	const branchIndex = branch.findIndex((entry) => entry.id === assistantEntry.id);
	if (branchIndex >= 0) {
		for (const entry of branch.slice(branchIndex + 1)) {
			if (entry.type === "compaction" || entry.type === "branch_summary") {
				return {
					status: "ambiguous",
					leafId,
					assistantEntryId: assistantEntry.id,
					calls: calls.map((item, position) => ({
						toolCallId: item.id,
						toolName: item.name,
						position,
						status: "missing",
					})),
				};
			}
		}
	}

	const inspections: InterruptedToolCallInspection[] = calls.map((call, position) => ({
		toolCallId: call.id,
		toolName: call.name,
		position,
		status: "missing",
	}));

	if (results.length > calls.length) {
		return { status: "ambiguous", leafId, assistantEntryId: assistantEntry.id, calls: inspections };
	}

	for (let index = 0; index < results.length; index++) {
		const result = results[index]!;
		const expected = calls[index]!;
		if (result.toolCallId !== expected.id) {
			return { status: "ambiguous", leafId, assistantEntryId: assistantEntry.id, calls: inspections };
		}
		inspections[index] = { ...inspections[index]!, status: "result_present" };
	}

	if (projection) {
		const projectedAssistant = projection.messages.find(
			(message) => message.role === "assistant" && toolCallsOf(message)?.some((call) => call.id === calls[0]?.id),
		);
		if (!projectedAssistant && results.length < calls.length) {
			return { status: "ambiguous", leafId, assistantEntryId: assistantEntry.id, calls: inspections };
		}
	}

	const missing = inspections.some((call) => call.status === "missing");
	return {
		status: missing ? "incomplete_tail" : "clean",
		leafId,
		assistantEntryId: assistantEntry.id,
		calls: inspections,
	};
}

export function createInterruptedToolResult(toolCallId: string, toolName: string): ToolResultMessage {
	return {
		role: "toolResult",
		toolCallId,
		toolName,
		content: [{ type: "text", text: INTERRUPTED_TOOL_RESULT_TEXT }],
		isError: true,
		timestamp: Date.now(),
	};
}
