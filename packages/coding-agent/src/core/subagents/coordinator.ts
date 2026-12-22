import { randomUUID } from "node:crypto";
import type { StreamFn } from "@knolo/agent-core";
import type { Model } from "@knolo/ai";
import { type ChildClock, type ChildRunner, type ChildUsage, runManagedChild } from "./child.ts";
import type { Assignment, AttemptOutcome, Criterion, Role } from "./contracts.ts";
import { captureSnapshot, type Snapshot } from "./snapshot.ts";

export type SubagentOptions = {
	enabled: boolean;
	maxActive?: number;
	maxQueued?: number;
	maxAttempts?: number;
	maxChildTurns?: number;
	childTimeoutMs?: number;
	review?: "off" | "on-risk" | "required";
};

export type SubagentStatus = {
	taskId: string;
	attempt: number;
	role: Role;
	state: "queued" | "running" | "checking" | "ready" | "delivered" | "cancelled" | "failed" | "superseded";
	elapsedMs: number;
	reason?: string;
};

export type DelegateRequest = {
	callId: string;
	role: Role;
	question: string;
	criteria: Criterion[];
	scope: string[];
	goalRevision?: number;
	anchorEntryId?: string;
};

export type AttemptRecord = {
	assignment: Assignment;
	callId: string;
	inputKey: string;
	state: SubagentStatus["state"];
	outcome?: AttemptOutcome;
	startedAt: number;
	controller: AbortController;
	reason?: string;
	snapshot?: Snapshot;
	usage?: ChildUsage;
	deliveryId?: string;
};

export type CoordinatorDeps = {
	cwd: string;
	parentSessionId: string;
	clock?: ChildClock;
	runner?: ChildRunner;
	model?: Model<any>;
	streamFn?: StreamFn;
	remainingModelRequests?: () => number | undefined;
	reserveModelRequest?: () => boolean;
	persistAcceptance?: (assignment: Assignment, callId: string) => void;
	persistOutcome?: (record: AttemptRecord) => void;
};

const DEFAULTS = {
	maxActive: 2,
	maxQueued: 8,
	maxAttempts: 8,
	maxChildTurns: 6,
	childTimeoutMs: 120_000,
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

export function normalizeSubagentOptions(options: SubagentOptions, host?: SubagentOptions): Required<SubagentOptions> {
	if (options.maxActive !== undefined) requirePositiveSafeInteger("maxActive", options.maxActive);
	if (options.maxQueued !== undefined) requireNonNegativeSafeInteger("maxQueued", options.maxQueued);
	if (options.maxAttempts !== undefined) requirePositiveSafeInteger("maxAttempts", options.maxAttempts);
	if (options.maxChildTurns !== undefined) requirePositiveSafeInteger("maxChildTurns", options.maxChildTurns);
	if (options.childTimeoutMs !== undefined) requirePositiveSafeInteger("childTimeoutMs", options.childTimeoutMs);
	const enabled = host?.enabled === false ? false : options.enabled;
	const clamp = (value: number | undefined, fallback: number, hostValue: number | undefined) => {
		const chosen = value ?? fallback;
		return hostValue === undefined ? chosen : Math.min(chosen, hostValue);
	};
	return {
		enabled,
		maxActive: clamp(options.maxActive, DEFAULTS.maxActive, host?.maxActive),
		maxQueued: clamp(options.maxQueued, DEFAULTS.maxQueued, host?.maxQueued),
		maxAttempts: clamp(options.maxAttempts, DEFAULTS.maxAttempts, host?.maxAttempts),
		maxChildTurns: clamp(options.maxChildTurns, DEFAULTS.maxChildTurns, host?.maxChildTurns),
		childTimeoutMs: clamp(options.childTimeoutMs, DEFAULTS.childTimeoutMs, host?.childTimeoutMs),
		review: options.review ?? host?.review ?? "on-risk",
	};
}

export class SubagentCoordinator {
	private readonly options: Required<SubagentOptions>;
	private readonly deps: CoordinatorDeps;
	private readonly attempts = new Map<string, AttemptRecord>();
	private readonly queue: string[] = [];
	private running = 0;
	private admitting = 0;
	private attemptsThisRun = 0;
	private reservedParent = false;
	private parentReserve = 0;
	private admissionOpen = true;
	private listeners = 0;
	private waiters: Array<() => void> = [];

	constructor(options: SubagentOptions, deps: CoordinatorDeps, host?: SubagentOptions) {
		this.options = normalizeSubagentOptions(options, host);
		this.deps = deps;
	}

	get enabled(): boolean {
		return this.options.enabled;
	}

	get reviewPolicy(): Required<SubagentOptions>["review"] {
		return this.options.review;
	}

	get childTimeoutMs(): number {
		return this.options.childTimeoutMs;
	}

	beginRun(): void {
		this.attemptsThisRun = 0;
		this.reservedParent = false;
		this.parentReserve = 0;
		this.admissionOpen = this.options.enabled;
	}

	restore(records: AttemptRecord[]): void {
		for (const record of records) {
			this.attempts.set(record.assignment.taskId, record);
		}
	}

	status(): SubagentStatus[] {
		const now = this.now();
		return [...this.attempts.values()].map((attempt) => ({
			taskId: attempt.assignment.taskId,
			attempt: attempt.assignment.attempt,
			role: attempt.assignment.role,
			state: attempt.state,
			elapsedMs: Math.max(0, now - attempt.startedAt),
			reason: attempt.reason,
		}));
	}

	async delegate(request: DelegateRequest): Promise<SubagentStatus> {
		if (!this.options.enabled || !this.admissionOpen) {
			throw Object.assign(new Error("Managed subagents are disabled"), { code: "disabled" });
		}
		const inputKey = JSON.stringify({
			role: request.role,
			question: request.question,
			criteria: request.criteria,
			scope: request.scope,
		});
		const existing = [...this.attempts.values()].find((attempt) => attempt.callId === request.callId);
		if (existing) {
			if (existing.inputKey !== inputKey) {
				throw Object.assign(new Error("Duplicate call ID with different input"), { code: "conflict" });
			}
			return this.status().find((item) => item.taskId === existing.assignment.taskId)!;
		}
		if (this.attemptsThisRun >= this.options.maxAttempts) {
			throw Object.assign(new Error("Child attempt limit reached"), { code: "budget" });
		}
		if (this.running + this.queue.length + this.admitting >= this.options.maxActive + this.options.maxQueued) {
			throw Object.assign(new Error("Subagent queue is full"), { code: "capacity" });
		}

		this.reserveParentBudget();
		this.admitting += 1;
		try {
			const snapshot = await captureSnapshot(this.deps.cwd, request.scope);
			const assignment: Assignment = {
				taskId: randomUUID(),
				attempt: 1,
				parentSessionId: this.deps.parentSessionId,
				anchorEntryId: request.anchorEntryId ?? request.callId,
				goalRevision: request.goalRevision ?? 1,
				snapshotId: snapshot.id,
				role: request.role,
				question: request.question,
				criteria: request.criteria,
				scope: request.scope,
				deadlineMs: this.options.childTimeoutMs,
				maxTurns: this.options.maxChildTurns,
			};
			this.deps.persistAcceptance?.(assignment, request.callId);
			const record: AttemptRecord = {
				assignment,
				callId: request.callId,
				inputKey,
				state: "queued",
				startedAt: this.now(),
				controller: new AbortController(),
				snapshot,
			};
			this.attempts.set(assignment.taskId, record);
			this.attemptsThisRun += 1;
			this.queue.push(assignment.taskId);
			this.pump();
			this.notify();
			return this.status().find((item) => item.taskId === assignment.taskId)!;
		} finally {
			this.admitting -= 1;
		}
	}

	async retry(taskId: string, attempt: number): Promise<SubagentStatus> {
		const record = this.attempts.get(taskId);
		if (!record) throw Object.assign(new Error("Unknown subagent task"), { code: "unknown" });
		if (record.assignment.attempt !== attempt) {
			throw Object.assign(new Error("Stale subagent attempt"), { code: "stale" });
		}
		if (record.state !== "failed") {
			throw Object.assign(new Error("Only a failed attempt can be retried"), { code: "conflict" });
		}
		if (this.attemptsThisRun >= this.options.maxAttempts) {
			throw Object.assign(new Error("Child attempt limit reached"), { code: "budget" });
		}
		const snapshot = await captureSnapshot(this.deps.cwd, record.assignment.scope);
		record.assignment = {
			...record.assignment,
			attempt: record.assignment.attempt + 1,
			snapshotId: snapshot.id,
		};
		record.snapshot = snapshot;
		record.state = "queued";
		record.reason = undefined;
		record.outcome = undefined;
		record.usage = undefined;
		record.controller = new AbortController();
		record.startedAt = this.now();
		this.attemptsThisRun += 1;
		this.queue.push(taskId);
		this.pump();
		this.notify();
		return this.status().find((item) => item.taskId === taskId)!;
	}

	cancel(taskId: string, attempt: number): SubagentStatus {
		const record = this.attempts.get(taskId);
		if (!record) throw Object.assign(new Error("Unknown subagent task"), { code: "unknown" });
		if (record.assignment.attempt !== attempt) {
			throw Object.assign(new Error("Stale subagent attempt"), { code: "stale" });
		}
		if (record.state === "delivered") {
			return this.status().find((item) => item.taskId === taskId)!;
		}
		record.controller.abort();
		record.state = "cancelled";
		record.reason = "cancelled";
		const queuedAt = this.queue.indexOf(taskId);
		if (queuedAt >= 0) this.queue.splice(queuedAt, 1);
		this.notify();
		return this.status().find((item) => item.taskId === taskId)!;
	}

	collect(ids?: string[]): SubagentStatus[] {
		const all = this.status();
		return ids?.length ? all.filter((item) => ids.includes(item.taskId)) : all;
	}

	pending(): boolean {
		return [...this.attempts.values()].some(
			(attempt) => attempt.state === "queued" || attempt.state === "running" || attempt.state === "checking",
		);
	}

	ready(): AttemptRecord[] {
		return [...this.attempts.values()].filter((attempt) => attempt.state === "ready");
	}

	records(): AttemptRecord[] {
		return [...this.attempts.values()];
	}

	markDelivered(taskId: string, deliveryId: string): void {
		const record = this.attempts.get(taskId);
		if (record && record.state === "ready") {
			record.state = "delivered";
			record.deliveryId = deliveryId;
		}
	}

	supersedeStale(goalRevision: number): void {
		for (const record of this.attempts.values()) {
			if (record.assignment.goalRevision < goalRevision && (record.state === "ready" || record.state === "queued")) {
				record.state = "superseded";
				record.reason = "stale-goal";
				record.controller.abort();
			}
		}
	}

	closeAdmission(): void {
		this.admissionOpen = false;
	}

	openAdmission(): void {
		if (this.options.enabled) this.admissionOpen = true;
	}

	async waitForChange(timeoutMs = this.options.childTimeoutMs): Promise<void> {
		await new Promise<void>((resolve) => {
			if (!this.pending()) {
				resolve();
				return;
			}
			const timer = setTimeout(() => {
				this.waiters = this.waiters.filter((waiter) => waiter !== done);
				resolve();
			}, timeoutMs);
			const done = () => {
				clearTimeout(timer);
				resolve();
			};
			this.waiters.push(done);
			if (!this.pending()) done();
		});
	}

	async drain(): Promise<void> {
		this.closeAdmission();
		for (const record of this.attempts.values()) {
			if (record.state === "queued" || record.state === "running") {
				record.state = "cancelled";
				record.reason = "cancelled";
				record.controller.abort();
			}
		}
		this.notify();
		const started = Date.now();
		while (this.running > 0 && Date.now() - started < 2_000) {
			await new Promise((resolve) => setTimeout(resolve, 5));
		}
	}

	listenerCount(): number {
		return this.listeners;
	}

	private now(): number {
		return this.deps.clock?.now() ?? Date.now();
	}

	private reserveParentBudget(): void {
		if (this.reservedParent) return;
		this.reservedParent = true;
		const remaining = this.deps.remainingModelRequests?.();
		if (remaining === undefined) return;
		this.parentReserve = Math.max(1, Math.ceil(remaining * 0.25));
		if (remaining - this.parentReserve < 1) {
			throw Object.assign(new Error("Not enough remaining model budget to delegate"), { code: "budget" });
		}
	}

	private childMayReserve(): boolean {
		if (this.deps.reserveModelRequest && !this.deps.reserveModelRequest()) return false;
		const remaining = this.deps.remainingModelRequests?.();
		if (remaining === undefined) return true;
		return remaining > this.parentReserve;
	}

	private pump(): void {
		while (this.running < this.options.maxActive && this.queue.length > 0) {
			const taskId = this.queue.shift();
			if (!taskId) return;
			const record = this.attempts.get(taskId);
			if (!record || record.state !== "queued") continue;
			this.running += 1;
			record.state = "running";
			void this.runAttempt(record);
		}
	}

	private async runAttempt(record: AttemptRecord): Promise<void> {
		this.listeners += 1;
		const timeout = setTimeout(() => record.controller.abort(), record.assignment.deadlineMs);
		try {
			const snapshot = record.snapshot ?? (await captureSnapshot(this.deps.cwd, record.assignment.scope));
			record.snapshot = snapshot;
			const runner = this.deps.runner ?? runManagedChild;
			if (!this.deps.runner && (!this.deps.model || !this.deps.streamFn)) {
				record.state = "failed";
				record.reason = "provider";
				record.outcome = { kind: "failed", reason: "provider" };
				return;
			}
			const outcome = await runner({
				assignment: record.assignment,
				snapshot,
				model: this.deps.model!,
				streamFn: this.deps.streamFn!,
				signal: record.controller.signal,
				sessionId: `${record.assignment.parentSessionId}:${record.assignment.taskId}:${record.assignment.attempt}`,
				reserveModelRequest: () => this.childMayReserve(),
				onUsage: (usage) => {
					record.usage = usage;
				},
			});
			record.outcome = outcome;
			if (record.state === "cancelled") {
				record.reason = "cancelled";
			} else if (record.controller.signal.aborted) {
				record.state = "failed";
				record.reason = "deadline";
				record.outcome = { kind: "failed", reason: "deadline" };
			} else if (outcome.kind === "cancelled") {
				record.state = "cancelled";
				record.reason = "cancelled";
			} else if (outcome.kind === "reported") {
				record.state = "checking";
				record.state = "ready";
			} else {
				record.state = "failed";
				record.reason = outcome.kind === "failed" ? outcome.reason : outcome.kind;
			}
			this.deps.persistOutcome?.(record);
		} catch (error) {
			if (record.state === "cancelled") {
				record.reason = "cancelled";
			} else if (record.controller.signal.aborted) {
				record.state = "failed";
				record.reason = "deadline";
				record.outcome = { kind: "failed", reason: "deadline" };
			} else {
				record.state = "failed";
				record.reason = error instanceof Error ? error.message : "failed";
			}
			this.deps.persistOutcome?.(record);
		} finally {
			clearTimeout(timeout);
			this.listeners -= 1;
			this.running -= 1;
			this.pump();
			this.notify();
		}
	}

	private notify(): void {
		const waiters = this.waiters.splice(0);
		for (const waiter of waiters) waiter();
	}
}
