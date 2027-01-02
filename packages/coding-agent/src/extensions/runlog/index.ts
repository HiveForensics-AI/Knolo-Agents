import { VERSION } from "../../config.ts";
import type { ExtensionAPI, ExtensionContext, ExtensionFactory } from "../../core/extensions/types.ts";
import type { SessionManager } from "../../core/session-manager.ts";
import { lastSessionRunLogRunId } from "../../core/session-runlog.ts";
import { bindSessionRunLogRecorder } from "./active.ts";
import { RunLogRecorder } from "./recorder.ts";
import { readRunLogSettings } from "./settings.ts";

export { bindSessionRunLogRecorder, getActiveRunLogRecorder, setActiveRunLogRecorder } from "./active.ts";
export { RunLogRecorder } from "./recorder.ts";
export { type RunLogSettings, readRunLogSettings } from "./settings.ts";
export { verifyRecordedRunLog } from "./verify.ts";

export function createRunLogRecorder(): ExtensionFactory {
	return (knolo: ExtensionAPI) => {
		let recorder: RunLogRecorder | undefined;
		let boundSessionId: string | undefined;
		let pendingBlock: { callId: string; reason?: string } | undefined;
		let lastAnswer = "";
		let lastFailed = false;

		const settingsOf = () => readRunLogSettings(knolo.getSettings());
		const bind = (sessionId: string, next: RunLogRecorder | undefined) => {
			if (boundSessionId && boundSessionId !== sessionId) {
				bindSessionRunLogRecorder(boundSessionId, undefined);
			}
			boundSessionId = sessionId;
			bindSessionRunLogRecorder(sessionId, next);
		};
		const unbind = () => {
			if (boundSessionId) bindSessionRunLogRecorder(boundSessionId, undefined);
			boundSessionId = undefined;
			recorder = undefined;
		};
		const sessionOf = (ctx: ExtensionContext): SessionManager | undefined => {
			const manager = ctx.sessionManager as SessionManager;
			return typeof manager.enableSessionRunLog === "function" ? manager : undefined;
		};

		knolo.on("session_start", async (_event, ctx) => {
			const settings = settingsOf();
			const session = sessionOf(ctx);
			if (!session) return;
			if (!settings.enabled) {
				session.disableSessionRunLog();
				return;
			}
			const runId = lastSessionRunLogRunId(session.getEntries());
			if (runId) session.enableSessionRunLog(runId);
		});

		knolo.on("agent_start", async (_event, ctx) => {
			const sessionId = ctx.sessionManager.getSessionId();
			const settings = settingsOf();
			if (!settings.enabled) {
				sessionOf(ctx)?.disableSessionRunLog();
				unbind();
				return;
			}
			if (recorder?.runId && !recorder.seal) {
				bind(sessionId, recorder);
				return;
			}
			lastAnswer = "";
			lastFailed = false;
			recorder = new RunLogRecorder({
				settings,
				agentId: "knolo-agent",
				agentVersion: VERSION,
				cwd: ctx.cwd,
				input: { cwd: ctx.cwd, model: ctx.model ? `${ctx.model.provider}/${ctx.model.id}` : null },
			});
			await recorder.start();
			if (recorder.runId) sessionOf(ctx)?.enableSessionRunLog(recorder.runId);
			bind(sessionId, recorder);
		});

		knolo.on("before_provider_request", async (event, ctx) => {
			if (!recorder || event.cacheWarming) return undefined;
			const requestModel = event.model ?? ctx.model;
			recorder.holdProviderRequest({
				provider: requestModel?.provider ?? "unknown",
				modelId: requestModel?.id ?? "unknown",
				payload: event.payload,
			});
			return undefined;
		});

		knolo.on("message_end", async (event) => {
			if (!recorder) return;
			if (event.message.role !== "assistant") return;
			await recorder.recordFinishedResponse(event.message);
		});

		knolo.on("tool_call", async (event) => {
			if (!recorder) return undefined;
			const blocked = event.approvalDecision === "deny";
			pendingBlock = blocked ? { callId: event.toolCallId, reason: event.approvalReason } : undefined;
			await recorder.recordToolCall({
				callId: event.toolCallId,
				tool: event.toolName,
				args: event.input,
				parentCallId: event.parentToolCallId,
				decision: blocked ? "deny" : "allow",
				reason: event.approvalReason,
			});
			if (recorder.failed) {
				throw recorder.failed;
			}
			return undefined;
		});

		knolo.on("tool_result", async (event) => {
			if (!recorder) return undefined;
			if (pendingBlock?.callId === event.toolCallId) {
				pendingBlock = undefined;
				return undefined;
			}
			await recorder.recordToolResult({
				callId: event.toolCallId,
				tool: event.toolName,
				output: event.content,
				isError: event.isError,
				details: event.details,
				structuredContent: event.structuredContent,
			});
			return undefined;
		});

		knolo.on("agent_end", async (event) => {
			if (!recorder) return;
			const lastAssistant = [...event.messages].reverse().find((message) => message.role === "assistant");
			lastFailed =
				lastAssistant?.role === "assistant" &&
				(lastAssistant.stopReason === "aborted" || lastAssistant.stopReason === "error");
			lastAnswer = lastAssistant && lastAssistant.role === "assistant" ? textOf(lastAssistant.content) : lastAnswer;
		});

		knolo.on("agent_settled", async (event, ctx) => {
			if (!recorder) return;
			try {
				const seal = await recorder.complete({
					answer: lastAnswer,
					status: event.aborted || lastFailed ? "error" : "ok",
				});
				if (seal?.runRoot) sessionOf(ctx)?.sealSessionRunLog(seal.runRoot);
			} finally {
				unbind();
			}
		});

		knolo.on("session_shutdown", async (_event, ctx) => {
			sessionOf(ctx)?.disableSessionRunLog();
			unbind();
		});
	};
}

function textOf(content: unknown): string {
	if (typeof content === "string") return content;
	if (!Array.isArray(content)) return "";
	return content
		.filter((part): part is { type: string; text?: string } => !!part && typeof part === "object" && "type" in part)
		.filter((part) => part.type === "text")
		.map((part) => part.text ?? "")
		.join("\n");
}

export default createRunLogRecorder();
