export type SubagentTelemetryEvent = {
	kind: "admit" | "complete" | "cancel" | "stale" | "usage";
	taskId: string;
	attempt: number;
	role: string;
	state: string;
	elapsedMs: number;
	reason?: string;
	inputTokens?: number;
	outputTokens?: number;
	model?: string;
};

const BLOCKED_KEYS = ["prompt", "source", "credential", "path", "report", "question", "summary", "observation"];

export function sanitizeSubagentTelemetry(
	event: SubagentTelemetryEvent & Record<string, unknown>,
): SubagentTelemetryEvent {
	const clean: SubagentTelemetryEvent = {
		kind: event.kind,
		taskId: event.taskId,
		attempt: event.attempt,
		role: event.role,
		state: event.state,
		elapsedMs: event.elapsedMs,
		reason: event.reason,
		inputTokens: event.inputTokens,
		outputTokens: event.outputTokens,
		model: event.model,
	};
	for (const key of Object.keys(event)) {
		if (BLOCKED_KEYS.some((blocked) => key.toLowerCase().includes(blocked))) {
		}
	}
	if (clean.reason && /[\\/]|prompt|report|secret|credential/i.test(clean.reason)) {
		clean.reason = "redacted";
	}
	return clean;
}
