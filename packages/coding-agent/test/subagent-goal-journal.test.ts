import { describe, expect, it } from "vitest";
import { buildGoalReminder, foldGoalState, GOAL_ENTRY_TYPE, nextGoalRecord } from "../src/core/goal-state.ts";
import { SessionManager } from "../src/core/session-manager.ts";
import { collectReceiptIds, foldSubagentJournal, SUBAGENT_ENTRY_TYPE } from "../src/core/subagents/journal.ts";
import { sanitizeSubagentTelemetry } from "../src/core/subagents/telemetry.ts";
import { CriterionLedger } from "../src/core/subagents/verify.ts";

describe("goal state and journal", () => {
	it("folds active ancestry, prefers later revisions, and skips paused reminders", () => {
		const manager = SessionManager.inMemory();
		const first = nextGoalRecord({
			originatingUserEntry: "u1",
			objective: "Keep both text blocks",
			criteria: [{ id: "both-blocks", requirement: "Keep both blocks", required: true }],
		});
		manager.appendCustomEntry(GOAL_ENTRY_TYPE, first);
		const second = nextGoalRecord({
			previous: first,
			originatingUserEntry: "u1",
			objective: "Keep both text blocks",
			constraints: ["Preserve the public RPC shape."],
		});
		manager.appendCustomEntry(GOAL_ENTRY_TYPE, second);
		const folded = foldGoalState(manager.getBranch());
		expect(folded?.revision).toBe(2);
		expect(buildGoalReminder(folded)).toContain("Keep both text blocks");
		expect(buildGoalReminder(folded)).toContain("Preserve the public RPC shape.");
		expect(buildGoalReminder(folded, [{ id: "both-blocks", required: true, status: "passed" }])).not.toContain(
			"Open required checks",
		);
		const paused = nextGoalRecord({
			previous: second,
			originatingUserEntry: "u1",
			objective: second.objective,
			state: "paused",
		});
		expect(buildGoalReminder(paused)).toBeUndefined();
	});

	it("marks queued attempts interrupted and recovers receipts once", () => {
		const manager = SessionManager.inMemory();
		manager.appendCustomEntry(SUBAGENT_ENTRY_TYPE, {
			kind: "attempt",
			assignment: {
				taskId: "task-1",
				attempt: 1,
				parentSessionId: manager.getSessionId(),
				anchorEntryId: "call-1",
				goalRevision: 1,
				snapshotId: "snap-1",
				role: "scout",
				question: "Inspect selector",
				criteria: [{ id: "both-blocks", requirement: "Keep both blocks", required: true }],
				scope: ["selector.ts"],
				deadlineMs: 120000,
				maxTurns: 6,
			},
			callId: "call-1",
			state: "running",
			writerId: manager.getSessionId(),
			revision: 1,
		});
		const interrupted = foldSubagentJournal(manager.getBranch(), { writerId: manager.getSessionId() });
		expect(interrupted.records[0]?.reason).toBe("interrupted");
		expect(interrupted.records[0]?.state).toBe("failed");

		manager.appendCustomMessageEntry("knolo.subagent.delivery.v1", "delivered", false, {
			deliveryIds: [`${manager.getSessionId()}:call-1:task-1:1:1`],
		});
		expect(collectReceiptIds(manager.getBranch()).size).toBe(1);
		const recovered = foldSubagentJournal(manager.getBranch(), { writerId: manager.getSessionId() });
		expect(recovered.records[0]?.state).toBe("delivered");
		expect(recovered.records[0]?.callId).toBe("call-1");
	});

	it("reconstructs a legacy input key that was stored as the call ID", () => {
		const manager = SessionManager.inMemory();
		manager.appendCustomEntry(SUBAGENT_ENTRY_TYPE, {
			kind: "result",
			assignment: {
				taskId: "task-1",
				attempt: 1,
				parentSessionId: manager.getSessionId(),
				anchorEntryId: "same-call",
				goalRevision: 1,
				snapshotId: "snap-1",
				role: "scout",
				question: "Inspect selector",
				criteria: [{ id: "both-blocks", requirement: "Keep both blocks", required: true }],
				scope: ["selector.ts"],
				deadlineMs: 120000,
				maxTurns: 6,
			},
			callId: "same-call",
			inputKey: "same-call",
			state: "delivered",
			writerId: manager.getSessionId(),
			revision: 1,
		});
		expect(foldSubagentJournal(manager.getBranch(), { writerId: manager.getSessionId() }).records[0]?.inputKey).toBe(
			JSON.stringify({
				role: "scout",
				question: "Inspect selector",
				criteria: [{ id: "both-blocks", requirement: "Keep both blocks", required: true }],
				scope: ["selector.ts"],
			}),
		);
	});

	it("restores review coverage from the journal record", () => {
		const manager = SessionManager.inMemory();
		manager.appendCustomEntry(SUBAGENT_ENTRY_TYPE, {
			kind: "result",
			assignment: {
				taskId: "task-1",
				attempt: 1,
				parentSessionId: manager.getSessionId(),
				anchorEntryId: "call-1",
				goalRevision: 1,
				snapshotId: "snap-1",
				role: "reviewer",
				question: "Inspect selector",
				criteria: [{ id: "both-blocks", requirement: "Keep both blocks", required: true }],
				scope: ["selector.ts"],
				deadlineMs: 120000,
				maxTurns: 6,
			},
			callId: "call-1",
			state: "ready",
			writerId: manager.getSessionId(),
			revision: 1,
			reviewCoverage: "incomplete",
		});
		expect(
			foldSubagentJournal(manager.getBranch(), { writerId: manager.getSessionId() }).records[0]?.reviewCoverage,
		).toBe("incomplete");
	});

	it("flags a competing writer that still has an in-flight attempt", () => {
		const manager = SessionManager.inMemory();
		manager.appendCustomEntry(SUBAGENT_ENTRY_TYPE, {
			kind: "attempt",
			assignment: {
				taskId: "task-1",
				attempt: 1,
				parentSessionId: manager.getSessionId(),
				anchorEntryId: "call-1",
				goalRevision: 1,
				snapshotId: "snap-1",
				role: "scout",
				question: "Inspect selector",
				criteria: [{ id: "both-blocks", requirement: "Keep both blocks", required: true }],
				scope: ["selector.ts"],
				deadlineMs: 120000,
				maxTurns: 6,
			},
			callId: "call-1",
			state: "running",
			writerId: "other-writer",
			revision: 1,
		});
		expect(foldSubagentJournal(manager.getBranch(), { writerId: manager.getSessionId() }).writerConflict).toBe(true);
	});

	it("rejects a journal report that fails submission validation", () => {
		const manager = SessionManager.inMemory();
		manager.appendCustomEntry(SUBAGENT_ENTRY_TYPE, {
			kind: "result",
			assignment: {
				taskId: "task-1",
				attempt: 1,
				parentSessionId: manager.getSessionId(),
				anchorEntryId: "call-1",
				goalRevision: 1,
				snapshotId: "snap-1",
				role: "scout",
				question: "Inspect selector",
				criteria: [{ id: "both-blocks", requirement: "Keep both blocks", required: true }],
				scope: ["selector.ts"],
				deadlineMs: 120000,
				maxTurns: 6,
			},
			callId: "call-1",
			state: "ready",
			report: { summary: "", findings: [], blockers: [] },
			writerId: manager.getSessionId(),
			revision: 1,
		});
		expect(foldSubagentJournal(manager.getBranch(), { writerId: manager.getSessionId() }).records).toEqual([]);
	});

	it("keeps an attempt whose evidence set exceeds the journal read cap", () => {
		const manager = SessionManager.inMemory();
		manager.appendCustomEntry(SUBAGENT_ENTRY_TYPE, {
			kind: "result",
			assignment: {
				taskId: "task-1",
				attempt: 1,
				parentSessionId: manager.getSessionId(),
				anchorEntryId: "call-1",
				goalRevision: 1,
				snapshotId: "snap-1",
				role: "scout",
				question: "Inspect selector",
				criteria: [{ id: "both-blocks", requirement: "Keep both blocks", required: true }],
				scope: ["selector.ts"],
				deadlineMs: 120000,
				maxTurns: 6,
			},
			callId: "call-1",
			state: "ready",
			report: {
				summary: "Read the selector.",
				findings: [
					{
						criterionId: "both-blocks",
						assessment: "unknown",
						observation: "Parent still needs to verify.",
						readIds: ["read_1"],
					},
				],
				blockers: [],
			},
			writerId: manager.getSessionId(),
			revision: 1,
			reads: Array.from({ length: 70 }, (_, index) => ({
				readId: `read_${index + 1}`,
				path: "selector.ts",
				start: 0,
				end: 4,
				digest: "abc",
				text: "line",
			})),
		});
		const folded = foldSubagentJournal(manager.getBranch(), { writerId: manager.getSessionId() });
		expect(folded.records).toHaveLength(1);
		expect(folded.records[0]?.snapshot?.reads.size).toBe(64);
		expect(folded.records[0]?.snapshot?.reads.has("read_1")).toBe(true);
	});

	it("does not let a child claim mark a criterion passed", () => {
		const ledger = new CriterionLedger(
			[{ id: "both-blocks", requirement: "Keep both blocks", required: true }],
			"u1",
		);
		ledger.applyChildClaim("both-blocks", true);
		expect(ledger.list()[0]?.status).toBe("open");
		ledger.recordCheck({
			criterionId: "both-blocks",
			invocation: "vitest both-blocks",
			cwd: ".",
			exitStatus: 0,
			outputRef: "check-1",
			inputDigest: "abc",
		});
		expect(ledger.list()[0]?.status).toBe("passed");
		ledger.markUnknown("both-blocks", "verifier infrastructure failed");
		expect(ledger.list()[0]?.status).toBe("unknown");
		expect(ledger.list()[0]?.checkVerdict).toBe("unknown");
		expect(ledger.canComplete(false)).toBe(false);
		ledger.invalidate(new Set(["abc"]));
		expect(ledger.list()[0]?.status).toBe("open");
		ledger.recordCheck({
			criterionId: "both-blocks",
			invocation: "vitest both-blocks",
			cwd: ".",
			exitStatus: 1,
			outputRef: "check-2",
			inputDigest: "def",
		});
		ledger.recordCheck({
			criterionId: "both-blocks",
			invocation: "vitest both-blocks",
			cwd: ".",
			exitStatus: 1,
			outputRef: "check-3",
			inputDigest: "def",
		});
		expect(ledger.list()[0]?.nextAction).toBe("stop-repair");
		expect(ledger.canComplete(false, false)).toBe(false);
		ledger.waive("both-blocks", true);
		expect(ledger.canComplete(false, false)).toBe(true);
	});

	it("strips prompts, paths, and report bodies from telemetry", () => {
		const clean = sanitizeSubagentTelemetry({
			kind: "complete",
			taskId: "task-1",
			attempt: 1,
			role: "scout",
			state: "ready",
			elapsedMs: 12,
			prompt: "secret",
			path: "/tmp/secret",
			report: "body",
		});
		expect(clean).toEqual({
			kind: "complete",
			taskId: "task-1",
			attempt: 1,
			role: "scout",
			state: "ready",
			elapsedMs: 12,
			reason: undefined,
			inputTokens: undefined,
			outputTokens: undefined,
			model: undefined,
		});
	});
});
