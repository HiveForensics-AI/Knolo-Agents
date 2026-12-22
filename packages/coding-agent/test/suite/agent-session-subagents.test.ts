import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fauxAssistantMessage } from "@knolo/ai";
import { afterEach, describe, expect, it } from "vitest";
import { GOAL_ENTRY_TYPE } from "../../src/core/goal-state.ts";
import { SessionManager } from "../../src/core/session-manager.ts";
import type { ChildRunner } from "../../src/core/subagents/child.ts";
import { readSnapshot } from "../../src/core/subagents/snapshot.ts";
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
		expect(harness.session.canCompleteManagedWork()).toBe(false);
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
});
