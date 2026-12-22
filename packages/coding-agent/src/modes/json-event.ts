import type { RunSnapshot } from "@knolo/agent-core";
import type { Usage } from "@knolo/ai";
import type { AgentSessionEvent } from "../core/agent-session.ts";

type WithoutPartial<T> = T extends { partial: unknown } ? Omit<T, "partial"> : T;

type ToJsonAssistantMessageEvent<T> = T extends { type: "toolcall_start"; partial: unknown }
	? WithoutPartial<T> & { id: string; toolName: string }
	: WithoutPartial<T>;

type MessageUpdateEvent = Extract<AgentSessionEvent, { type: "message_update" }>;
type JsonMessageUpdateEvent = {
	type: "message_update";
	usage: Usage;
	assistantMessageEvent: ToJsonAssistantMessageEvent<MessageUpdateEvent["assistantMessageEvent"]>;
};

type JsonAgentSettledEvent = Extract<AgentSessionEvent, { type: "agent_settled" }> & {
	run?: RunSnapshot;
};

/** Session event shape emitted by the JSON and RPC stdout protocols. */
export type JsonAgentSessionEvent =
	| Exclude<AgentSessionEvent, { type: "message_update" | "agent_settled" }>
	| JsonMessageUpdateEvent
	| JsonAgentSettledEvent;

export interface ToJsonEventOptions {
	/** When set, configured runs include this snapshot on `agent_settled`. */
	run?: RunSnapshot;
}

function toJsonAssistantMessageEvent(
	event: MessageUpdateEvent["assistantMessageEvent"],
): JsonMessageUpdateEvent["assistantMessageEvent"] {
	if (event.type === "toolcall_start") {
		const toolCall = event.partial.content[event.contentIndex];
		if (toolCall?.type !== "toolCall") {
			throw new Error(`toolcall_start content at index ${event.contentIndex} is not a tool call`);
		}
		const { partial: _partial, ...deltaEvent } = event;
		return { ...deltaEvent, id: toolCall.id, toolName: toolCall.name };
	}

	if (!("partial" in event)) {
		return event;
	}

	const { partial: _partial, ...deltaEvent } = event;
	return deltaEvent;
}

/**
 * Remove cumulative assistant snapshots from streaming wire events.
 * `message_start` provides the initial message, deltas build it, and
 * `message_end` provides the final authoritative message. Cumulative usage,
 * tool-call ids, and tool names remain available because their size is constant.
 */
export function toJsonEvent(event: MessageUpdateEvent, options?: ToJsonEventOptions): JsonMessageUpdateEvent;
export function toJsonEvent(event: AgentSessionEvent, options?: ToJsonEventOptions): JsonAgentSessionEvent;
export function toJsonEvent(event: AgentSessionEvent, options?: ToJsonEventOptions): JsonAgentSessionEvent {
	if (event.type === "agent_settled") {
		return options?.run ? { ...event, run: options.run } : event;
	}
	if (event.type !== "message_update") {
		return event;
	}
	if (event.message.role !== "assistant") {
		throw new Error("message_update message is not an assistant message");
	}

	return {
		type: "message_update",
		usage: event.message.usage,
		assistantMessageEvent: toJsonAssistantMessageEvent(event.assistantMessageEvent),
	};
}
