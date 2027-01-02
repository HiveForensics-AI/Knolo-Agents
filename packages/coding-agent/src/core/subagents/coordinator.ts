import { randomUUID } from "node:crypto";
import type { StreamFn } from "@knolo/agent-core";
import type { Model } from "@knolo/ai";
import { type ReviewPolicy, stricterReviewPolicy } from "../verification/decision.ts";
import { type ChildClock, type ChildRunner, type ChildUsage, runManagedChild } from "./child.ts";
import {
	type Assignment,
	type AttemptOutcome,
	type Criterion,
	parseAssignment,
	type Role,
	subagentInputKey,
} from "./contracts.ts";
import { captureSnapshot, digestSnapshot, type Snapshot } from "./snapshot.ts";

async function hostGeneration(root: string): Promise<string> {
	const { indexWorkspace } = await import("../verification/workspace.ts");
	return (await indexWorkspace(root)).generation;
}

export type SnapshotCapture = (root: string, scope: readonly string[]) => Promise<Snapshot>;

export type VerificationMode = "whole-workspace" | "incremental";

export type SubagentOptions = {
	enabled: boolean;
	maxActive?: number;
	maxQueued?: number;
	maxAttempts?: number;
	maxChildTurns?: number;
	childTimeoutMs?: number;
	review?: ReviewPolicy;
	/** Incremental reuse stays off unless the host opts in. Default is conservative whole-workspace verification. */
	verification?: VerificationMode;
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
	reviewCoverage?: "declared" | "workspace" | "incomplete";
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
	snapshotDigest?: string;
	workspaceGeneration?: string;
	reviewInputDigest?: string;
	reviewCoverage?: "declared" | "workspace" | "incomplete";
	usage?: ChildUsage;
	deliveryId?: string;
	runLog?: { runId: string; runRoot?: string };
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
	persistAcceptance?: (
		assignment: Assignment,
		callId: string,
		inputKey: string,
		reviewCoverage?: AttemptRecord["reviewCoverage"],
	) => void;
	persistOutcome?: (record: AttemptRecord) => void;
	captureSnapshot?: SnapshotCapture;
	reviewInputDigest?: (assignment: Assignment) => Promise<string | undefined>;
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
		review: stricterReviewPolicy(options.review, host?.review),
		verification:
			options.verification === "incremental" && host?.verification !== "whole-workspace"
				? "incremental"
				: "whole-workspace",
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
	private drainWaiters: Array<() => void> = [];
	private readonly inflight = new Map<string, { inputKey: string; promise: Promise<SubagentStatus> }>();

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

	get verificationMode(): Required<SubagentOptions>["verification"] {
		return this.options.verification;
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
			const current = this.attempts.get(record.assignment.taskId);
			if (!current || record.assignment.attempt >= current.assignment.attempt) {
				this.attempts.set(record.assignment.taskId, record);
			}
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

	peekCall(callId: string, inputKey: string): SubagentStatus | Promise<SubagentStatus> | undefined {
		const existing = [...this.attempts.values()].find((attempt) => attempt.callId === callId);
		if (existing) {
			if (existing.inputKey !== inputKey) {
				throw Object.assign(new Error("Duplicate call ID with different input"), { code: "conflict" });
			}
			return this.status().find((item) => item.taskId === existing.assignment.taskId);
		}
		const inflight = this.inflight.get(callId);
		if (!inflight) return undefined;
		if (inflight.inputKey !== inputKey) {
			throw Object.assign(new Error("Duplicate call ID with different input"), { code: "conflict" });
		}
		return inflight.promise;
	}

	async delegate(request: DelegateRequest): Promise<SubagentStatus> {
		if (!this.options.enabled || !this.admissionOpen) {
			throw Object.assign(new Error("Managed subagents are disabled"), { code: "disabled" });
		}
		const inputKey = subagentInputKey(request);
		const admitted = this.peekCall(request.callId, inputKey);
		if (admitted) return admitted;
		this.assertCapacity();

		this.reserveParentBudget();
		this.attemptsThisRun += 1;
		this.admitting += 1;
		let resolve!: (value: SubagentStatus) => void;
		let reject!: (error: unknown) => void;
		const promise = new Promise<SubagentStatus>((res, rej) => {
			resolve = res;
			reject = rej;
		});
		this.inflight.set(request.callId, { inputKey, promise });
		void this.finishDelegate(request, inputKey).then(resolve, reject);
		try {
			return await promise;
		} finally {
			const current = this.inflight.get(request.callId);
			if (current?.promise === promise) this.inflight.delete(request.callId);
			this.admitting -= 1;
			this.notifyDrain();
		}
	}

	private async finishDelegate(request: DelegateRequest, inputKey: string): Promise<SubagentStatus> {
		try {
			const capture = this.deps.captureSnapshot ?? captureSnapshot;
			const snapshot = await capture(this.deps.cwd, request.scope);
			if (!this.admissionOpen) {
				throw Object.assign(new Error("Managed subagents are disabled"), { code: "disabled" });
			}
			const assignment = parseAssignment({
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
			});
			const workspaceGeneration = await hostGeneration(this.deps.cwd);
			const reviewInputDigest = await this.deps.reviewInputDigest?.(assignment);
			if (!this.admissionOpen) {
				throw Object.assign(new Error("Managed subagents are disabled"), { code: "disabled" });
			}
			this.deps.persistAcceptance?.(assignment, request.callId, inputKey, request.reviewCoverage);
			const record: AttemptRecord = {
				assignment,
				callId: request.callId,
				inputKey,
				state: "queued",
				startedAt: this.now(),
				controller: new AbortController(),
				snapshot,
				snapshotDigest: digestSnapshot(snapshot),
				workspaceGeneration,
				reviewInputDigest,
				reviewCoverage: request.reviewCoverage,
			};
			this.attempts.set(assignment.taskId, record);
			this.queue.push(assignment.taskId);
			this.pump();
			this.notify();
			return this.status().find((item) => item.taskId === assignment.taskId)!;
		} catch (error) {
			this.attemptsThisRun -= 1;
			throw error;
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
		this.assertCapacity();
		this.reserveParentBudget();
		this.attemptsThisRun += 1;
		this.admitting += 1;
		const previous = {
			assignment: record.assignment,
			snapshot: record.snapshot,
			snapshotDigest: record.snapshotDigest,
			reason: record.reason,
			outcome: record.outcome,
			usage: record.usage,
			controller: record.controller,
			startedAt: record.startedAt,
		};
		record.state = "queued";
		try {
			const capture = this.deps.captureSnapshot ?? captureSnapshot;
			const snapshot = await capture(this.deps.cwd, record.assignment.scope);
			if (!this.admissionOpen || this.attempts.get(taskId)?.state === "cancelled") {
				throw Object.assign(new Error("Managed subagents are disabled"), { code: "disabled" });
			}
			record.assignment = {
				...record.assignment,
				attempt: record.assignment.attempt + 1,
				snapshotId: snapshot.id,
			};
			record.snapshot = snapshot;
			record.snapshotDigest = digestSnapshot(snapshot);
			record.workspaceGeneration = await hostGeneration(this.deps.cwd);
			record.reviewInputDigest = await this.deps.reviewInputDigest?.(record.assignment);
			if (!this.admissionOpen || this.attempts.get(taskId)?.state === "cancelled") {
				throw Object.assign(new Error("Managed subagents are disabled"), { code: "disabled" });
			}
			record.reason = undefined;
			record.outcome = undefined;
			record.usage = undefined;
			record.controller = new AbortController();
			record.startedAt = this.now();
			this.deps.persistAcceptance?.(record.assignment, record.callId, record.inputKey, record.reviewCoverage);
			this.queue.push(taskId);
			this.pump();
			this.notify();
			return this.status().find((item) => item.taskId === taskId)!;
		} catch (error) {
			this.attemptsThisRun -= 1;
			record.assignment = previous.assignment;
			record.snapshot = previous.snapshot;
			record.snapshotDigest = previous.snapshotDigest;
			record.reason = previous.reason;
			record.outcome = previous.outcome;
			record.usage = previous.usage;
			record.controller = previous.controller;
			record.startedAt = previous.startedAt;
			if (!this.admissionOpen || this.attempts.get(taskId)?.state === "cancelled") {
				record.state = "cancelled";
				record.reason = "cancelled";
			} else {
				record.state = "failed";
			}
			throw error;
		} finally {
			this.admitting -= 1;
			this.notifyDrain();
		}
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
		const wasRunning = record.state === "running";
		record.controller.abort();
		record.state = "cancelled";
		record.reason = "cancelled";
		const queuedAt = this.queue.indexOf(taskId);
		if (queuedAt >= 0) this.queue.splice(queuedAt, 1);
		if (!wasRunning) this.deps.persistOutcome?.(record);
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

	undelivered(): AttemptRecord[] {
		return [...this.attempts.values()].filter(
			(attempt) =>
				attempt.state === "ready" ||
				attempt.state === "failed" ||
				attempt.state === "cancelled" ||
				attempt.state === "superseded",
		);
	}

	records(): AttemptRecord[] {
		return [...this.attempts.values()];
	}

	markDelivered(taskId: string, deliveryId: string): void {
		const record = this.attempts.get(taskId);
		if (
			record &&
			(record.state === "ready" ||
				record.state === "failed" ||
				record.state === "cancelled" ||
				record.state === "superseded")
		) {
			record.state = "delivered";
			record.deliveryId = deliveryId;
		}
	}

	supersedeStale(goalRevision: number, criteria?: readonly Criterion[]): void {
		for (const record of this.attempts.values()) {
			if (record.state !== "ready" && record.state !== "queued") continue;
			const staleCriteria = criteria
				? record.assignment.criteria.some((assigned) => {
						const current = criteria.find((criterion) => criterion.id === assigned.id);
						return (
							!current || current.requirement !== assigned.requirement || current.required !== assigned.required
						);
					})
				: record.assignment.goalRevision < goalRevision;
			if (!staleCriteria) continue;
			record.state = "superseded";
			record.reason = "stale-goal";
			record.controller.abort();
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
				const wasQueued = record.state === "queued";
				record.state = "cancelled";
				record.reason = "cancelled";
				record.controller.abort();
				if (wasQueued) this.deps.persistOutcome?.(record);
			}
		}
		this.notify();
		while (this.running > 0 || this.admitting > 0) {
			await new Promise<void>((resolve) => {
				if (this.running === 0 && this.admitting === 0) {
					resolve();
					return;
				}
				this.drainWaiters.push(resolve);
			});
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
		const remaining = this.deps.remainingModelRequests?.();
		if (remaining === undefined) {
			this.reservedParent = true;
			return;
		}
		const parentReserve = Math.max(1, Math.ceil(remaining * 0.25));
		if (remaining - parentReserve < 1) {
			throw Object.assign(new Error("Not enough remaining model budget to delegate"), { code: "budget" });
		}
		this.parentReserve = parentReserve;
		this.reservedParent = true;
	}

	private childMayReserve(): boolean {
		const remaining = this.deps.remainingModelRequests?.();
		if (remaining !== undefined && remaining <= this.parentReserve) return false;
		if (this.deps.reserveModelRequest && !this.deps.reserveModelRequest()) return false;
		return true;
	}

	private pump(): void {
		if (!this.admissionOpen) return;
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
			const capture = this.deps.captureSnapshot ?? captureSnapshot;
			const snapshot = record.snapshot ?? (await capture(this.deps.cwd, record.assignment.scope));
			record.snapshot = snapshot;
			record.snapshotDigest = digestSnapshot(snapshot);
			record.workspaceGeneration = record.workspaceGeneration ?? (await hostGeneration(this.deps.cwd));
			record.reviewInputDigest =
				record.reviewInputDigest ?? (await this.deps.reviewInputDigest?.(record.assignment));
			const runner = this.deps.runner ?? runManagedChild;
			if (!this.deps.runner && (!this.deps.model || !this.deps.streamFn)) {
				record.state = "failed";
				record.reason = "provider";
				record.outcome = { kind: "failed", reason: "provider" };
				this.deps.persistOutcome?.(record);
				return;
			}
			const outcome = await runner({
				assignment: record.assignment,
				snapshot,
				model: this.deps.model!,
				streamFn: this.deps.streamFn!,
				signal: record.controller.signal,
				sessionId: `${record.assignment.parentSessionId}:${record.assignment.taskId}:${record.assignment.attempt}`,
				cwd: this.deps.cwd,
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

	private assertCapacity(): void {
		if (this.attemptsThisRun >= this.options.maxAttempts) {
			throw Object.assign(new Error("Child attempt limit reached"), { code: "budget" });
		}
		if (this.running + this.queue.length + this.admitting >= this.options.maxActive + this.options.maxQueued) {
			throw Object.assign(new Error("Subagent queue is full"), { code: "capacity" });
		}
	}

	private notify(): void {
		const waiters = this.waiters.splice(0);
		for (const waiter of waiters) waiter();
		this.notifyDrain();
	}

	private notifyDrain(): void {
		if (this.running > 0 || this.admitting > 0) return;
		const waiters = this.drainWaiters.splice(0);
		for (const waiter of waiters) waiter();
	}
}
