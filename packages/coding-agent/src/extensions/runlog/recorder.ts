import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { canonicalCbor, digestDomain } from "@knolo/core";
import type { RunLogWriterV1, RunSealV1 } from "@knolo/runlog";
import { canonicalizeRunLogValue, modelParamsFromPayload, utf8Bytes } from "./canonical.ts";
import { loadRunLog } from "./load.ts";
import { extractRetrievalLink, isKnoloRetrievalTool } from "./retrieval.ts";
import type { RunLogSettings } from "./settings.ts";

const POLICY_DOMAIN = "knolo-agent-runlog-policy";

export interface HeldProviderRequest {
	provider: string;
	modelId: string;
	payload: unknown;
	attempt: number;
}

export interface RunLogRecorderOptions {
	settings: RunLogSettings;
	agentId: string;
	agentVersion: string;
	cwd: string;
	input: unknown;
	parentRun?: { runId: string; root?: string };
}

export class RunLogRecorder {
	readonly settings: RunLogSettings;
	readonly missingRetrievals: string[] = [];
	#options: RunLogRecorderOptions;
	#writer: RunLogWriterV1 | undefined;
	#stepId: string | undefined;
	#held: HeldProviderRequest | undefined;
	#attempt = 0;
	#openCalls = new Set<string>();
	#deniedCalls = new Set<string>();
	#seal: RunSealV1 | undefined;
	#failed: Error | undefined;
	#redactKeys: Set<string>;

	constructor(options: RunLogRecorderOptions) {
		this.settings = options.settings;
		this.#options = options;
		this.#redactKeys = new Set(options.settings.redactFields ?? []);
	}

	get runId(): string | undefined {
		return this.#writer?.runId;
	}

	get dir(): string | undefined {
		return this.#writer?.dir;
	}

	get cwd(): string {
		return this.#options.cwd;
	}

	get logRoot(): string {
		return this.settings.dir ?? join(this.#options.cwd, ".knolo-agent", "runlogs");
	}

	get seal(): RunSealV1 | undefined {
		return this.#seal;
	}

	get failed(): Error | undefined {
		return this.#failed;
	}

	async start(): Promise<void> {
		if (!this.settings.enabled) return;
		const dirRoot = this.logRoot;
		mkdirSync(dirRoot, { recursive: true, mode: 0o700 });
		const dir = join(dirRoot, `pending-${Date.now()}-${Math.random().toString(16).slice(2)}`);
		const policyDigest = digestDomain(
			POLICY_DOMAIN,
			canonicalCbor({
				enabled: true,
				dir: this.settings.dir ?? null,
				redactFields: [...(this.settings.redactFields ?? [])].sort(),
				strictRetrieval: this.settings.strictRetrieval !== false,
			}),
		);
		try {
			const { startRunLog } = await loadRunLog();
			this.#writer = await startRunLog({
				dir,
				agentId: this.#options.agentId,
				agentVersion: this.#options.agentVersion,
				input: canonicalizeRunLogValue(this.#options.input, this.#redactKeys),
				policyDigest,
				parentRun: this.#options.parentRun,
				redactFromStart: [
					"authorization",
					"apiKey",
					"api_key",
					"password",
					"secret",
					...(this.settings.redactFields ?? []),
				],
			});
			this.#stepId = await this.#writer.step();
		} catch (error) {
			this.#latch(error);
			throw error;
		}
	}

	holdProviderRequest(input: { provider: string; modelId: string; payload: unknown }): unknown {
		if (!this.#writer) return input.payload;
		this.#attempt += 1;
		this.#held = {
			provider: input.provider,
			modelId: input.modelId,
			payload: canonicalizeRunLogValue(input.payload, this.#redactKeys),
			attempt: this.#attempt,
		};
		return input.payload;
	}

	async recordFinishedResponse(message: unknown): Promise<void> {
		if (!this.#writer || !this.#stepId) return;
		if (!this.#held) {
			if (isPrePayloadFailure(message)) {
				await this.#recordPrePayloadFailure(message);
				return;
			}
			const error = new Error("Run log model response arrived without a held provider request.");
			this.#latch(error);
			throw error;
		}
		const held = this.#held;
		this.#held = undefined;
		const response = canonicalizeRunLogValue(message, this.#redactKeys);
		const finishReason =
			message && typeof message === "object" && "stopReason" in message && typeof message.stopReason === "string"
				? message.stopReason
				: undefined;
		const usage = readUsage(message);
		const identity = requestIdentityFromMessage(message) ?? { provider: held.provider, modelId: held.modelId };
		await this.#write(() =>
			this.#writer!.modelCall({
				stepId: this.#stepId!,
				provider: identity.provider,
				modelId: identity.modelId,
				params: modelParamsFromPayload(held.payload, this.#redactKeys),
				prompt: utf8Bytes(held.payload),
				response: utf8Bytes(response),
				attempt: held.attempt,
				...(usage ? { usage } : {}),
				...(finishReason ? { finishReason } : {}),
			}),
		);
	}

	async recordProviderError(error: unknown): Promise<void> {
		if (!this.#held) return;
		await this.recordFinishedResponse({
			role: "assistant",
			stopReason: "error",
			error: canonicalizeRunLogValue(error, this.#redactKeys),
		});
	}

	async recordToolCall(input: {
		callId: string;
		tool: string;
		args: unknown;
		parentCallId?: string;
		decision: "allow" | "deny";
		reason?: string;
		approver?: string;
	}): Promise<void> {
		if (!this.#writer || !this.#stepId) return;
		await this.#write(() =>
			this.#writer!.toolCall({
				stepId: this.#stepId!,
				callId: input.callId,
				tool: input.tool,
				input: canonicalizeRunLogValue(input.args, this.#redactKeys),
				...(input.parentCallId ? { parentCallId: input.parentCallId } : {}),
			}),
		);
		this.#openCalls.add(input.callId);
		await this.#write(() =>
			this.#writer!.approval({
				callId: input.callId,
				decision: input.decision,
				approver: input.approver ?? "knolo-agent",
				...(input.reason ? { reason: input.reason } : {}),
			}),
		);
		if (input.decision === "deny") {
			this.#deniedCalls.add(input.callId);
			await this.recordToolResult({
				callId: input.callId,
				tool: input.tool,
				output: { blocked: true, reason: input.reason ?? "denied" },
				isError: true,
			});
		}
	}

	async recordToolResult(input: {
		callId: string;
		tool: string;
		output: unknown;
		isError: boolean;
		details?: unknown;
		structuredContent?: unknown;
	}): Promise<void> {
		if (!this.#writer || !this.#stepId) return;
		if (!this.#openCalls.has(input.callId)) return;
		const output = canonicalizeRunLogValue(
			{
				content: input.output,
				details: input.details,
				structuredContent: input.structuredContent,
			},
			this.#redactKeys,
		);
		await this.#write(() =>
			this.#writer!.toolResult({
				callId: input.callId,
				output,
				status: input.isError ? "error" : "ok",
			}),
		);
		this.#openCalls.delete(input.callId);
		if (!isKnoloRetrievalTool(input.tool) || this.#deniedCalls.has(input.callId)) return;
		const link = extractRetrievalLink({
			details: input.details,
			structuredContent: input.structuredContent,
			content: input.output,
		});
		if (!link) {
			this.missingRetrievals.push(input.callId);
			return;
		}
		await this.#write(() =>
			this.#writer!.retrieval({
				stepId: this.#stepId!,
				receiptId: link.receiptId,
				receiptDigest: link.receiptDigest,
				packDigest: link.packDigest,
				packDigestType: link.packDigestType,
				...(link.stateRoot ? { stateRoot: link.stateRoot } : {}),
				...(link.journalSeq !== undefined ? { journalSeq: link.journalSeq } : {}),
			}),
		);
	}

	async recordChildRun(childRunId: string, agentId: string): Promise<void> {
		if (!this.#writer || !this.#stepId) return;
		await this.#write(() => this.#writer!.recordChildRun({ stepId: this.#stepId!, childRunId, agentId }));
	}

	async recordChildResult(childRunId: string, childRunRoot: string): Promise<void> {
		if (!this.#writer) return;
		await this.#write(() => this.#writer!.recordChildResult({ childRunId, childRunRoot }));
	}

	async complete(input: { answer: string; status: "ok" | "error" }): Promise<RunSealV1 | undefined> {
		if (!this.#writer) return undefined;
		if (this.#held) {
			await this.recordFinishedResponse({
				role: "assistant",
				stopReason: input.status === "ok" ? "stop" : "error",
				content: input.answer,
			});
		}
		for (const callId of [...this.#openCalls]) {
			await this.recordToolResult({
				callId,
				tool: "unknown",
				output: { incomplete: true },
				isError: true,
			});
		}
		if (this.#stepId) {
			const stepId = this.#stepId;
			this.#stepId = undefined;
			await this.#write(() => this.#writer!.completeStep(stepId));
		}
		const retrievalSeqs = await this.#knownRetrievalSeqs();
		const seal = await this.#write(() =>
			this.#writer!.complete({
				answer: input.answer,
				status: input.status,
				retrievalSeqs,
			}),
		);
		this.#seal = seal;
		return seal;
	}

	async verify(options: { receipts?: string; packs?: string; answer?: string } = {}) {
		if (!this.#writer) {
			return { ok: false as const, seq: null, code: "DISABLED", message: "Run log recording is disabled." };
		}
		const { verifyRunLog } = await loadRunLog();
		const report = await verifyRunLog(this.#writer.dir, {
			requireLinkedEvidence: false,
			skipCheckpoints: true,
			...options,
		});
		if (report.ok && this.settings.strictRetrieval !== false && this.missingRetrievals.length > 0) {
			return {
				ok: false as const,
				seq: null,
				code: "RETRIEVAL_RECEIPT_MISSING",
				message: `Knolo retrieval results lacked receipts: ${this.missingRetrievals.join(", ")}`,
			};
		}
		return report;
	}

	async #knownRetrievalSeqs(): Promise<number[]> {
		if (!this.#writer) return [];
		const { readRunLog } = await loadRunLog();
		const entries = await readRunLog(this.#writer.dir);
		return entries.filter((entry) => entry.kind === "retrieval").map((entry) => entry.seq);
	}

	async #write<T>(work: () => Promise<T>): Promise<T> {
		if (this.#failed) throw this.#failed;
		try {
			return await work();
		} catch (error) {
			this.#latch(error);
			throw error;
		}
	}

	#latch(error: unknown): void {
		this.#failed = error instanceof Error ? error : new Error(String(error));
	}

	async #recordPrePayloadFailure(message: unknown): Promise<void> {
		this.#attempt += 1;
		const provider = readStringField(message, "provider") ?? "unknown";
		const modelId = readStringField(message, "model") ?? "unknown";
		const finishReason = readStringField(message, "stopReason") ?? "error";
		const response = canonicalizeRunLogValue(message, this.#redactKeys);
		const usage = readUsage(message);
		await this.#write(() =>
			this.#writer!.modelCall({
				stepId: this.#stepId!,
				provider,
				modelId,
				params: {},
				prompt: utf8Bytes({ setupError: true, provider, modelId }),
				response: utf8Bytes(response),
				attempt: this.#attempt,
				...(usage ? { usage } : {}),
				finishReason,
			}),
		);
	}
}

function requestIdentityFromMessage(message: unknown): { provider: string; modelId: string } | undefined {
	const provider = readStringField(message, "provider");
	const modelId = readStringField(message, "model");
	if (!provider || !modelId) return undefined;
	return { provider, modelId };
}

function isPrePayloadFailure(message: unknown): boolean {
	const stopReason = readStringField(message, "stopReason");
	return stopReason === "error" || stopReason === "aborted";
}

function readStringField(message: unknown, field: string): string | undefined {
	if (!message || typeof message !== "object" || !(field in message)) return undefined;
	const value = (message as Record<string, unknown>)[field];
	return typeof value === "string" ? value : undefined;
}

function readUsage(message: unknown): { input: number; output: number } | undefined {
	if (!message || typeof message !== "object" || !("usage" in message)) return undefined;
	const usage = (message as { usage?: { input?: unknown; output?: unknown } }).usage;
	if (!usage) return undefined;
	const input = typeof usage.input === "number" && Number.isSafeInteger(usage.input) ? usage.input : 0;
	const output = typeof usage.output === "number" && Number.isSafeInteger(usage.output) ? usage.output : 0;
	return { input, output };
}
