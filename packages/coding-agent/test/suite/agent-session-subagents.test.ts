import { chmodSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fauxAssistantMessage, fauxToolCall } from "@knolo/ai";
import { afterEach, describe, expect, it } from "vitest";
import { GOAL_ENTRY_TYPE } from "../../src/core/goal-state.ts";
import { SessionManager } from "../../src/core/session-manager.ts";
import type { ChildRunner } from "../../src/core/subagents/child.ts";
import { captureSnapshot, readSnapshot } from "../../src/core/subagents/snapshot.ts";
import { createHarness, type Harness } from "./harness.ts";

const OBJECTIVE = "GOAL-SUBAGENT-keep both text blocks and every JSONL split.";

function workspace(): string {
	const root = mkdtempSync(join(tmpdir(), "knolo-subagent-session-"));
	writeFileSync(join(root, "selector.ts"), "return blocks[0]\n");
	writeFileSync(join(root, "jsonl.ts"), "split on newline\n");
	return root;
}

const reportingRunner: ChildRunner = async (request) => ({
	kind: "reported",
	report: {
		summary: `Inspected ${request.assignment.question}`,
		findings: request.assignment.criteria.map((criterion) => ({
			criterionId: criterion.id,
			assessment: "unknown" as const,
			observation: "Parent still needs to verify.",
			readIds: [],
		})),
		blockers: [],
	},
});

describe("managed subagent session integration", () => {
	const harnesses: Harness[] = [];

	afterEach(() => {
		while (harnesses.length > 0) harnesses.pop()?.cleanup();
	});

	it("keeps managed mode off by default", async () => {
		const harness = await createHarness();
		harnesses.push(harness);
		expect(harness.session.getSubagentStatus()).toEqual([]);
		expect(harness.session.getActiveToolNames()).not.toContain("delegate");
	});

	it("delivers a child after a follow-up prompt", async () => {
		const cwd = workspace();
		const harness = await createHarness({
			cwd,
			subagents: { enabled: true },
			subagentRunner: reportingRunner,
		});
		harnesses.push(harness);
		harness.setResponses([fauxAssistantMessage("Ready to scout.")]);
		await harness.session.prompt(OBJECTIVE);
		await harness.session.delegateSubagent({
			callId: "follow-up-scout",
			role: "scout",
			question: "Inspect selector",
			criteria: [{ id: "both-blocks", requirement: "Keep both blocks", required: true }],
			scope: ["selector.ts"],
		});
		const started = Date.now();
		while (harness.session.getSubagentStatus().some((item) => item.state === "queued" || item.state === "running")) {
			if (Date.now() - started > 1_000) throw new Error("Child did not finish");
			await new Promise((resolve) => setTimeout(resolve, 10));
		}
		harness.setResponses([fauxAssistantMessage("Continuing after the scout.")]);
		await harness.session.prompt("Continue the current goal.");
		const deliveries = harness.sessionManager
			.getEntries()
			.filter((entry) => entry.type === "custom_message" && entry.customType === "knolo.subagent.delivery.v1");
		expect(deliveries.length).toBeGreaterThan(0);
		expect(String(deliveries[0] && "content" in deliveries[0] ? deliveries[0].content : "")).toContain(
			"both-blocks unknown",
		);
		expect(harness.session.getSubagentStatus()[0]?.state).toBe("delivered");
		const attempt = harness.sessionManager
			.getEntries()
			.find((entry) => entry.type === "custom" && entry.customType === "knolo.subagent.v1");
		expect(attempt && attempt.type === "custom" ? (attempt.data as { callId?: string }).callId : undefined).toBe(
			"follow-up-scout",
		);
	});

	it("collects one ready report without retiring the others", async () => {
		const cwd = workspace();
		const harness = await createHarness({
			cwd,
			subagents: { enabled: true },
			subagentRunner: reportingRunner,
		});
		harnesses.push(harness);
		const first = await harness.session.delegateSubagent({
			callId: "collect-a",
			role: "scout",
			question: "Inspect selector",
			criteria: [{ id: "both-blocks", requirement: "Keep both blocks", required: true }],
			scope: ["selector.ts"],
		});
		const second = await harness.session.delegateSubagent({
			callId: "collect-b",
			role: "scout",
			question: "Inspect framing",
			criteria: [{ id: "both-blocks", requirement: "Keep both blocks", required: true }],
			scope: ["jsonl.ts"],
		});
		const started = Date.now();
		while (harness.session.getSubagentStatus().some((item) => item.state === "queued" || item.state === "running")) {
			if (Date.now() - started > 1_000) throw new Error("Children did not finish");
			await new Promise((resolve) => setTimeout(resolve, 10));
		}
		const collected = harness.session.collectReadyReports([first.taskId]);
		expect(collected.reports[0]?.findings?.[0]?.criterionId).toBe("both-blocks");
		expect(harness.session.getSubagentStatus().find((item) => item.taskId === first.taskId)?.state).toBe("delivered");
		expect(harness.session.getSubagentStatus().find((item) => item.taskId === second.taskId)?.state).toBe("ready");
		const receipts = harness.sessionManager
			.getEntries()
			.filter((entry) => entry.type === "custom_message" && entry.customType === "knolo.subagent.delivery.v1");
		expect(receipts).toHaveLength(1);
	});

	it("keeps collect_subagents tool results paired with the tool call", async () => {
		const cwd = workspace();
		const harness = await createHarness({
			cwd,
			subagents: { enabled: true, review: "off" },
			subagentRunner: reportingRunner,
		});
		harnesses.push(harness);
		await harness.session.delegateSubagent({
			callId: "ready-scout",
			role: "scout",
			question: "Inspect selector",
			criteria: [{ id: "both-blocks", requirement: "Keep both blocks", required: true }],
			scope: ["selector.ts"],
		});
		const started = Date.now();
		while (harness.session.getSubagentStatus().some((item) => item.state === "queued" || item.state === "running")) {
			if (Date.now() - started > 1_000) throw new Error("Child did not finish");
			await new Promise((resolve) => setTimeout(resolve, 10));
		}
		harness.setResponses([
			fauxAssistantMessage([fauxToolCall("collect_subagents", {})], { stopReason: "toolUse" }),
			fauxAssistantMessage("Collected."),
		]);
		await harness.session.prompt("Collect the scout.");
		const entries = harness.sessionManager.getBranch();
		const collectCall = entries.findIndex(
			(entry) =>
				entry.type === "message" &&
				entry.message.role === "assistant" &&
				entry.message.content.some((part) => part.type === "toolCall" && part.name === "collect_subagents"),
		);
		const collectResult = entries.findIndex(
			(entry) =>
				entry.type === "message" &&
				entry.message.role === "toolResult" &&
				entry.message.toolName === "collect_subagents",
		);
		expect(collectCall).toBeGreaterThanOrEqual(0);
		expect(collectResult).toBe(collectCall + 1);
		const result = entries[collectResult];
		expect(
			result && result.type === "message" && result.message.role === "toolResult"
				? result.message.details
				: undefined,
		).toEqual(expect.objectContaining({ deliveryIds: expect.any(Array) }));
	});

	it("replays a restored delegate call ID with the same input", async () => {
		const cwd = workspace();
		const sessionDir = mkdtempSync(join(tmpdir(), "knolo-subagent-idempotent-"));
		const sessionManager = SessionManager.create(cwd, sessionDir);
		const first = await createHarness({
			cwd,
			sessionManager,
			subagents: { enabled: true },
			subagentRunner: reportingRunner,
		});
		harnesses.push(first);
		first.setResponses([fauxAssistantMessage("Ready to scout.")]);
		await first.session.prompt(OBJECTIVE);
		const handle = await first.session.delegateSubagent({
			callId: "same-call",
			role: "scout",
			question: "Inspect selector",
			criteria: [{ id: "both-blocks", requirement: "Keep both blocks", required: true }],
			scope: ["selector.ts"],
		});
		const started = Date.now();
		while (first.session.getSubagentStatus().some((item) => item.state === "queued" || item.state === "running")) {
			if (Date.now() - started > 1_000) throw new Error("Child did not finish");
			await new Promise((resolve) => setTimeout(resolve, 10));
		}
		const sessionFile = first.sessionManager.getSessionFile();
		first.cleanup();
		harnesses.pop();

		const resumed = await createHarness({
			cwd,
			sessionManager: SessionManager.open(sessionFile!, sessionDir),
			subagents: { enabled: true },
			subagentRunner: reportingRunner,
		});
		harnesses.push(resumed);
		const replayed = await resumed.session.delegateSubagent({
			callId: "same-call",
			role: "scout",
			question: "Inspect selector",
			criteria: [{ id: "both-blocks", requirement: "Keep both blocks", required: true }],
			scope: ["selector.ts"],
		});
		expect(replayed.taskId).toBe(handle.taskId);
	});

	it("records delegated criteria on the parent ledger", async () => {
		const cwd = workspace();
		const harness = await createHarness({
			cwd,
			subagents: { enabled: true },
			subagentRunner: reportingRunner,
		});
		harnesses.push(harness);
		await harness.session.delegateSubagent({
			callId: "ledger-scout",
			role: "scout",
			question: "Inspect selector",
			criteria: [{ id: "both-blocks", requirement: "Keep both blocks", required: true }],
			scope: ["selector.ts"],
		});
		expect(harness.session.getCriterionLedger()?.list()).toEqual([
			expect.objectContaining({ id: "both-blocks", required: true, status: "open" }),
		]);
		expect(await harness.session.canCompleteManagedWork()).toBe(false);
	});

	it("stamps the post-merge revision on a changed-criterion delegation", async () => {
		const cwd = workspace();
		let release: (() => void) | undefined;
		const gate = new Promise<void>((resolve) => {
			release = resolve;
		});
		const reviewer: ChildRunner = async (request) => {
			await gate;
			const read = readSnapshot(request.snapshot, "selector.ts");
			return {
				kind: "reported",
				report: {
					summary: "Reviewed the selector.",
					findings: request.assignment.criteria.map((criterion) => ({
						criterionId: criterion.id,
						assessment: "supports" as const,
						observation: "Selector holds.",
						readIds: [read.readId],
					})),
					blockers: [],
				},
			};
		};
		const harness = await createHarness({
			cwd,
			subagents: { enabled: true, review: "required" },
			subagentRunner: reviewer,
		});
		harnesses.push(harness);
		harness.session.recordGoalCriteria([{ id: "both-blocks", requirement: "Keep both blocks", required: true }]);
		const pending = harness.session.delegateSubagent({
			callId: "changed-criterion-review",
			role: "reviewer",
			question: "Inspect selector",
			criteria: [{ id: "both-blocks", requirement: "Keep both text blocks", required: true }],
			scope: ["selector.ts"],
		});
		await new Promise((resolve) => setTimeout(resolve, 50));
		const goals = harness.sessionManager
			.getEntries()
			.filter((entry) => entry.type === "custom" && entry.customType === GOAL_ENTRY_TYPE);
		const latest = goals.at(-1);
		const currentRevision =
			latest && latest.type === "custom" && latest.data && typeof latest.data === "object"
				? (latest.data as { revision?: number }).revision
				: undefined;
		const attempt = harness.sessionManager
			.getEntries()
			.find((entry) => entry.type === "custom" && entry.customType === "knolo.subagent.v1");
		const assignedRevision =
			attempt && attempt.type === "custom" && attempt.data && typeof attempt.data === "object"
				? (attempt.data as { assignment?: { goalRevision?: number } }).assignment?.goalRevision
				: undefined;
		expect(assignedRevision).toBe(currentRevision);
		expect(harness.session.getSubagentStatus()[0]?.state).not.toBe("superseded");
		release?.();
		await pending;
		const started = Date.now();
		while (harness.session.getSubagentStatus().some((item) => item.state === "queued" || item.state === "running")) {
			if (Date.now() - started > 2_000) throw new Error("Reviewer did not finish");
			await new Promise((resolve) => setTimeout(resolve, 10));
		}
		harness.setResponses([
			fauxAssistantMessage("Applying the review."),
			fauxAssistantMessage("Review recorded."),
			fauxAssistantMessage("Ready."),
		]);
		await harness.session.prompt("Apply the review.");
		expect(harness.session.getCriterionLedger()?.list()[0]?.nextAction).not.toBe("review snapshot is stale");
		expect(harness.session.getCriterionLedger()?.list()[0]?.reviewVerdict).toBe("pass");
	});

	it("keeps scout A collectible after independent criterion B arrives", async () => {
		const cwd = workspace();
		const harness = await createHarness({
			cwd,
			subagents: { enabled: true },
			subagentRunner: reportingRunner,
		});
		harnesses.push(harness);
		const first = await harness.session.delegateSubagent({
			callId: "scout-a",
			role: "scout",
			question: "Inspect selector",
			criteria: [{ id: "criterion-a", requirement: "Keep both blocks", required: true }],
			scope: ["selector.ts"],
		});
		const started = Date.now();
		while (harness.session.getSubagentStatus().some((item) => item.state === "queued" || item.state === "running")) {
			if (Date.now() - started > 1_000) throw new Error("Scout A did not finish");
			await new Promise((resolve) => setTimeout(resolve, 10));
		}
		expect(harness.session.getSubagentStatus().find((item) => item.taskId === first.taskId)?.state).toBe("ready");
		await harness.session.delegateSubagent({
			callId: "scout-b",
			role: "scout",
			question: "Inspect jsonl",
			criteria: [{ id: "criterion-b", requirement: "Keep JSONL framing", required: true }],
			scope: ["jsonl.ts"],
		});
		expect(harness.session.getSubagentStatus().find((item) => item.taskId === first.taskId)?.state).toBe("ready");
		expect(harness.session.collectSubagents([first.taskId])[0]?.state).toBe("ready");
		expect(
			harness.session
				.getCriterionLedger()
				?.list()
				.map((row) => row.id),
		).toEqual(["criterion-a", "criterion-b"]);
	});

	it("coalesces identical session delegates and rejects a conflicting payload", async () => {
		const cwd = workspace();
		const barrier = { release: () => {} };
		const held = new Promise<void>((resolve) => {
			barrier.release = resolve;
		});
		let captures = 0;
		const persisted: string[] = [];
		const harness = await createHarness({
			cwd,
			subagents: { enabled: true },
			subagentCapture: async (root, scope) => {
				captures += 1;
				await held;
				return captureSnapshot(root, scope);
			},
			subagentRunner: async (request) => {
				persisted.push(request.assignment.taskId);
				return reportingRunner(request);
			},
		});
		harnesses.push(harness);
		const request = {
			callId: "session-same",
			role: "scout" as const,
			question: "Inspect selector",
			criteria: [{ id: "both-blocks", requirement: "Keep both blocks", required: true }],
			scope: ["selector.ts"],
		};
		const first = harness.session.delegateSubagent(request);
		const second = harness.session.delegateSubagent(request);
		await new Promise((resolve) => setTimeout(resolve, 20));
		expect(captures).toBe(1);
		expect(harness.session.getCriterionLedger()?.list() ?? []).toEqual([]);
		await expect(
			harness.session.delegateSubagent({
				...request,
				question: "Different question",
			}),
		).rejects.toMatchObject({ code: "conflict" });
		expect(harness.session.getCriterionLedger()?.list() ?? []).toEqual([]);
		barrier.release();
		const [left, right] = await Promise.all([first, second]);
		expect(left.taskId).toBe(right.taskId);
		expect(harness.session.getCriterionLedger()?.list()).toEqual([
			expect.objectContaining({ id: "both-blocks", required: true }),
		]);
	});

	it("does not crash when review baseline indexing hits an unreadable file", async () => {
		if (process.platform === "win32") return;
		const cwd = workspace();
		writeFileSync(join(cwd, "secret.bin"), "nope");
		chmodSync(join(cwd, "secret.bin"), 0);
		const unhandled: unknown[] = [];
		const onUnhandled = (reason: unknown) => {
			unhandled.push(reason);
		};
		process.on("unhandledRejection", onUnhandled);
		try {
			const harness = await createHarness({
				cwd,
				subagents: { enabled: true },
				subagentRunner: reportingRunner,
			});
			harnesses.push(harness);
			await new Promise((resolve) => setTimeout(resolve, 300));
			expect(unhandled).toEqual([]);
		} finally {
			process.off("unhandledRejection", onUnhandled);
			chmodSync(join(cwd, "secret.bin"), 0o644);
		}
	});

	it("keeps concurrent criterion admissions inside the completion ledger", async () => {
		const cwd = workspace();
		const harness = await createHarness({
			cwd,
			subagents: { enabled: true },
			subagentRunner: reportingRunner,
		});
		harnesses.push(harness);
		harness.session.recordGoalCriteria(
			Array.from({ length: 7 }, (_, index) => ({
				id: `c${index}`,
				requirement: `Keep ${index}`,
				required: true,
			})),
		);
		const results = await Promise.allSettled([
			harness.session.delegateSubagent({
				callId: "left",
				role: "scout",
				question: "Inspect left",
				criteria: [{ id: "left", requirement: "Keep left", required: true }],
				scope: ["selector.ts"],
			}),
			harness.session.delegateSubagent({
				callId: "right",
				role: "scout",
				question: "Inspect right",
				criteria: [{ id: "right", requirement: "Keep right", required: true }],
				scope: ["selector.ts"],
			}),
		]);
		const admitted = results.filter((result) => result.status === "fulfilled");
		const rejected = results.filter((result) => result.status === "rejected");
		expect(admitted).toHaveLength(1);
		expect(rejected).toHaveLength(1);
		expect(rejected[0]).toMatchObject({ reason: { code: "limit" } });
		const ledgerIds =
			harness.session
				.getCriterionLedger()
				?.list()
				.map((row) => row.id) ?? [];
		expect(ledgerIds).toHaveLength(8);
		expect(harness.session.getSubagentStatus()).toHaveLength(1);
		const admittedId = admitted[0]?.status === "fulfilled" ? admitted[0].value.taskId : undefined;
		expect(harness.session.getSubagentStatus()[0]?.taskId).toBe(admittedId);
		expect(ledgerIds.includes("left") || ledgerIds.includes("right")).toBe(true);
		expect(ledgerIds.includes("left") && ledgerIds.includes("right")).toBe(false);
	});

	it("leaves no criterion after a failed capture", async () => {
		const cwd = workspace();
		const harness = await createHarness({
			cwd,
			subagents: { enabled: true },
			subagentRunner: reportingRunner,
			subagentCapture: async () => {
				throw new Error("capture failed");
			},
		});
		harnesses.push(harness);
		await expect(
			harness.session.delegateSubagent({
				callId: "missing-scope",
				role: "scout",
				question: "Inspect missing",
				criteria: [{ id: "both-blocks", requirement: "Keep both blocks", required: true }],
				scope: ["selector.ts"],
			}),
		).rejects.toThrow(/capture failed/);
		expect(harness.session.getCriterionLedger()?.list() ?? []).toEqual([]);
		expect(harness.session.getSubagentStatus()).toEqual([]);
	});

	it("restores the goal reminder across compaction and omits it after pause", async () => {
		const cwd = workspace();
		const sessionDir = mkdtempSync(join(tmpdir(), "knolo-subagent-sessions-"));
		const sessionManager = SessionManager.create(cwd, sessionDir);
		const first = await createHarness({
			cwd,
			sessionManager,
			subagents: { enabled: true },
			subagentRunner: reportingRunner,
			settings: { compaction: { keepRecentTokens: 1 } },
			extensionFactories: [
				(knolo) => {
					knolo.on("session_before_compact", async (event) => ({
						compaction: {
							summary: "Earlier work continued without the original objective.",
							firstKeptEntryId: event.preparation.firstKeptEntryId,
							tokensBefore: event.preparation.tokensBefore,
						},
					}));
				},
			],
		});
		harnesses.push(first);
		first.setResponses([fauxAssistantMessage("Working.")]);
		await first.session.prompt(OBJECTIVE);
		first.session.recordGoalCriteria([
			{ id: "both-blocks", requirement: "Keep both blocks", required: true },
			{ id: "split-unicode", requirement: "Keep every split", required: true },
		]);
		await first.session.compact();
		first.setResponses([fauxAssistantMessage("After first compaction.")]);
		await first.session.prompt("Continue after the first compaction.");
		await first.session.compact();

		const sessionFile = first.sessionManager.getSessionFile();
		first.cleanup();
		harnesses.pop();

		const resumed = await createHarness({
			cwd,
			sessionManager: SessionManager.open(sessionFile!, sessionDir),
			subagents: { enabled: true },
			subagentRunner: reportingRunner,
			settings: { compaction: { keepRecentTokens: 1 } },
		});
		harnesses.push(resumed);
		resumed.session.agent.state.messages = resumed.sessionManager.buildSessionContext().messages;

		let requestText = "";
		resumed.setResponses([
			(context) => {
				requestText = JSON.stringify(context.messages);
				return fauxAssistantMessage("Reminder checked.");
			},
		]);
		await resumed.session.prompt("Continue the current goal.");
		expect(requestText).toContain(OBJECTIVE);
		expect(requestText.match(/Current goal revision/g)?.length).toBe(1);

		resumed.session.pauseGoal();
		let pausedText = "";
		resumed.setResponses([
			(context) => {
				pausedText = JSON.stringify(context.messages);
				return fauxAssistantMessage("Paused.");
			},
		]);
		await resumed.session.prompt("Any other notes?");
		expect(pausedText).not.toContain("Current goal revision");
		expect(
			resumed.sessionManager
				.getEntries()
				.some((entry) => entry.type === "custom" && entry.customType === GOAL_ENTRY_TYPE),
		).toBe(true);
	});

	it("runs the worked scout, constraint, crash, and receipt scenario", async () => {
		const cwd = workspace();
		const sessionDir = mkdtempSync(join(tmpdir(), "knolo-subagent-work-"));
		const sessionManager = SessionManager.create(cwd, sessionDir);
		const first = await createHarness({
			cwd,
			sessionManager,
			subagents: { enabled: true },
			subagentRunner: reportingRunner,
			settings: { compaction: { keepRecentTokens: 1 } },
			extensionFactories: [
				(knolo) => {
					knolo.on("session_before_compact", async (event) => ({
						compaction: {
							summary: "Compacted without the later RPC constraint.",
							firstKeptEntryId: event.preparation.firstKeptEntryId,
							tokensBefore: event.preparation.tokensBefore,
						},
					}));
				},
			],
		});
		harnesses.push(first);
		first.setResponses([fauxAssistantMessage("Ready to scout.")]);
		await first.session.prompt(OBJECTIVE);
		first.session.recordGoalCriteria([
			{ id: "both-blocks", requirement: "Keep both blocks", required: true },
			{ id: "split-unicode", requirement: "Keep every split", required: true },
		]);

		const scoutA = await first.session.delegateSubagent({
			callId: "scout-a",
			role: "scout",
			question: "Inspect selector",
			criteria: [{ id: "both-blocks", requirement: "Keep both blocks", required: true }],
			scope: ["selector.ts"],
		});
		const scoutB = await first.session.delegateSubagent({
			callId: "scout-b",
			role: "scout",
			question: "Inspect framing",
			criteria: [{ id: "split-unicode", requirement: "Keep every split", required: true }],
			scope: ["jsonl.ts"],
		});
		expect(scoutA.taskId).not.toBe(scoutB.taskId);

		first.setResponses([fauxAssistantMessage("Noted the new constraint.")]);
		await first.session.prompt("Preserve the public RPC shape.");
		first.session.recordGoalCriteria([
			{ id: "both-blocks", requirement: "Keep both blocks", required: true },
			{ id: "split-unicode", requirement: "Keep every split", required: true },
			{ id: "wire-compat", requirement: "Preserve the public RPC shape", required: true },
		]);
		await first.session.compact();

		await new Promise((resolve) => setTimeout(resolve, 30));
		const sessionFile = first.sessionManager.getSessionFile();
		first.cleanup();
		harnesses.pop();

		const resumed = await createHarness({
			cwd,
			sessionManager: SessionManager.open(sessionFile!, sessionDir),
			subagents: { enabled: true },
			subagentRunner: reportingRunner,
		});
		harnesses.push(resumed);
		resumed.session.agent.state.messages = resumed.sessionManager.buildSessionContext().messages;
		let reminder = "";
		resumed.setResponses([
			(context) => {
				reminder = JSON.stringify(context.messages);
				return fauxAssistantMessage("Continuing after reopen.");
			},
		]);
		await resumed.session.prompt("Continue verification.");
		expect(reminder).toContain("wire-compat");

		const deliveries = resumed.sessionManager
			.getEntries()
			.filter((entry) => entry.type === "custom_message" && entry.customType === "knolo.subagent.delivery.v1");
		const resumedAgain = await createHarness({
			cwd,
			sessionManager: SessionManager.open(sessionFile!, sessionDir),
			subagents: { enabled: true },
			subagentRunner: reportingRunner,
		});
		harnesses.push(resumedAgain);
		const deliveriesAgain = resumedAgain.sessionManager
			.getEntries()
			.filter((entry) => entry.type === "custom_message" && entry.customType === "knolo.subagent.delivery.v1");
		expect(deliveriesAgain.length).toBe(deliveries.length);
	});

	it("restores evidence reads after reopen", async () => {
		const cwd = workspace();
		const sessionDir = mkdtempSync(join(tmpdir(), "knolo-subagent-evidence-"));
		const sessionManager = SessionManager.create(cwd, sessionDir);
		const readingRunner: ChildRunner = async (request) => {
			const read = readSnapshot(request.snapshot, "selector.ts");
			return {
				kind: "reported",
				report: {
					summary: "Read the selector.",
					findings: [
						{
							criterionId: "both-blocks",
							assessment: "unknown",
							observation: "Parent still needs to verify.",
							readIds: [read.readId],
						},
					],
					blockers: [],
				},
			};
		};
		const first = await createHarness({
			cwd,
			sessionManager,
			subagents: { enabled: true },
			subagentRunner: readingRunner,
		});
		harnesses.push(first);
		first.setResponses([fauxAssistantMessage("Ready to scout.")]);
		await first.session.prompt(OBJECTIVE);
		const handle = await first.session.delegateSubagent({
			callId: "evidence-scout",
			role: "scout",
			question: "Inspect selector",
			criteria: [{ id: "both-blocks", requirement: "Keep both blocks", required: true }],
			scope: ["selector.ts"],
		});
		const started = Date.now();
		while (first.session.getSubagentStatus().some((item) => item.state === "queued" || item.state === "running")) {
			if (Date.now() - started > 1_000) throw new Error("Child did not finish");
			await new Promise((resolve) => setTimeout(resolve, 10));
		}
		const sessionFile = first.sessionManager.getSessionFile();
		first.cleanup();
		harnesses.pop();

		const resumed = await createHarness({
			cwd,
			sessionManager: SessionManager.open(sessionFile!, sessionDir),
			subagents: { enabled: true },
			subagentRunner: readingRunner,
		});
		harnesses.push(resumed);
		const evidence = resumed.session.readSubagentEvidence(handle.taskId, "read_1");
		expect(evidence.text).toContain("return blocks[0]");
	});

	it("keeps a cancelled ready child cancelled after reopen", async () => {
		const cwd = workspace();
		const sessionDir = mkdtempSync(join(tmpdir(), "knolo-subagent-cancel-ready-"));
		const sessionManager = SessionManager.create(cwd, sessionDir);
		const first = await createHarness({
			cwd,
			sessionManager,
			subagents: { enabled: true, review: "off" },
			subagentRunner: reportingRunner,
		});
		harnesses.push(first);
		first.setResponses([fauxAssistantMessage("Ready to scout.")]);
		await first.session.prompt(OBJECTIVE);
		const handle = await first.session.delegateSubagent({
			callId: "cancel-ready",
			role: "scout",
			question: "Inspect selector",
			criteria: [{ id: "both-blocks", requirement: "Keep both blocks", required: true }],
			scope: ["selector.ts"],
		});
		const started = Date.now();
		while (first.session.getSubagentStatus().some((item) => item.state === "queued" || item.state === "running")) {
			if (Date.now() - started > 1_000) throw new Error("Child did not finish");
			await new Promise((resolve) => setTimeout(resolve, 10));
		}
		expect(first.session.getSubagentStatus()[0]?.state).toBe("ready");
		first.session.cancelSubagent(handle.taskId, handle.attempt);
		expect(first.session.getSubagentStatus()[0]?.state).toBe("cancelled");
		const sessionFile = first.sessionManager.getSessionFile();
		first.cleanup();
		harnesses.pop();

		const resumed = await createHarness({
			cwd,
			sessionManager: SessionManager.open(sessionFile!, sessionDir),
			subagents: { enabled: true, review: "off" },
			subagentRunner: reportingRunner,
		});
		harnesses.push(resumed);
		expect(resumed.session.getSubagentStatus()[0]?.state).toBe("cancelled");
		resumed.setResponses([fauxAssistantMessage("Continuing after cancel.")]);
		await resumed.session.prompt("Continue after the cancelled scout.");
		expect(resumed.session.getSubagentStatus()[0]?.state).not.toBe("ready");
		const deliveries = resumed.sessionManager
			.getEntries()
			.filter((entry) => entry.type === "custom_message" && entry.customType === "knolo.subagent.delivery.v1")
			.map((entry) => (entry.type === "custom_message" ? String(entry.content) : ""));
		expect(deliveries.some((text) => text.includes("ready:"))).toBe(false);
	});

	it("cancels managed children when the run deadline expires", async () => {
		const cwd = workspace();
		const hangingRunner: ChildRunner = async (request) => {
			await new Promise<void>((resolve) => {
				if (request.signal.aborted) {
					resolve();
					return;
				}
				request.signal.addEventListener("abort", () => resolve(), { once: true });
			});
			return { kind: "cancelled" };
		};
		const harness = await createHarness({
			cwd,
			subagents: { enabled: true, childTimeoutMs: 5_000, review: "off" },
			subagentRunner: hangingRunner,
			runLimits: { maxDurationMs: 80 },
		});
		harnesses.push(harness);
		harness.setResponses([
			fauxAssistantMessage(
				[
					fauxToolCall("delegate", {
						role: "scout",
						question: "Inspect selector",
						criteria: [{ id: "both-blocks", requirement: "Keep both blocks", required: true }],
						scope: ["selector.ts"],
					}),
				],
				{ stopReason: "toolUse" },
			),
			fauxAssistantMessage("Waiting on the scout."),
		]);
		const started = Date.now();
		await harness.session.prompt(OBJECTIVE);
		expect(Date.now() - started).toBeLessThan(2_000);
		expect(
			harness.session.getSubagentStatus().every((item) => item.state !== "running" && item.state !== "queued"),
		).toBe(true);
	});

	it("retries a transient provider failure once and delivers a later failure", async () => {
		const cwd = workspace();
		let attempts = 0;
		const flakyRunner: ChildRunner = async (request) => {
			attempts += 1;
			if (attempts === 1) return { kind: "failed", reason: "provider" };
			return reportingRunner(request);
		};
		const harness = await createHarness({
			cwd,
			subagents: { enabled: true, review: "off" },
			subagentRunner: flakyRunner,
		});
		harnesses.push(harness);
		harness.setResponses([
			fauxAssistantMessage(
				[
					fauxToolCall("delegate", {
						role: "scout",
						question: "Inspect selector",
						criteria: [{ id: "both-blocks", requirement: "Keep both blocks", required: true }],
						scope: ["selector.ts"],
					}),
				],
				{ stopReason: "toolUse" },
			),
			fauxAssistantMessage("Scout finished."),
			fauxAssistantMessage("Continuing after delivery."),
		]);
		await harness.session.prompt(OBJECTIVE);
		expect(attempts).toBe(2);
		expect(harness.session.getSubagentStatus()[0]?.attempt).toBe(2);
		expect(["ready", "delivered"]).toContain(harness.session.getSubagentStatus()[0]?.state);

		const failing = await createHarness({
			cwd,
			subagents: { enabled: true, review: "off" },
			subagentRunner: async () => ({ kind: "failed", reason: "provider" }),
		});
		harnesses.push(failing);
		failing.setResponses([
			fauxAssistantMessage(
				[
					fauxToolCall("delegate", {
						role: "scout",
						question: "Inspect selector",
						criteria: [{ id: "both-blocks", requirement: "Keep both blocks", required: true }],
						scope: ["selector.ts"],
					}),
				],
				{ stopReason: "toolUse" },
			),
			fauxAssistantMessage("Scout failed."),
			fauxAssistantMessage("Noted the failure."),
		]);
		await failing.session.prompt(OBJECTIVE);
		expect(failing.session.getSubagentStatus()[0]?.attempt).toBe(2);
		const deliveries = failing.sessionManager
			.getEntries()
			.filter((entry) => entry.type === "custom_message" && entry.customType === "knolo.subagent.delivery.v1");
		expect(deliveries.length).toBeGreaterThan(0);
		expect(String(deliveries[0] && "content" in deliveries[0] ? deliveries[0].content : "")).toMatch(
			/failed|provider/,
		);
	});

	it("waits for managed children to stop when abort is requested", async () => {
		const cwd = workspace();
		const hangingRunner: ChildRunner = async (request) => {
			await new Promise<void>((resolve) => {
				if (request.signal.aborted) {
					resolve();
					return;
				}
				request.signal.addEventListener("abort", () => resolve(), { once: true });
			});
			return { kind: "cancelled" };
		};
		const harness = await createHarness({
			cwd,
			subagents: { enabled: true, childTimeoutMs: 5_000, review: "off" },
			subagentRunner: hangingRunner,
		});
		harnesses.push(harness);
		harness.setResponses([
			fauxAssistantMessage(
				[
					fauxToolCall("delegate", {
						role: "scout",
						question: "Inspect selector",
						criteria: [{ id: "both-blocks", requirement: "Keep both blocks", required: true }],
						scope: ["selector.ts"],
					}),
				],
				{ stopReason: "toolUse" },
			),
			fauxAssistantMessage("Waiting on the scout."),
		]);
		const prompt = harness.session.prompt(OBJECTIVE);
		const started = Date.now();
		while (!harness.session.getSubagentStatus().some((item) => item.state === "running" || item.state === "queued")) {
			if (Date.now() - started > 1_000) throw new Error("Child did not start");
			await new Promise((resolve) => setTimeout(resolve, 10));
		}
		await harness.session.abort();
		expect(
			harness.session.getSubagentStatus().every((item) => item.state !== "running" && item.state !== "queued"),
		).toBe(true);
		await prompt.catch(() => undefined);
	});

	it("does not start a reviewer after abort", async () => {
		const cwd = workspace();
		const hangingRunner: ChildRunner = async (request) => {
			await new Promise<void>((resolve) => {
				if (request.signal.aborted) {
					resolve();
					return;
				}
				request.signal.addEventListener("abort", () => resolve(), { once: true });
			});
			return { kind: "cancelled" };
		};
		const harness = await createHarness({
			cwd,
			subagents: { enabled: true, childTimeoutMs: 5_000, review: "required" },
			subagentRunner: hangingRunner,
		});
		harnesses.push(harness);
		harness.session.recordGoalCriteria([{ id: "both-blocks", requirement: "Keep both blocks", required: true }]);
		harness.setResponses([
			fauxAssistantMessage(
				[
					fauxToolCall("delegate", {
						role: "scout",
						question: "Inspect selector",
						criteria: [{ id: "both-blocks", requirement: "Keep both blocks", required: true }],
						scope: ["selector.ts"],
					}),
				],
				{ stopReason: "toolUse" },
			),
			fauxAssistantMessage("Waiting on the scout."),
		]);
		const prompt = harness.session.prompt(OBJECTIVE);
		const started = Date.now();
		while (!harness.session.getSubagentStatus().some((item) => item.state === "running" || item.state === "queued")) {
			if (Date.now() - started > 1_000) throw new Error("Child did not start");
			await new Promise((resolve) => setTimeout(resolve, 10));
		}
		await harness.session.abort();
		await prompt.catch(() => undefined);
		expect(harness.session.getSubagentStatus().some((item) => item.role === "reviewer")).toBe(false);
		expect(
			harness.session.getSubagentStatus().every((item) => item.state !== "running" && item.state !== "queued"),
		).toBe(true);
	});

	it("does not retry a restored provider failure that already used its retry", async () => {
		const cwd = workspace();
		const sessionDir = mkdtempSync(join(tmpdir(), "knolo-subagent-retry-reopen-"));
		const sessionManager = SessionManager.create(cwd, sessionDir);
		let attempts = 0;
		const failingRunner: ChildRunner = async () => {
			attempts += 1;
			return { kind: "failed", reason: "provider" };
		};
		const first = await createHarness({
			cwd,
			sessionManager,
			subagents: { enabled: true, review: "off" },
			subagentRunner: failingRunner,
		});
		harnesses.push(first);
		first.setResponses([
			fauxAssistantMessage(
				[
					fauxToolCall("delegate", {
						role: "scout",
						question: "Inspect selector",
						criteria: [{ id: "both-blocks", requirement: "Keep both blocks", required: true }],
						scope: ["selector.ts"],
					}),
				],
				{ stopReason: "toolUse" },
			),
			fauxAssistantMessage("Scout failed."),
			fauxAssistantMessage("Noted the failure."),
		]);
		await first.session.prompt(OBJECTIVE);
		expect(attempts).toBe(2);
		const taskId = first.session.getSubagentStatus()[0]?.taskId;
		const saved = [...first.sessionManager.getEntries()]
			.reverse()
			.find((entry) => entry.type === "custom" && entry.customType === "knolo.criterion.v1");
		expect(saved && saved.type === "custom" ? saved.data : undefined).toEqual(
			expect.objectContaining({
				providerRetries: expect.objectContaining({ [taskId!]: 1 }),
			}),
		);
		const sessionFile = first.sessionManager.getSessionFile();
		first.cleanup();
		harnesses.pop();

		const resumed = await createHarness({
			cwd,
			sessionManager: SessionManager.open(sessionFile!, sessionDir),
			subagents: { enabled: true, review: "off" },
			subagentRunner: failingRunner,
		});
		harnesses.push(resumed);
		resumed.setResponses([fauxAssistantMessage("Continuing after reopen.")]);
		await resumed.session.prompt("Continue after the failed scout.");
		expect(attempts).toBe(2);
	});

	it("refuses to restore a competing subagent journal writer", async () => {
		const cwd = workspace();
		const sessionDir = mkdtempSync(join(tmpdir(), "knolo-subagent-writer-"));
		const sessionManager = SessionManager.create(cwd, sessionDir);
		const first = await createHarness({
			cwd,
			sessionManager,
			subagents: { enabled: true },
			subagentRunner: reportingRunner,
		});
		harnesses.push(first);
		first.setResponses([fauxAssistantMessage("Ready to scout.")]);
		await first.session.prompt(OBJECTIVE);
		first.sessionManager.appendCustomEntry("knolo.subagent.v1", {
			kind: "attempt",
			assignment: {
				taskId: "foreign-task",
				attempt: 1,
				parentSessionId: first.sessionManager.getSessionId(),
				anchorEntryId: "foreign-call",
				goalRevision: 1,
				snapshotId: "snap-foreign",
				role: "scout",
				question: "Inspect selector",
				criteria: [{ id: "both-blocks", requirement: "Keep both blocks", required: true }],
				scope: ["selector.ts"],
				deadlineMs: 120000,
				maxTurns: 6,
			},
			callId: "foreign-call",
			state: "running",
			writerId: "other-writer",
			revision: 1,
		});
		const sessionFile = first.sessionManager.getSessionFile();
		first.cleanup();
		harnesses.pop();

		await expect(
			createHarness({
				cwd,
				sessionManager: SessionManager.open(sessionFile!, sessionDir),
				subagents: { enabled: true },
				subagentRunner: reportingRunner,
			}),
		).rejects.toThrow(/Competing subagent journal writer/);
	});
});
