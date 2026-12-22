/**
 * Portable per-run admission and accounting. No Node imports: the coding
 * session, a direct Agent, and tests share this controller.
 */

export interface RunLimits {
	maxModelRequests?: number;
	maxToolCalls?: number;
	maxParallelTools?: number;
	maxNestedDepth?: number;
	maxDurationMs?: number;
}

export type RunStop = "completed" | "cancelled" | "failed" | "model_limit" | "tool_limit" | "depth_limit" | "deadline";

export interface RunSnapshot {
	runId: string;
	state: "running" | "draining" | "settled";
	stop?: RunStop;
	modelRequests: number;
	toolCalls: number;
	nestedCalls: number;
	deniedCalls: number;
	activeTopLevel: number;
	peakTopLevel: number;
	elapsedMs: number;
}

export type RunAdmission =
	| { ok: true }
	| {
			ok: false;
			stop: Extract<RunStop, "tool_limit" | "depth_limit" | "deadline" | "cancelled" | "model_limit">;
			message: string;
	  };

export interface RunClock {
	now(): number;
	schedule(callback: () => void, delayMs: number): () => void;
}

export interface CreateRunControlOptions {
	runId?: string;
	limits?: RunLimits;
	clock?: RunClock;
}

export interface RunControl {
	readonly runId: string;
	readonly limits: Readonly<RunLimits>;
	readonly signal: AbortSignal;
	snapshot(): RunSnapshot;
	canReserveModelRequest(): boolean;
	reserveModelRequest(): boolean;
	noteNeededModelRequest(): void;
	reserveTopLevelBatch(count: number): RunAdmission;
	admitNestedCall(depth: number): RunAdmission;
	beginTopLevel(): void;
	endTopLevel(): void;
	requestStop(reason: RunStop): void;
	markDraining(): void;
	settle(reason?: RunStop): RunSnapshot;
	dispose(): void;
}

const MAX_TIMER_MS = 2_147_483_647;

const defaultClock: RunClock = {
	now: () => performance.now(),
	schedule(callback, delayMs) {
		const timer = setTimeout(callback, delayMs);
		return () => clearTimeout(timer);
	},
};

function requirePositiveSafeInteger(name: string, value: number): void {
	if (!Number.isSafeInteger(value) || value < 1) {
		throw new Error(`${name} must be a positive safe integer`);
	}
}

function requireNonNegativeSafeInteger(name: string, value: number): void {
	if (!Number.isSafeInteger(value) || value < 0) {
		throw new Error(`${name} must be a non-negative safe integer`);
	}
}

/** Validate limits once and freeze a copy for the run. Missing fields stay unrestricted. */
export function normalizeRunLimits(limits: RunLimits | undefined): Readonly<RunLimits> {
	if (!limits) return Object.freeze({});
	const normalized: RunLimits = {};
	if (limits.maxModelRequests !== undefined) {
		requirePositiveSafeInteger("maxModelRequests", limits.maxModelRequests);
		normalized.maxModelRequests = limits.maxModelRequests;
	}
	if (limits.maxToolCalls !== undefined) {
		requireNonNegativeSafeInteger("maxToolCalls", limits.maxToolCalls);
		normalized.maxToolCalls = limits.maxToolCalls;
	}
	if (limits.maxParallelTools !== undefined) {
		requirePositiveSafeInteger("maxParallelTools", limits.maxParallelTools);
		normalized.maxParallelTools = limits.maxParallelTools;
	}
	if (limits.maxNestedDepth !== undefined) {
		requireNonNegativeSafeInteger("maxNestedDepth", limits.maxNestedDepth);
		normalized.maxNestedDepth = limits.maxNestedDepth;
	}
	if (limits.maxDurationMs !== undefined) {
		requirePositiveSafeInteger("maxDurationMs", limits.maxDurationMs);
		normalized.maxDurationMs = limits.maxDurationMs;
	}
	return Object.freeze(normalized);
}

/** Combine an explicit loop cap with a run cap. The stricter supplied value wins. */
export function combineMaxParallelTools(loopCap: number | undefined, runCap: number | undefined): number | undefined {
	if (loopCap === undefined) return runCap;
	if (runCap === undefined) return loopCap;
	return Math.min(loopCap, runCap);
}

/** Combine caller and run abort signals. A custom child signal cannot bypass parent cancellation. */
export function combineAbortSignals(...signals: Array<AbortSignal | undefined>): AbortSignal | undefined {
	const present = signals.filter((signal): signal is AbortSignal => signal !== undefined);
	if (present.length === 0) return undefined;
	if (present.length === 1) return present[0];
	return AbortSignal.any(present);
}

function denialMessage(stop: "tool_limit" | "depth_limit" | "deadline" | "cancelled" | "model_limit"): string {
	switch (stop) {
		case "tool_limit":
			return "Run tool-call limit reached";
		case "depth_limit":
			return "Run nested-depth limit reached";
		case "deadline":
			return "Run deadline exceeded";
		case "cancelled":
			return "Operation aborted";
		case "model_limit":
			return "Run model-request limit reached";
	}
}

class RunController implements RunControl {
	readonly runId: string;
	readonly limits: Readonly<RunLimits>;
	readonly signal: AbortSignal;

	private readonly clock: RunClock;
	private readonly abortController = new AbortController();
	private readonly startedAt: number;
	private cancelTimer: (() => void) | undefined;
	private state: RunSnapshot["state"] = "running";
	private stop: RunStop | undefined;
	private modelRequests = 0;
	private toolCalls = 0;
	private nestedCalls = 0;
	private deniedCalls = 0;
	private activeTopLevel = 0;
	private peakTopLevel = 0;
	private admissionsClosed = false;

	constructor(options: CreateRunControlOptions = {}) {
		this.runId = options.runId ?? `run-${Math.random().toString(36).slice(2, 10)}`;
		this.limits = normalizeRunLimits(options.limits);
		this.clock = options.clock ?? defaultClock;
		this.startedAt = this.clock.now();
		this.signal = this.abortController.signal;
		this.armDeadline();
	}

	snapshot(): RunSnapshot {
		return {
			runId: this.runId,
			state: this.state,
			...(this.stop === undefined ? {} : { stop: this.stop }),
			modelRequests: this.modelRequests,
			toolCalls: this.toolCalls,
			nestedCalls: this.nestedCalls,
			deniedCalls: this.deniedCalls,
			activeTopLevel: this.activeTopLevel,
			peakTopLevel: this.peakTopLevel,
			elapsedMs: Math.max(0, Math.round(this.clock.now() - this.startedAt)),
		};
	}

	canReserveModelRequest(): boolean {
		this.checkDeadline();
		if (this.state === "settled") return false;
		// Cancellation aborts in-flight work, but the loop still needs the
		// abort-settling model turn that existing sessions persist.
		if (this.admissionsClosed && this.stop !== "cancelled") return false;
		const max = this.limits.maxModelRequests;
		return max === undefined || this.modelRequests < max;
	}

	reserveModelRequest(): boolean {
		if (!this.canReserveModelRequest()) {
			if (!this.admissionsClosed && this.limits.maxModelRequests !== undefined) {
				this.requestStop("model_limit");
			}
			return false;
		}
		this.modelRequests += 1;
		return true;
	}

	noteNeededModelRequest(): void {
		if (!this.canReserveModelRequest() && !this.admissionsClosed && this.limits.maxModelRequests !== undefined) {
			this.requestStop("model_limit");
		}
	}

	reserveTopLevelBatch(count: number): RunAdmission {
		this.checkDeadline();
		if (count <= 0) return { ok: true };
		const blocked = this.blockedAdmission();
		if (blocked) {
			this.deniedCalls += count;
			return blocked;
		}
		const max = this.limits.maxToolCalls;
		if (max !== undefined && this.toolCalls + count > max) {
			this.deniedCalls += count;
			this.requestStop("tool_limit");
			return { ok: false, stop: "tool_limit", message: denialMessage("tool_limit") };
		}
		this.toolCalls += count;
		return { ok: true };
	}

	admitNestedCall(depth: number): RunAdmission {
		this.checkDeadline();
		const blocked = this.blockedAdmission();
		if (blocked) {
			this.deniedCalls += 1;
			return blocked;
		}
		const maxDepth = this.limits.maxNestedDepth;
		if (maxDepth !== undefined && depth > maxDepth) {
			this.deniedCalls += 1;
			this.requestStop("depth_limit");
			return { ok: false, stop: "depth_limit", message: denialMessage("depth_limit") };
		}
		const maxCalls = this.limits.maxToolCalls;
		if (maxCalls !== undefined && this.toolCalls >= maxCalls) {
			this.deniedCalls += 1;
			this.requestStop("tool_limit");
			return { ok: false, stop: "tool_limit", message: denialMessage("tool_limit") };
		}
		this.toolCalls += 1;
		this.nestedCalls += 1;
		return { ok: true };
	}

	beginTopLevel(): void {
		this.activeTopLevel += 1;
		if (this.activeTopLevel > this.peakTopLevel) this.peakTopLevel = this.activeTopLevel;
	}

	endTopLevel(): void {
		if (this.activeTopLevel > 0) this.activeTopLevel -= 1;
	}

	requestStop(reason: RunStop): void {
		if (this.stop === undefined) this.stop = reason;
		this.admissionsClosed = true;
		if (reason === "deadline" || reason === "cancelled" || reason === "failed") {
			if (!this.abortController.signal.aborted) this.abortController.abort(reason);
		}
		if (this.state === "running" && (reason === "deadline" || reason === "cancelled")) {
			this.state = "draining";
		}
	}

	markDraining(): void {
		if (this.state === "running") this.state = "draining";
	}

	settle(reason?: RunStop): RunSnapshot {
		this.dispose();
		if (this.stop === undefined) this.stop = reason ?? "completed";
		this.state = "settled";
		this.admissionsClosed = true;
		return this.snapshot();
	}

	dispose(): void {
		this.cancelTimer?.();
		this.cancelTimer = undefined;
	}

	private blockedAdmission(): Extract<RunAdmission, { ok: false }> | undefined {
		if (!this.admissionsClosed && this.state !== "settled") return undefined;
		const stop = this.stop;
		if (
			stop === "deadline" ||
			stop === "cancelled" ||
			stop === "tool_limit" ||
			stop === "depth_limit" ||
			stop === "model_limit"
		) {
			return { ok: false, stop, message: denialMessage(stop) };
		}
		return { ok: false, stop: "cancelled", message: denialMessage("cancelled") };
	}

	private checkDeadline(): void {
		const max = this.limits.maxDurationMs;
		if (max === undefined || this.admissionsClosed) return;
		if (this.clock.now() - this.startedAt >= max) this.expire();
	}

	private expire(): void {
		this.requestStop("deadline");
	}

	private armDeadline(): void {
		const max = this.limits.maxDurationMs;
		if (max === undefined) return;
		const scheduleChunk = (remaining: number) => {
			const delay = Math.min(remaining, MAX_TIMER_MS);
			this.cancelTimer = this.clock.schedule(() => {
				const elapsed = this.clock.now() - this.startedAt;
				if (elapsed >= max) {
					this.expire();
					return;
				}
				scheduleChunk(Math.max(1, Math.round(max - elapsed)));
			}, delay);
		};
		scheduleChunk(max);
	}
}

export function createRunControl(options: CreateRunControlOptions = {}): RunControl {
	return new RunController(options);
}
