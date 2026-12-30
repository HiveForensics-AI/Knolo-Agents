import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { ChildRunner } from "../src/core/subagents/child.ts";
import { SubagentCoordinator } from "../src/core/subagents/coordinator.ts";
import { captureSnapshot } from "../src/core/subagents/snapshot.ts";

function workspace(): string {
	const root = mkdtempSync(join(tmpdir(), "knolo-coord-"));
	writeFileSync(join(root, "selector.ts"), "return blocks[0]\n");
	return root;
}

function deferred<T>() {
	let resolve!: (value: T) => void;
	const promise = new Promise<T>((res) => {
		resolve = res;
	});
	return { promise, resolve };
}

describe("subagent coordinator", () => {
	it("shares capacity across overlapping delegate calls and persists before dispatch", async () => {
		const started: string[] = [];
		const release = deferred<void>();
		const persisted: string[] = [];
		const runner: ChildRunner = async (request) => {
			started.push(request.assignment.taskId);
			await release.promise;
			return {
				kind: "reported",
				report: {
					summary: "ok",
					findings: [
						{
							criterionId: "both-blocks",
							assessment: "unknown",
							observation: "Need a later check.",
							readIds: [],
						},
					],
					blockers: [],
				},
			};
		};
		const coordinator = new SubagentCoordinator(
			{ enabled: true, maxActive: 2, maxQueued: 8 },
			{
				cwd: workspace(),
				parentSessionId: "session",
				runner,
				persistAcceptance: (assignment) => persisted.push(assignment.taskId),
			},
		);

		const first = coordinator.delegate({
			callId: "call-a",
			role: "scout",
			question: "Inspect selector",
			criteria: [{ id: "both-blocks", requirement: "Keep both blocks", required: true }],
			scope: ["selector.ts"],
		});
		const second = coordinator.delegate({
			callId: "call-b",
			role: "scout",
			question: "Inspect framing",
			criteria: [{ id: "both-blocks", requirement: "Keep both blocks", required: true }],
			scope: ["selector.ts"],
		});
		const third = coordinator.delegate({
			callId: "call-c",
			role: "scout",
			question: "Inspect chain",
			criteria: [{ id: "both-blocks", requirement: "Keep both blocks", required: true }],
			scope: ["selector.ts"],
		});

		const handles = await Promise.all([first, second, third]);
		expect(persisted).toHaveLength(3);
		await new Promise((resolve) => setTimeout(resolve, 20));
		expect(started).toHaveLength(2);
		expect(
			handles.filter((handle) => handle.state === "queued" || handle.state === "running").length,
		).toBeGreaterThan(0);
		release.resolve();
		await coordinator.drain();
		expect(coordinator.listenerCount()).toBe(0);
	});

	it("rejects a duplicate call ID with different input", async () => {
		const coordinator = new SubagentCoordinator(
			{ enabled: true },
			{
				cwd: workspace(),
				parentSessionId: "session",
				runner: async () => ({ kind: "cancelled" }),
			},
		);
		await coordinator.delegate({
			callId: "same",
			role: "scout",
			question: "One",
			criteria: [{ id: "both-blocks", requirement: "Keep both blocks", required: true }],
			scope: ["selector.ts"],
		});
		await expect(
			coordinator.delegate({
				callId: "same",
				role: "scout",
				question: "Two",
				criteria: [{ id: "both-blocks", requirement: "Keep both blocks", required: true }],
				scope: ["selector.ts"],
			}),
		).rejects.toThrow(/Duplicate call ID/);
		await coordinator.drain();
	});

	it("aborts a running child and reports missing usage as estimated", async () => {
		let sawAbort = false;
		const coordinator = new SubagentCoordinator(
			{ enabled: true, childTimeoutMs: 20 },
			{
				cwd: workspace(),
				parentSessionId: "session",
				clock: { now: () => 1_000 },
				runner: async (request) => {
					await new Promise((resolve) => setTimeout(resolve, 40));
					sawAbort = request.signal.aborted;
					request.onUsage?.({ estimated: true });
					return { kind: "cancelled" };
				},
			},
		);
		const handle = await coordinator.delegate({
			callId: "abort-me",
			role: "scout",
			question: "Inspect",
			criteria: [{ id: "both-blocks", requirement: "Keep both blocks", required: true }],
			scope: ["selector.ts"],
		});
		await new Promise((resolve) => setTimeout(resolve, 50));
		expect(sawAbort).toBe(true);
		expect(["failed", "cancelled"]).toContain(coordinator.status()[0]?.state);
		expect(handle.elapsedMs).toBeGreaterThanOrEqual(0);
		await coordinator.drain();
		expect(coordinator.listenerCount()).toBe(0);
	});

	it("waits for a running child instead of returning after a short poll", async () => {
		const release = deferred<void>();
		const coordinator = new SubagentCoordinator(
			{ enabled: true, childTimeoutMs: 1_000 },
			{
				cwd: workspace(),
				parentSessionId: "session",
				runner: async () => {
					await release.promise;
					return {
						kind: "reported",
						report: {
							summary: "done",
							findings: [
								{
									criterionId: "both-blocks",
									assessment: "unknown",
									observation: "Need a later check.",
									readIds: [],
								},
							],
							blockers: [],
						},
					};
				},
			},
		);
		await coordinator.delegate({
			callId: "wait-child",
			role: "scout",
			question: "Inspect",
			criteria: [{ id: "both-blocks", requirement: "Keep both blocks", required: true }],
			scope: ["selector.ts"],
		});
		const started = Date.now();
		const waiting = coordinator.waitForChange();
		await new Promise((resolve) => setTimeout(resolve, 80));
		expect(coordinator.pending()).toBe(true);
		release.resolve();
		await waiting;
		expect(Date.now() - started).toBeGreaterThanOrEqual(70);
		expect(coordinator.pending()).toBe(false);
		await coordinator.drain();
	});

	it("caps queued work even while a slot is still free", async () => {
		const release = deferred<void>();
		const coordinator = new SubagentCoordinator(
			{ enabled: true, maxActive: 1, maxQueued: 1 },
			{
				cwd: workspace(),
				parentSessionId: "session",
				runner: async () => {
					await release.promise;
					return { kind: "cancelled" };
				},
			},
		);
		await coordinator.delegate({
			callId: "one",
			role: "scout",
			question: "Inspect",
			criteria: [{ id: "both-blocks", requirement: "Keep both blocks", required: true }],
			scope: ["selector.ts"],
		});
		await coordinator.delegate({
			callId: "two",
			role: "scout",
			question: "Inspect again",
			criteria: [{ id: "both-blocks", requirement: "Keep both blocks", required: true }],
			scope: ["selector.ts"],
		});
		await expect(
			coordinator.delegate({
				callId: "three",
				role: "scout",
				question: "Inspect more",
				criteria: [{ id: "both-blocks", requirement: "Keep both blocks", required: true }],
				scope: ["selector.ts"],
			}),
		).rejects.toThrow(/queue is full/);
		release.resolve();
		await coordinator.drain();
	});

	it("keeps overlapping delegations within the attempt limit", async () => {
		const coordinator = new SubagentCoordinator(
			{ enabled: true, maxAttempts: 1, maxActive: 2, maxQueued: 8 },
			{
				cwd: workspace(),
				parentSessionId: "session",
				runner: async () => ({ kind: "cancelled" }),
			},
		);
		const first = coordinator.delegate({
			callId: "attempt-a",
			role: "scout",
			question: "Inspect selector",
			criteria: [{ id: "both-blocks", requirement: "Keep both blocks", required: true }],
			scope: ["selector.ts"],
		});
		const second = coordinator.delegate({
			callId: "attempt-b",
			role: "scout",
			question: "Inspect framing",
			criteria: [{ id: "both-blocks", requirement: "Keep both blocks", required: true }],
			scope: ["selector.ts"],
		});
		const results = await Promise.allSettled([first, second]);
		expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
		expect(results.filter((result) => result.status === "rejected")).toHaveLength(1);
		expect(coordinator.status()).toHaveLength(1);
		await coordinator.drain();
	});

	it("keeps overlapping retries within the attempt limit", async () => {
		const coordinator = new SubagentCoordinator(
			{ enabled: true, maxAttempts: 3, maxActive: 2, maxQueued: 8 },
			{
				cwd: workspace(),
				parentSessionId: "session",
				runner: async () => ({ kind: "failed", reason: "provider" }),
			},
		);
		const first = await coordinator.delegate({
			callId: "retry-a",
			role: "scout",
			question: "Inspect selector",
			criteria: [{ id: "both-blocks", requirement: "Keep both blocks", required: true }],
			scope: ["selector.ts"],
		});
		const second = await coordinator.delegate({
			callId: "retry-b",
			role: "scout",
			question: "Inspect framing",
			criteria: [{ id: "both-blocks", requirement: "Keep both blocks", required: true }],
			scope: ["selector.ts"],
		});
		const started = Date.now();
		while (coordinator.pending()) {
			if (Date.now() - started > 1_000) throw new Error("Children did not finish");
			await new Promise((resolve) => setTimeout(resolve, 10));
		}
		const retries = await Promise.allSettled([
			coordinator.retry(first.taskId, first.attempt),
			coordinator.retry(second.taskId, second.attempt),
		]);
		expect(retries.filter((result) => result.status === "fulfilled")).toHaveLength(1);
		expect(retries.filter((result) => result.status === "rejected")).toHaveLength(1);
		await coordinator.drain();
	});

	it("checks the parent reserve before consuming a child model request", async () => {
		let remaining = 4;
		let reserved = 0;
		const coordinator = new SubagentCoordinator(
			{ enabled: true, maxActive: 1 },
			{
				cwd: workspace(),
				parentSessionId: "session",
				remainingModelRequests: () => remaining,
				reserveModelRequest: () => {
					if (remaining < 1) return false;
					remaining -= 1;
					reserved += 1;
					return true;
				},
				runner: async (request) => {
					expect(request.reserveModelRequest?.()).toBe(true);
					expect(request.reserveModelRequest?.()).toBe(true);
					expect(request.reserveModelRequest?.()).toBe(true);
					expect(request.reserveModelRequest?.()).toBe(false);
					expect(request.reserveModelRequest?.()).toBe(false);
					return { kind: "cancelled" };
				},
			},
		);
		await coordinator.delegate({
			callId: "budget-child",
			role: "scout",
			question: "Inspect selector",
			criteria: [{ id: "both-blocks", requirement: "Keep both blocks", required: true }],
			scope: ["selector.ts"],
		});
		const started = Date.now();
		while (coordinator.pending()) {
			if (Date.now() - started > 1_000) throw new Error("Child did not finish");
			await new Promise((resolve) => setTimeout(resolve, 10));
		}
		expect(reserved).toBe(3);
		expect(remaining).toBe(1);
		await coordinator.drain();
	});

	it("does not admit a child after drain during snapshot capture", async () => {
		const coordinator = new SubagentCoordinator(
			{ enabled: true, maxActive: 1 },
			{
				cwd: workspace(),
				parentSessionId: "session",
				runner: async () => ({ kind: "cancelled" }),
			},
		);
		const pending = coordinator.delegate({
			callId: "drain-admit",
			role: "scout",
			question: "Inspect selector",
			criteria: [{ id: "both-blocks", requirement: "Keep both blocks", required: true }],
			scope: ["selector.ts"],
		});
		const drained = coordinator.drain();
		await expect(pending).rejects.toThrow(/disabled/);
		await drained;
		expect(coordinator.status()).toEqual([]);
		expect(coordinator.pending()).toBe(false);
	});

	it("does not admit a child after drain during input fingerprinting", async () => {
		const fingerprintStarted = deferred<void>();
		const releaseFingerprint = deferred<string>();
		const coordinator = new SubagentCoordinator(
			{ enabled: true, maxActive: 1 },
			{
				cwd: workspace(),
				parentSessionId: "session",
				runner: async () => ({ kind: "cancelled" }),
				reviewInputDigest: async () => {
					fingerprintStarted.resolve();
					return releaseFingerprint.promise;
				},
			},
		);
		const pending = coordinator.delegate({
			callId: "drain-fingerprint",
			role: "reviewer",
			question: "Inspect selector",
			criteria: [{ id: "both-blocks", requirement: "Keep both blocks", required: true }],
			scope: ["selector.ts"],
		});
		await fingerprintStarted.promise;
		const drained = coordinator.drain();
		releaseFingerprint.resolve("digest");
		await expect(pending).rejects.toThrow(/disabled/);
		await drained;
		expect(coordinator.status()).toEqual([]);
		expect(coordinator.pending()).toBe(false);
	});

	it("does not resurrect a retry after drain during snapshot capture", async () => {
		const coordinator = new SubagentCoordinator(
			{ enabled: true, maxActive: 1, maxAttempts: 4 },
			{
				cwd: workspace(),
				parentSessionId: "session",
				runner: async () => ({ kind: "failed", reason: "provider" }),
			},
		);
		const first = await coordinator.delegate({
			callId: "retry-drain",
			role: "scout",
			question: "Inspect selector",
			criteria: [{ id: "both-blocks", requirement: "Keep both blocks", required: true }],
			scope: ["selector.ts"],
		});
		const started = Date.now();
		while (coordinator.pending()) {
			if (Date.now() - started > 1_000) throw new Error("Child did not finish");
			await new Promise((resolve) => setTimeout(resolve, 10));
		}
		const retrying = coordinator.retry(first.taskId, first.attempt);
		const drained = coordinator.drain();
		await expect(retrying).rejects.toThrow(/disabled/);
		await drained;
		expect(coordinator.status()[0]?.state).toBe("cancelled");
		expect(coordinator.pending()).toBe(false);
	});

	it("does not resurrect a retry after drain during input fingerprinting", async () => {
		const fingerprintStarted = deferred<void>();
		const releaseFingerprint = deferred<string>();
		let fingerprints = 0;
		const coordinator = new SubagentCoordinator(
			{ enabled: true, maxActive: 1, maxAttempts: 4 },
			{
				cwd: workspace(),
				parentSessionId: "session",
				runner: async () => ({ kind: "failed", reason: "provider" }),
				reviewInputDigest: async () => {
					fingerprints += 1;
					if (fingerprints === 1) return "digest";
					fingerprintStarted.resolve();
					return releaseFingerprint.promise;
				},
			},
		);
		const first = await coordinator.delegate({
			callId: "retry-fingerprint",
			role: "reviewer",
			question: "Inspect selector",
			criteria: [{ id: "both-blocks", requirement: "Keep both blocks", required: true }],
			scope: ["selector.ts"],
		});
		const started = Date.now();
		while (coordinator.pending()) {
			if (Date.now() - started > 1_000) throw new Error("Child did not finish");
			await new Promise((resolve) => setTimeout(resolve, 10));
		}
		const retrying = coordinator.retry(first.taskId, first.attempt);
		await fingerprintStarted.promise;
		const drained = coordinator.drain();
		releaseFingerprint.resolve("digest");
		await expect(retrying).rejects.toThrow(/disabled/);
		await drained;
		expect(coordinator.status()[0]?.state).toBe("cancelled");
		expect(coordinator.pending()).toBe(false);
	});

	it("does not poison the parent reserve after a refused first delegation", async () => {
		let remaining = 1;
		const coordinator = new SubagentCoordinator(
			{ enabled: true },
			{
				cwd: workspace(),
				parentSessionId: "session",
				remainingModelRequests: () => remaining,
				reserveModelRequest: () => true,
				runner: async () => ({ kind: "cancelled" }),
			},
		);
		await expect(
			coordinator.delegate({
				callId: "budget-first",
				role: "scout",
				question: "Inspect selector",
				criteria: [{ id: "both-blocks", requirement: "Keep both blocks", required: true }],
				scope: ["selector.ts"],
			}),
		).rejects.toThrow(/budget/);
		remaining = 4;
		await coordinator.delegate({
			callId: "budget-second",
			role: "scout",
			question: "Inspect framing",
			criteria: [{ id: "both-blocks", requirement: "Keep both blocks", required: true }],
			scope: ["selector.ts"],
		});
		expect(coordinator.status()).toHaveLength(1);
		await coordinator.drain();
	});

	it("reserves the parent budget before a retry consumes child requests", async () => {
		let remaining = 4;
		let reserved = 0;
		const coordinator = new SubagentCoordinator(
			{ enabled: true, maxActive: 1 },
			{
				cwd: workspace(),
				parentSessionId: "session",
				remainingModelRequests: () => remaining,
				reserveModelRequest: () => {
					if (remaining < 1) return false;
					remaining -= 1;
					reserved += 1;
					return true;
				},
				runner: async (request) => {
					if (request.assignment.attempt === 1) return { kind: "failed", reason: "provider" };
					expect(request.reserveModelRequest?.()).toBe(true);
					expect(request.reserveModelRequest?.()).toBe(true);
					expect(request.reserveModelRequest?.()).toBe(true);
					expect(request.reserveModelRequest?.()).toBe(false);
					return { kind: "cancelled" };
				},
			},
		);
		const first = await coordinator.delegate({
			callId: "retry-budget",
			role: "scout",
			question: "Inspect selector",
			criteria: [{ id: "both-blocks", requirement: "Keep both blocks", required: true }],
			scope: ["selector.ts"],
		});
		const started = Date.now();
		while (coordinator.pending()) {
			if (Date.now() - started > 1_000) throw new Error("Child did not finish");
			await new Promise((resolve) => setTimeout(resolve, 10));
		}
		coordinator.beginRun();
		remaining = 4;
		reserved = 0;
		await coordinator.retry(first.taskId, first.attempt);
		const retryStarted = Date.now();
		while (coordinator.pending()) {
			if (Date.now() - retryStarted > 1_000) throw new Error("Retry did not finish");
			await new Promise((resolve) => setTimeout(resolve, 10));
		}
		expect(reserved).toBe(3);
		expect(remaining).toBe(1);
		await coordinator.drain();
	});

	it("coalesces identical concurrent calls behind a capture barrier", async () => {
		const started: string[] = [];
		const persisted: string[] = [];
		const barrier = deferred<void>();
		let captures = 0;
		const coordinator = new SubagentCoordinator(
			{ enabled: true, maxActive: 2, maxQueued: 8 },
			{
				cwd: workspace(),
				parentSessionId: "session",
				captureSnapshot: async (root, scope) => {
					captures += 1;
					await barrier.promise;
					return captureSnapshot(root, scope);
				},
				persistAcceptance: (assignment) => persisted.push(assignment.taskId),
				runner: async (request) => {
					started.push(request.assignment.taskId);
					return { kind: "cancelled" };
				},
			},
		);
		const request = {
			callId: "same-call",
			role: "scout" as const,
			question: "Inspect selector",
			criteria: [{ id: "both-blocks", requirement: "Keep both blocks", required: true }],
			scope: ["selector.ts"],
		};
		const first = coordinator.delegate(request);
		const second = coordinator.delegate(request);
		await new Promise((resolve) => setTimeout(resolve, 20));
		expect(captures).toBe(1);
		expect(persisted).toHaveLength(0);
		barrier.resolve();
		const [left, right] = await Promise.all([first, second]);
		expect(left.taskId).toBe(right.taskId);
		expect(persisted).toEqual([left.taskId]);
		await coordinator.drain();
		expect(started).toEqual([left.taskId]);
	});

	it("rejects a conflicting concurrent payload before mutating admission", async () => {
		const barrier = deferred<void>();
		const persisted: string[] = [];
		const coordinator = new SubagentCoordinator(
			{ enabled: true },
			{
				cwd: workspace(),
				parentSessionId: "session",
				captureSnapshot: async (root, scope) => {
					await barrier.promise;
					return captureSnapshot(root, scope);
				},
				persistAcceptance: (assignment) => persisted.push(assignment.taskId),
				runner: async () => ({ kind: "cancelled" }),
			},
		);
		const first = coordinator.delegate({
			callId: "same-call",
			role: "scout",
			question: "Inspect selector",
			criteria: [{ id: "both-blocks", requirement: "Keep both blocks", required: true }],
			scope: ["selector.ts"],
		});
		await expect(
			coordinator.delegate({
				callId: "same-call",
				role: "scout",
				question: "Inspect something else",
				criteria: [{ id: "both-blocks", requirement: "Keep both blocks", required: true }],
				scope: ["selector.ts"],
			}),
		).rejects.toMatchObject({ code: "conflict" });
		expect(persisted).toHaveLength(0);
		expect(coordinator.status()).toHaveLength(0);
		barrier.resolve();
		await first;
		await coordinator.drain();
		expect(persisted).toHaveLength(1);
	});

	it("releases a failed capture reservation", async () => {
		const coordinator = new SubagentCoordinator(
			{ enabled: true, maxAttempts: 1 },
			{
				cwd: workspace(),
				parentSessionId: "session",
				captureSnapshot: async () => {
					throw new Error("capture failed");
				},
				runner: async () => ({ kind: "cancelled" }),
			},
		);
		await expect(
			coordinator.delegate({
				callId: "fail-capture",
				role: "scout",
				question: "Inspect selector",
				criteria: [{ id: "both-blocks", requirement: "Keep both blocks", required: true }],
				scope: ["selector.ts"],
			}),
		).rejects.toThrow(/capture failed/);
		expect(coordinator.status()).toHaveLength(0);
		await expect(
			coordinator.delegate({
				callId: "after-failure",
				role: "scout",
				question: "Inspect selector",
				criteria: [{ id: "both-blocks", requirement: "Keep both blocks", required: true }],
				scope: ["selector.ts"],
			}),
		).rejects.toThrow(/capture failed/);
	});

	it("refuses admission cancelled during capture", async () => {
		const barrier = deferred<void>();
		const coordinator = new SubagentCoordinator(
			{ enabled: true },
			{
				cwd: workspace(),
				parentSessionId: "session",
				captureSnapshot: async (root, scope) => {
					await barrier.promise;
					return captureSnapshot(root, scope);
				},
				runner: async () => ({ kind: "cancelled" }),
			},
		);
		const pending = coordinator.delegate({
			callId: "cancel-during-admit",
			role: "scout",
			question: "Inspect selector",
			criteria: [{ id: "both-blocks", requirement: "Keep both blocks", required: true }],
			scope: ["selector.ts"],
		});
		coordinator.closeAdmission();
		barrier.resolve();
		await expect(pending).rejects.toThrow(/disabled/);
		expect(coordinator.status()).toHaveLength(0);
	});

	it("joins a reentrant identical delegate during acceptance", async () => {
		let nested: Promise<{ taskId: string }> | undefined;
		const coordinator = new SubagentCoordinator(
			{ enabled: true },
			{
				cwd: workspace(),
				parentSessionId: "session",
				persistAcceptance: () => {
					nested = coordinator.delegate({
						callId: "reenter",
						role: "scout",
						question: "Inspect selector",
						criteria: [{ id: "both-blocks", requirement: "Keep both blocks", required: true }],
						scope: ["selector.ts"],
					});
				},
				runner: async () => ({ kind: "cancelled" }),
			},
		);
		const handle = await coordinator.delegate({
			callId: "reenter",
			role: "scout",
			question: "Inspect selector",
			criteria: [{ id: "both-blocks", requirement: "Keep both blocks", required: true }],
			scope: ["selector.ts"],
		});
		expect(nested).toBeDefined();
		expect((await nested!).taskId).toBe(handle.taskId);
		await coordinator.drain();
	});

	it("refuses delegation when managed mode is disabled", async () => {
		const coordinator = new SubagentCoordinator(
			{ enabled: false },
			{ cwd: workspace(), parentSessionId: "session", runner: async () => ({ kind: "cancelled" }) },
		);
		await expect(
			coordinator.delegate({
				callId: "call",
				role: "scout",
				question: "Inspect",
				criteria: [{ id: "both-blocks", requirement: "Keep both blocks", required: true }],
				scope: ["selector.ts"],
			}),
		).rejects.toThrow(/disabled/);
	});
});
