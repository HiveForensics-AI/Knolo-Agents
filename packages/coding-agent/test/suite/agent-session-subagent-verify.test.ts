import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fauxAssistantMessage } from "@knolo/ai";
import { afterEach, describe, expect, it } from "vitest";
import { SessionManager } from "../../src/core/session-manager.ts";
import type { ChildRunner } from "../../src/core/subagents/child.ts";
import { readSnapshot } from "../../src/core/subagents/snapshot.ts";
import { createHarness, type Harness } from "./harness.ts";

function workspace(contents = "return blocks[0]\n"): string {
	const root = mkdtempSync(join(tmpdir(), "knolo-subagent-verify-"));
	writeFileSync(join(root, "selector.ts"), contents);
	return root;
}

const claimingRunner: ChildRunner = async (request) => ({
	kind: "reported",
	report: {
		summary: "Tests passed.",
		findings: request.assignment.criteria.map((criterion) => ({
			criterionId: criterion.id,
			assessment: "supports" as const,
			observation: "The child says the tests passed.",
			readIds: [],
		})),
		blockers: [],
	},
});

describe("managed verification and repair limits", () => {
	const harnesses: Harness[] = [];

	afterEach(() => {
		while (harnesses.length > 0) harnesses.pop()?.cleanup();
	});

	it("does not let a child claim mark a criterion passed", async () => {
		const cwd = workspace();
		const harness = await createHarness({
			cwd,
			subagents: { enabled: true },
			subagentRunner: claimingRunner,
		});
		harnesses.push(harness);
		harness.setResponses([fauxAssistantMessage("Ready.")]);
		await harness.session.prompt("Keep both text blocks.");
		await harness.session.delegateSubagent({
			callId: "claim-scout",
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
		harness.session.collectReadyReports();
		expect(harness.session.getCriterionLedger()?.list()[0]?.status).toBe("open");
		expect(await harness.session.canCompleteManagedWork()).toBe(false);
		await expect(harness.session.completeGoal()).rejects.toThrow(/cannot complete/);
	});

	it("does not complete waived work while a required child is still pending", async () => {
		const cwd = workspace();
		const slowRunner: ChildRunner = async (request) => {
			await new Promise((resolve) => setTimeout(resolve, 400));
			return claimingRunner(request);
		};
		const harness = await createHarness({
			cwd,
			subagents: { enabled: true, review: "off" },
			subagentRunner: slowRunner,
		});
		harnesses.push(harness);
		harness.setResponses([fauxAssistantMessage("Ready.")]);
		await harness.session.prompt("Keep both text blocks.");
		await harness.session.delegateSubagent({
			callId: "pending-scout",
			role: "scout",
			question: "Inspect selector",
			criteria: [{ id: "both-blocks", requirement: "Keep both blocks", required: true }],
			scope: ["selector.ts"],
		});
		const started = Date.now();
		while (!harness.session.getSubagentStatus().some((item) => item.state === "queued" || item.state === "running")) {
			if (Date.now() - started > 1_000) throw new Error("Child did not start");
			await new Promise((resolve) => setTimeout(resolve, 10));
		}
		harness.session.waiveCriterion("both-blocks");
		expect(await harness.session.canCompleteManagedWork()).toBe(false);
		await expect(harness.session.completeGoal()).rejects.toThrow(/cannot complete/);
		const finished = Date.now();
		while (harness.session.getSubagentStatus().some((item) => item.state === "queued" || item.state === "running")) {
			if (Date.now() - finished > 2_000) throw new Error("Child did not finish");
			await new Promise((resolve) => setTimeout(resolve, 10));
		}
		harness.session.collectReadyReports();
		expect(await harness.session.canCompleteManagedWork()).toBe(true);
	});

	it("does not complete after criteria are cleared while a required child is still pending", async () => {
		const cwd = workspace();
		const slowRunner: ChildRunner = async (request) => {
			await new Promise((resolve) => setTimeout(resolve, 400));
			return claimingRunner(request);
		};
		const harness = await createHarness({
			cwd,
			subagents: { enabled: true, review: "off" },
			subagentRunner: slowRunner,
		});
		harnesses.push(harness);
		harness.setResponses([fauxAssistantMessage("Ready.")]);
		await harness.session.prompt("Keep both text blocks.");
		await harness.session.delegateSubagent({
			callId: "cleared-scout",
			role: "scout",
			question: "Inspect selector",
			criteria: [{ id: "both-blocks", requirement: "Keep both blocks", required: true }],
			scope: ["selector.ts"],
		});
		const started = Date.now();
		while (!harness.session.getSubagentStatus().some((item) => item.state === "queued" || item.state === "running")) {
			if (Date.now() - started > 1_000) throw new Error("Child did not start");
			await new Promise((resolve) => setTimeout(resolve, 10));
		}
		harness.session.recordGoalCriteria([]);
		expect(await harness.session.canCompleteManagedWork()).toBe(false);
		await expect(harness.session.completeGoal()).rejects.toThrow(/cannot complete/);
		const finished = Date.now();
		while (harness.session.getSubagentStatus().some((item) => item.state === "queued" || item.state === "running")) {
			if (Date.now() - finished > 2_000) throw new Error("Child did not finish");
			await new Promise((resolve) => setTimeout(resolve, 10));
		}
		harness.session.collectReadyReports();
		expect(await harness.session.canCompleteManagedWork()).toBe(true);
	});

	it("records a parent check, rejects a seeded defect, and accepts a clean fix", async () => {
		const cwd = workspace("return blocks[0]\n");
		const harness = await createHarness({
			cwd,
			subagents: { enabled: true, review: "off" },
			subagentRunner: claimingRunner,
		});
		harnesses.push(harness);
		harness.session.recordGoalCriteria([{ id: "both-blocks", requirement: "Keep both blocks", required: true }]);
		harness.session.registerCriterionCheck("both-blocks", "grep -q 'blocks.join' selector.ts");
		const failed = await harness.session.runCriterionCheck("both-blocks");
		expect(failed.status).toBe("failed");
		expect(await harness.session.canCompleteManagedWork()).toBe(false);

		writeFileSync(join(cwd, "selector.ts"), "return blocks.join('')\n");
		const passed = await harness.session.runCriterionCheck("both-blocks");
		expect(passed.status).toBe("passed");
		expect(await harness.session.canCompleteManagedWork()).toBe(true);
		await harness.session.completeGoal();
	});

	it("invalidates previous evidence when a trusted check is replaced", async () => {
		const cwd = workspace("return blocks.join('')\n");
		const harness = await createHarness({
			cwd,
			subagents: { enabled: true, review: "off" },
			subagentRunner: claimingRunner,
		});
		harnesses.push(harness);
		harness.session.recordGoalCriteria([{ id: "both-blocks", requirement: "Keep both blocks", required: true }]);
		harness.session.registerTrustedCheck("both-blocks", {
			id: "both-blocks-check",
			version: "1",
			command: "true",
			paths: ["*"],
		});
		expect((await harness.session.runCriterionCheck("both-blocks")).checkVerdict).toBe("pass");
		expect((await harness.session.getVerificationStatus()).canClose).toBe(true);
		harness.session.registerTrustedCheck("both-blocks", {
			id: "both-blocks-check",
			version: "1",
			command: "true",
			paths: ["*"],
		});
		expect((await harness.session.getVerificationStatus()).canClose).toBe(true);
		harness.session.registerTrustedCheck("both-blocks", {
			id: "both-blocks-check",
			version: "2",
			command: "false",
			paths: ["*"],
		});
		const status = await harness.session.getVerificationStatus();
		expect(status.canClose).toBe(false);
		expect(status.state).not.toBe("verified");
		expect(harness.session.getCriterionLedger()?.list()[0]?.checkVerdict).not.toBe("pass");
		expect((await harness.session.runCriterionCheck("both-blocks")).checkVerdict).toBe("fail");
	});

	it("rejects a check result after the verifier is replaced during execution", async () => {
		const cwd = workspace("return blocks.join('')\n");
		const harness = await createHarness({
			cwd,
			subagents: { enabled: true, review: "off" },
			subagentRunner: claimingRunner,
		});
		harnesses.push(harness);
		harness.session.recordGoalCriteria([{ id: "both-blocks", requirement: "Keep both blocks", required: true }]);
		harness.session.registerTrustedCheck("both-blocks", {
			id: "both-blocks-check",
			version: "1",
			command: "sleep 1; true",
			paths: ["*"],
		});
		const running = harness.session.runCriterionCheck("both-blocks");
		await new Promise((resolve) => setTimeout(resolve, 150));
		harness.session.registerTrustedCheck("both-blocks", {
			id: "both-blocks-check",
			version: "2",
			command: "false",
			paths: ["*"],
		});
		await running;
		const status = await harness.session.getVerificationStatus();
		expect(status.canClose).toBe(false);
		expect(status.state).not.toBe("verified");
		expect(harness.session.getCriterionLedger()?.list()[0]?.checkVerdict).not.toBe("pass");
		expect((await harness.session.runCriterionCheck("both-blocks")).checkVerdict).toBe("fail");
	});

	it("refuses completion after the workspace changes", async () => {
		const cwd = workspace("return blocks.join('')\n");
		const harness = await createHarness({
			cwd,
			subagents: { enabled: true, review: "off" },
			subagentRunner: claimingRunner,
		});
		harnesses.push(harness);
		harness.session.recordGoalCriteria([{ id: "both-blocks", requirement: "Keep both blocks", required: true }]);
		await harness.session.runCriterionCheck("both-blocks", "grep -q 'blocks.join' selector.ts");
		expect(await harness.session.canCompleteManagedWork()).toBe(true);
		writeFileSync(join(cwd, "selector.ts"), "return blocks[0]\n");
		await expect(harness.session.completeGoal()).rejects.toThrow(/cannot complete/);
		expect(harness.session.getCriterionLedger()?.list()[0]?.status).toBe("open");
	});

	it("invalidates stale evidence after the workspace changes", async () => {
		const cwd = workspace("return blocks.join('')\n");
		const harness = await createHarness({
			cwd,
			subagents: { enabled: true, review: "off" },
			subagentRunner: claimingRunner,
		});
		harnesses.push(harness);
		harness.session.recordGoalCriteria([{ id: "both-blocks", requirement: "Keep both blocks", required: true }]);
		await harness.session.runCriterionCheck("both-blocks", "grep -q 'blocks.join' selector.ts");
		expect(harness.session.getCriterionLedger()?.list()[0]?.status).toBe("passed");
		writeFileSync(join(cwd, "selector.ts"), "return blocks[0]\n");
		harness.setResponses([fauxAssistantMessage("Recheck after the edit.")]);
		await harness.session.prompt("The selector changed.");
		expect(harness.session.getCriterionLedger()?.list()[0]?.status).toBe("open");
		expect(await harness.session.canCompleteManagedWork()).toBe(false);
	});

	it("reruns a restored parent check after reopen and a workspace change", async () => {
		const cwd = workspace("return blocks.join('')\n");
		const sessionDir = mkdtempSync(join(tmpdir(), "knolo-subagent-check-reopen-"));
		const sessionManager = SessionManager.create(cwd, sessionDir);
		const first = await createHarness({
			cwd,
			sessionManager,
			subagents: { enabled: true, review: "off" },
			subagentRunner: claimingRunner,
		});
		harnesses.push(first);
		first.session.recordGoalCriteria([{ id: "both-blocks", requirement: "Keep both blocks", required: true }]);
		first.setResponses([fauxAssistantMessage("Checking the selector.")]);
		await first.session.prompt("Keep both text blocks.");
		first.session.registerCriterionCheck("both-blocks", "grep -q 'blocks.join' selector.ts");
		await first.session.runCriterionCheck("both-blocks");
		expect(first.session.getCriterionLedger()?.list()[0]?.status).toBe("passed");
		const sessionFile = first.sessionManager.getSessionFile();
		first.cleanup();
		harnesses.pop();

		writeFileSync(join(cwd, "selector.ts"), "return blocks[0]\n");
		const resumed = await createHarness({
			cwd,
			sessionManager: SessionManager.open(sessionFile!, sessionDir),
			subagents: { enabled: true, review: "off" },
			subagentRunner: claimingRunner,
		});
		harnesses.push(resumed);
		expect(await resumed.session.getVerificationStatus()).toEqual(
			expect.objectContaining({
				state: "blocked",
				canClose: false,
			}),
		);
		resumed.session.registerCriterionCheck("both-blocks", "grep -q 'blocks.join' selector.ts");
		resumed.setResponses([fauxAssistantMessage("Rechecking after reopen.")]);
		await resumed.session.prompt("The selector changed.");
		expect(resumed.session.getCriterionLedger()?.list()[0]?.status).toBe("failed");
		expect(await resumed.session.canCompleteManagedWork()).toBe(false);
	});

	it("marks a missing verifier unknown and stops after the second unchanged failure", async () => {
		const cwd = workspace();
		const harness = await createHarness({
			cwd,
			subagents: { enabled: true, review: "off" },
			subagentRunner: claimingRunner,
		});
		harnesses.push(harness);
		harness.session.recordGoalCriteria([{ id: "wire-compat", requirement: "Keep RPC framing", required: true }]);
		const missing = await harness.session.runCriterionCheck("wire-compat");
		expect(missing.status).toBe("unknown");
		expect(missing.nextAction).toMatch(/unavailable/);
		expect(await harness.session.canCompleteManagedWork()).toBe(false);

		harness.session.registerCriterionCheck("wire-compat", "exit 1");
		await harness.session.runCriterionCheck("wire-compat");
		const stopped = await harness.session.runCriterionCheck("wire-compat");
		expect(stopped.nextAction).toBe("stop-repair");
		expect(await harness.session.canCompleteManagedWork()).toBe(false);
	});

	it("starts a fresh reviewer without the implementer rationale and records an evidenced objection", async () => {
		const cwd = workspace("return blocks[0]\n");
		const reviewer: ChildRunner = async (request) => {
			expect(request.assignment.role).toBe("reviewer");
			expect(request.assignment.question).toContain("Do not use the implementer's rationale.");
			expect(request.assignment.question).not.toContain("I already fixed");
			const read = readSnapshot(request.snapshot, "selector.ts");
			return {
				kind: "reported",
				report: {
					summary: "The selector still returns the first block.",
					findings: request.assignment.criteria.map((criterion) => ({
						criterionId: criterion.id,
						assessment: "contradicts" as const,
						observation: "selector.ts returns blocks[0].",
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
		harness.setResponses([
			fauxAssistantMessage("I already fixed the selector."),
			fauxAssistantMessage("Review recorded."),
			fauxAssistantMessage("Still blocked."),
		]);
		await harness.session.prompt("Keep both text blocks.");
		expect(harness.session.getSubagentStatus().some((item) => item.role === "reviewer")).toBe(true);
		expect(harness.session.getCriterionLedger()?.list()[0]?.status).toBe("failed");
		expect(harness.session.getCriterionLedger()?.list()[0]?.repairCycles).toBe(1);
		expect(await harness.session.canCompleteManagedWork()).toBe(false);
	});

	it("does not start another reviewer after reopen of an applied review", async () => {
		const cwd = workspace("return blocks[0]\n");
		const sessionDir = mkdtempSync(join(tmpdir(), "knolo-subagent-review-reopen-"));
		const sessionManager = SessionManager.create(cwd, sessionDir);
		const reviewer: ChildRunner = async (request) => {
			const read = readSnapshot(request.snapshot, "selector.ts");
			return {
				kind: "reported",
				report: {
					summary: "The selector still returns the first block.",
					findings: request.assignment.criteria.map((criterion) => ({
						criterionId: criterion.id,
						assessment: "contradicts" as const,
						observation: "selector.ts returns blocks[0].",
						readIds: [read.readId],
					})),
					blockers: [],
				},
			};
		};
		const first = await createHarness({
			cwd,
			sessionManager,
			subagents: { enabled: true, review: "required" },
			subagentRunner: reviewer,
		});
		harnesses.push(first);
		first.session.recordGoalCriteria([{ id: "both-blocks", requirement: "Keep both blocks", required: true }]);
		first.setResponses([
			fauxAssistantMessage("I already fixed the selector."),
			fauxAssistantMessage("Review recorded."),
			fauxAssistantMessage("Still blocked."),
		]);
		await first.session.prompt("Keep both text blocks.");
		const reviewers = first.session.getSubagentStatus().filter((item) => item.role === "reviewer");
		expect(reviewers).toHaveLength(1);
		const sessionFile = first.sessionManager.getSessionFile();
		first.cleanup();
		harnesses.pop();

		const resumed = await createHarness({
			cwd,
			sessionManager: SessionManager.open(sessionFile!, sessionDir),
			subagents: { enabled: true, review: "required" },
			subagentRunner: reviewer,
		});
		harnesses.push(resumed);
		resumed.setResponses([fauxAssistantMessage("Continuing after reopen.")]);
		await resumed.session.prompt("Continue verification.");
		expect(resumed.session.getSubagentStatus().filter((item) => item.role === "reviewer")).toHaveLength(1);
		expect(resumed.session.getCriterionLedger()?.list()[0]?.repairCycles).toBe(1);
	});

	it("does not accept a reviewer pass after the workspace changes", async () => {
		const cwd = workspace("return blocks.join('')\n");
		let started = false;
		const reviewer: ChildRunner = async (request) => {
			started = true;
			await new Promise((resolve) => setTimeout(resolve, 80));
			const read = readSnapshot(request.snapshot, "selector.ts");
			return {
				kind: "reported",
				report: {
					summary: "Selector keeps both blocks.",
					findings: request.assignment.criteria.map((criterion) => ({
						criterionId: criterion.id,
						assessment: "supports" as const,
						observation: "selector.ts joins both blocks.",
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
		harness.setResponses([
			fauxAssistantMessage("Reviewing."),
			fauxAssistantMessage("Review recorded."),
			fauxAssistantMessage("Still working."),
		]);
		const prompt = harness.session.prompt("Keep both text blocks.");
		const waitStart = Date.now();
		while (!started) {
			if (Date.now() - waitStart > 2_000) throw new Error("Reviewer did not start");
			await new Promise((resolve) => setTimeout(resolve, 10));
		}
		writeFileSync(join(cwd, "selector.ts"), "return blocks[0]\n");
		await prompt;
		expect(harness.session.getCriterionLedger()?.list()[0]?.status).not.toBe("passed");
		expect(await harness.session.canCompleteManagedWork()).toBe(false);
	});

	it("starts another required review after the workspace digest changes", async () => {
		const cwd = workspace("return blocks.join('')\n");
		let reviews = 0;
		const reviewer: ChildRunner = async (request) => {
			reviews += 1;
			const read = readSnapshot(request.snapshot, "selector.ts");
			const contents = request.snapshot.files.get("selector.ts")?.bytes.toString("utf8") ?? "";
			const supports = contents.includes("blocks.join");
			return {
				kind: "reported",
				report: {
					summary: supports ? "Selector keeps both blocks." : "Selector returns the first block.",
					findings: request.assignment.criteria.map((criterion) => ({
						criterionId: criterion.id,
						assessment: supports ? ("supports" as const) : ("contradicts" as const),
						observation: supports ? "selector.ts joins both blocks." : "selector.ts returns blocks[0].",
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
		harness.session.registerCriterionCheck("both-blocks", "grep -q 'blocks.join' selector.ts");
		harness.setResponses([
			fauxAssistantMessage("Reviewing the clean selector."),
			fauxAssistantMessage("Review recorded."),
			fauxAssistantMessage("Ready."),
		]);
		await harness.session.prompt("Keep both text blocks.");
		expect(reviews).toBe(1);
		writeFileSync(join(cwd, "selector.ts"), "return blocks[0]\n");
		harness.session.registerCriterionCheck("both-blocks", "true");
		harness.setResponses([
			fauxAssistantMessage("The selector changed."),
			fauxAssistantMessage("Reviewing again."),
			fauxAssistantMessage("Still blocked."),
		]);
		await harness.session.prompt("The selector changed.");
		expect(reviews).toBeGreaterThan(1);
		expect(await harness.session.canCompleteManagedWork()).toBe(false);
	});

	it("starts another required review after a digest change even without registered checks", async () => {
		const cwd = workspace("return blocks.join('')\n");
		let reviews = 0;
		const reviewer: ChildRunner = async (request) => {
			reviews += 1;
			const read = readSnapshot(request.snapshot, "selector.ts");
			const contents = request.snapshot.files.get("selector.ts")?.bytes.toString("utf8") ?? "";
			const supports = contents.includes("blocks.join");
			return {
				kind: "reported",
				report: {
					summary: supports ? "Selector keeps both blocks." : "Selector returns the first block.",
					findings: request.assignment.criteria.map((criterion) => ({
						criterionId: criterion.id,
						assessment: supports ? ("supports" as const) : ("contradicts" as const),
						observation: supports ? "selector.ts joins both blocks." : "selector.ts returns blocks[0].",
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
		harness.setResponses([
			fauxAssistantMessage("Reviewing the clean selector."),
			fauxAssistantMessage("Review recorded."),
			fauxAssistantMessage("Ready."),
		]);
		await harness.session.prompt("Keep both text blocks.");
		expect(reviews).toBe(1);
		expect(harness.session.getCriterionLedger()?.list()[0]?.status).toBe("passed");
		writeFileSync(join(cwd, "selector.ts"), "return blocks[0]\n");
		harness.setResponses([
			fauxAssistantMessage("The selector changed."),
			fauxAssistantMessage("Reviewing again."),
			fauxAssistantMessage("Still blocked."),
		]);
		await harness.session.prompt("The selector changed.");
		expect(reviews).toBeGreaterThan(1);
		expect(await harness.session.canCompleteManagedWork()).toBe(false);
	});

	it("keeps an on-risk reviewer objection after a later passing check", async () => {
		const cwd = workspace("return blocks[0]\n");
		const reviewer: ChildRunner = async (request) => {
			const read = readSnapshot(request.snapshot, "selector.ts");
			return {
				kind: "reported",
				report: {
					summary: "The selector still returns the first block.",
					findings: request.assignment.criteria.map((criterion) => ({
						criterionId: criterion.id,
						assessment: "contradicts" as const,
						observation: "selector.ts returns blocks[0].",
						readIds: [read.readId],
					})),
					blockers: [],
				},
			};
		};
		const harness = await createHarness({
			cwd,
			subagents: { enabled: true, review: "on-risk" },
			subagentRunner: reviewer,
		});
		harnesses.push(harness);
		harness.session.recordGoalCriteria([{ id: "both-blocks", requirement: "Keep both blocks", required: true }]);
		harness.session.registerCriterionCheck("both-blocks", "exit 1");
		await harness.session.runCriterionCheck("both-blocks");
		harness.setResponses([
			fauxAssistantMessage("Checking the selector."),
			fauxAssistantMessage("Review recorded."),
			fauxAssistantMessage("Still blocked."),
		]);
		await harness.session.prompt("Keep both text blocks.");
		expect(harness.session.getCriterionLedger()?.list()[0]?.reviewVerdict).toBe("fail");
		harness.session.registerCriterionCheck("both-blocks", "exit 0");
		const passed = await harness.session.runCriterionCheck("both-blocks");
		expect(passed.checkVerdict).toBe("pass");
		expect(harness.session.getCriterionLedger()?.list()[0]?.reviewVerdict).toBe("fail");
		expect(await harness.session.canCompleteManagedWork()).toBe(false);
	});

	it("rejects a whole-workspace review after a file is added during review", async () => {
		const cwd = workspace("return blocks.join('')\n");
		const reviewer: ChildRunner = async (request) => {
			writeFileSync(join(cwd, "extra.ts"), "added during review\n");
			const read = readSnapshot(request.snapshot, "selector.ts");
			return {
				kind: "reported",
				report: {
					summary: "The selector joins both blocks.",
					findings: request.assignment.criteria.map((criterion) => ({
						criterionId: criterion.id,
						assessment: "supports" as const,
						observation: "selector.ts joins both blocks.",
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
		harness.setResponses([
			fauxAssistantMessage("Reviewing the selector."),
			fauxAssistantMessage("Review recorded."),
			fauxAssistantMessage("Still blocked."),
		]);
		await harness.session.prompt("Keep both text blocks.");
		expect(harness.session.getCriterionLedger()?.list()[0]?.status).not.toBe("passed");
		expect(await harness.session.canCompleteManagedWork()).toBe(false);
	});

	it("requests a fresh review after a new required criterion is added", async () => {
		const cwd = workspace("return blocks.join('')\n");
		writeFileSync(join(cwd, "lockfile"), "ok\n");
		let reviews = 0;
		const reviewer: ChildRunner = async (request) => {
			reviews += 1;
			const read = readSnapshot(request.snapshot, "selector.ts");
			return {
				kind: "reported",
				report: {
					summary: "Reviewed the current criteria.",
					findings: request.assignment.criteria.map((criterion) => ({
						criterionId: criterion.id,
						assessment: "supports" as const,
						observation: `${criterion.id} holds.`,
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
		harness.session.registerCriterionCheck("both-blocks", "grep -q 'blocks.join' selector.ts");
		harness.setResponses([
			fauxAssistantMessage("Reviewing the first criterion."),
			fauxAssistantMessage("Review recorded."),
			fauxAssistantMessage("Ready."),
		]);
		await harness.session.prompt("Keep both text blocks.");
		expect(reviews).toBe(1);
		expect(await harness.session.canCompleteManagedWork()).toBe(true);

		harness.session.recordGoalCriteria([
			{ id: "both-blocks", requirement: "Keep both blocks", required: true },
			{ id: "lockfile", requirement: "Keep the lockfile", required: true },
		]);
		expect(
			harness.session
				.getCriterionLedger()
				?.list()
				.find((row) => row.id === "both-blocks")?.reviewVerdict,
		).toBe("pass");
		harness.session.registerCriterionCheck("lockfile", "test -f lockfile");
		const passed = await harness.session.runCriterionCheck("lockfile");
		expect(passed.checkVerdict).toBe("pass");
		expect(await harness.session.canCompleteManagedWork()).toBe(false);

		harness.setResponses([
			fauxAssistantMessage("Reviewing the added criterion."),
			fauxAssistantMessage("Review recorded."),
			fauxAssistantMessage("Ready."),
		]);
		await harness.session.prompt("Also keep the lockfile.");
		expect(reviews).toBeGreaterThan(1);
		expect(
			harness.session
				.getCriterionLedger()
				?.list()
				.find((row) => row.id === "lockfile")?.reviewVerdict,
		).toBe("pass");
		expect(await harness.session.canCompleteManagedWork()).toBe(true);
	});

	it("refuses completion when a whole-workspace index is incomplete", async () => {
		const cwd = mkdtempSync(join(tmpdir(), "knolo-file-budget-"));
		writeFileSync(join(cwd, "selector.ts"), "return blocks.join('')\n");
		for (let index = 0; index <= 50_000; index += 1) {
			writeFileSync(join(cwd, `file-${String(index).padStart(5, "0")}.txt`), "a");
		}
		const harness = await createHarness({
			cwd,
			subagents: { enabled: true, review: "off" },
			subagentRunner: claimingRunner,
		});
		harnesses.push(harness);
		harness.session.recordGoalCriteria([{ id: "both-blocks", requirement: "Keep both blocks", required: true }]);
		harness.session.registerTrustedCheck("both-blocks", {
			id: "both-blocks-check",
			version: "1",
			command: "grep -q 'blocks.join' selector.ts",
			paths: ["selector.ts"],
		});
		expect((await harness.session.runCriterionCheck("both-blocks")).checkVerdict).not.toBe("pass");
		expect((await harness.session.getVerificationStatus()).canClose).toBe(false);
		writeFileSync(join(cwd, "file-50000.txt"), "changed");
		const status = await harness.session.getVerificationStatus();
		expect(status.canClose).toBe(false);
		expect(status.state).not.toBe("verified");
	}, 120_000);

	it("refuses incremental completion when declared inputs become incomplete", async () => {
		const cwd = mkdtempSync(join(tmpdir(), "knolo-declared-budget-"));
		mkdirSync(join(cwd, "src"), { recursive: true });
		writeFileSync(join(cwd, "src", "selector.ts"), "return blocks.join('')\n");
		for (let index = 0; index < 49_999; index += 1) {
			writeFileSync(join(cwd, `a-${String(index).padStart(5, "0")}.txt`), "a");
		}
		const harness = await createHarness({
			cwd,
			subagents: { enabled: true, review: "off", verification: "incremental" },
			subagentRunner: claimingRunner,
		});
		harnesses.push(harness);
		harness.session.recordGoalCriteria([{ id: "both-blocks", requirement: "Keep both blocks", required: true }]);
		harness.session.registerTrustedCheck("both-blocks", {
			id: "both-blocks-check",
			version: "1",
			command: "grep -q 'blocks.join' src/selector.ts",
			paths: ["src/**"],
		});
		expect((await harness.session.runCriterionCheck("both-blocks")).checkVerdict).toBe("pass");
		expect((await harness.session.getVerificationStatus()).canClose).toBe(true);
		writeFileSync(join(cwd, "src", "zzz.ts"), "export {}\n");
		const status = await harness.session.getVerificationStatus();
		expect(status.canClose).toBe(false);
		expect(status.state).not.toBe("verified");
	}, 120_000);

	it("invalidates a whole-workspace check after review pass and a later edit", async () => {
		const cwd = workspace("return blocks.join('')\n");
		const reviewer: ChildRunner = async (request) => {
			const read = readSnapshot(request.snapshot, "selector.ts");
			return {
				kind: "reported",
				report: {
					summary: "Selector keeps both blocks.",
					findings: request.assignment.criteria.map((criterion) => ({
						criterionId: criterion.id,
						assessment: "supports" as const,
						observation: "selector.ts joins both blocks.",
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
		harness.session.registerCriterionCheck("both-blocks", "grep -q 'blocks.join' selector.ts");
		expect((await harness.session.runCriterionCheck("both-blocks")).checkVerdict).toBe("pass");
		harness.setResponses([
			fauxAssistantMessage("Reviewing the selector."),
			fauxAssistantMessage("Review recorded."),
			fauxAssistantMessage("Ready."),
		]);
		await harness.session.prompt("Keep both text blocks.");
		const passed = harness.session.getCriterionLedger()?.list()[0];
		expect(passed?.reviewVerdict).toBe("pass");
		expect(passed?.checkVerdict).toBe("pass");
		expect(passed?.snapshotDigest).toBe(passed?.reviewDigest);
		expect((await harness.session.getVerificationStatus()).canClose).toBe(true);
		writeFileSync(join(cwd, "selector.ts"), "return blocks[0]\n");
		const status = await harness.session.getVerificationStatus();
		expect(status.canClose).toBe(false);
		expect(status.state).not.toBe("verified");
		expect(harness.session.getCriterionLedger()?.list()[0]?.checkVerdict).not.toBe("pass");
	});

	it("does not close on-risk work after a reviewed whole-workspace check goes stale", async () => {
		const cwd = workspace("return blocks.join('')\n");
		const reviewer: ChildRunner = async (request) => {
			const read = readSnapshot(request.snapshot, "selector.ts");
			return {
				kind: "reported",
				report: {
					summary: "Selector keeps both blocks.",
					findings: request.assignment.criteria.map((criterion) => ({
						criterionId: criterion.id,
						assessment: "supports" as const,
						observation: "selector.ts joins both blocks.",
						readIds: [read.readId],
					})),
					blockers: [],
				},
			};
		};
		const harness = await createHarness({
			cwd,
			subagents: { enabled: true, review: "on-risk" },
			subagentRunner: reviewer,
		});
		harnesses.push(harness);
		harness.session.recordGoalCriteria([{ id: "both-blocks", requirement: "Keep both blocks", required: true }]);
		harness.session.registerCriterionCheck("both-blocks", "grep -q 'blocks.join' selector.ts");
		expect((await harness.session.runCriterionCheck("both-blocks")).checkVerdict).toBe("pass");
		await harness.session.requestFreshReview();
		const started = Date.now();
		while (harness.session.getSubagentStatus().some((item) => item.state === "queued" || item.state === "running")) {
			if (Date.now() - started > 2_000) throw new Error("Reviewer did not finish");
			await new Promise((resolve) => setTimeout(resolve, 10));
		}
		harness.setResponses([fauxAssistantMessage("Review recorded."), fauxAssistantMessage("Ready.")]);
		await harness.session.prompt("Keep both text blocks.");
		const passed = harness.session.getCriterionLedger()?.list()[0];
		expect(passed?.reviewVerdict).toBe("pass");
		expect(passed?.snapshotDigest).toBe(passed?.reviewDigest);
		expect((await harness.session.getVerificationStatus()).canClose).toBe(true);
		writeFileSync(join(cwd, "selector.ts"), "return blocks[0]\n");
		const status = await harness.session.getVerificationStatus();
		expect(status.canClose).toBe(false);
		expect(status.state).not.toBe("verified");
		expect(harness.session.getCriterionLedger()?.list()[0]?.checkVerdict).not.toBe("pass");
	});

	it("invalidates stale evidence before returning verification status", async () => {
		const cwd = workspace("return blocks.join('')\n");
		const harness = await createHarness({
			cwd,
			subagents: { enabled: true, review: "off" },
			subagentRunner: claimingRunner,
		});
		harnesses.push(harness);
		harness.session.recordGoalCriteria([{ id: "both-blocks", requirement: "Keep both blocks", required: true }]);
		await harness.session.runCriterionCheck("both-blocks", "grep -q 'blocks.join' selector.ts");
		expect((await harness.session.getVerificationStatus()).canClose).toBe(true);
		writeFileSync(join(cwd, "selector.ts"), "return blocks[0]\n");
		const status = await harness.session.getVerificationStatus();
		expect(status.canClose).toBe(false);
		expect(status.state).not.toBe("verified");
		expect(harness.session.getCriterionLedger()?.list()[0]?.status).toBe("open");
	});

	it("restores a reviewer whose packet question exceeds the original journal limit", async () => {
		const cwd = workspace("return blocks.join('')\n");
		const sessionDir = mkdtempSync(join(tmpdir(), "knolo-review-question-"));
		const sessionManager = SessionManager.create(cwd, sessionDir);
		let lastQuestion = "";
		const reviewer: ChildRunner = async (request) => {
			lastQuestion = request.assignment.question;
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
		const first = await createHarness({
			cwd,
			sessionManager,
			subagents: { enabled: true, review: "required" },
			subagentRunner: reviewer,
		});
		harnesses.push(first);
		first.session.recordGoalCriteria([{ id: "both-blocks", requirement: "Keep both blocks", required: true }]);
		first.session.registerCriterionCheck("both-blocks", "grep -q 'blocks.join' selector.ts");
		first.setResponses([
			fauxAssistantMessage("Reviewing the selector."),
			fauxAssistantMessage("Review recorded."),
			fauxAssistantMessage("Ready."),
		]);
		await first.session.prompt("Keep both text blocks.");
		writeFileSync(join(cwd, "selector.ts"), `${"keep both blocks\n".repeat(400)}return blocks.join('')\n`);
		await first.session.runCriterionCheck("both-blocks");
		await first.session.requestFreshReview();
		const started = Date.now();
		while (first.session.getSubagentStatus().some((item) => item.state === "queued" || item.state === "running")) {
			if (Date.now() - started > 2_000) throw new Error("Reviewer did not finish");
			await new Promise((resolve) => setTimeout(resolve, 10));
		}
		expect(lastQuestion.length).toBeGreaterThan(4000);
		const reviewersBefore = first.session.getSubagentStatus().filter((item) => item.role === "reviewer");
		expect(reviewersBefore.length).toBeGreaterThan(1);
		const sessionFile = first.sessionManager.getSessionFile();
		first.cleanup();
		harnesses.pop();

		const resumed = await createHarness({
			cwd,
			sessionManager: SessionManager.open(sessionFile!, sessionDir),
			subagents: { enabled: true, review: "required" },
			subagentRunner: reviewer,
		});
		harnesses.push(resumed);
		expect(resumed.session.getSubagentStatus().filter((item) => item.role === "reviewer")).toHaveLength(
			reviewersBefore.length,
		);
	});

	it("keeps incomplete review coverage after reopen before apply", async () => {
		const cwd = workspace("return blocks.join('')\n");
		const sessionDir = mkdtempSync(join(tmpdir(), "knolo-review-coverage-"));
		const sessionManager = SessionManager.create(cwd, sessionDir);
		const reviewer: ChildRunner = async (request) => {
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
		const first = await createHarness({
			cwd,
			sessionManager,
			subagents: { enabled: true, review: "required" },
			subagentRunner: reviewer,
		});
		harnesses.push(first);
		first.session.recordGoalCriteria([{ id: "both-blocks", requirement: "Keep both blocks", required: true }]);
		first.session.registerCriterionCheck("both-blocks", "grep -q 'blocks.join' selector.ts");
		first.setResponses([
			fauxAssistantMessage("Reviewing the selector."),
			fauxAssistantMessage("Review recorded."),
			fauxAssistantMessage("Ready."),
		]);
		await first.session.prompt("Keep both text blocks.");
		writeFileSync(join(cwd, "selector.ts"), `${"x".repeat(30_000)}\nreturn blocks.join('')\n`);
		await first.session.runCriterionCheck("both-blocks");
		await first.session.requestFreshReview();
		const started = Date.now();
		while (first.session.getSubagentStatus().some((item) => item.state === "queued" || item.state === "running")) {
			if (Date.now() - started > 2_000) throw new Error("Reviewer did not finish");
			await new Promise((resolve) => setTimeout(resolve, 10));
		}
		expect(first.session.getCriterionLedger()?.list()[0]?.reviewCoverage).toBe("incomplete");
		const sessionFile = first.sessionManager.getSessionFile();
		first.cleanup();
		harnesses.pop();

		const resumed = await createHarness({
			cwd,
			sessionManager: SessionManager.open(sessionFile!, sessionDir),
			subagents: { enabled: true, review: "required" },
			subagentRunner: reviewer,
		});
		harnesses.push(resumed);
		resumed.session.registerCriterionCheck("both-blocks", "grep -q 'blocks.join' selector.ts");
		resumed.setResponses([
			fauxAssistantMessage("Applying the restored review."),
			fauxAssistantMessage("Review recorded."),
			fauxAssistantMessage("Ready."),
		]);
		await resumed.session.prompt("Apply the restored review.");
		const status = await resumed.session.getVerificationStatus();
		expect(status.canClose).toBe(false);
		expect(
			status.reasons.some((reason) => reason.code === "coverage_incomplete") ||
				resumed.session.getCriterionLedger()?.list()[0]?.reviewCoverage === "incomplete",
		).toBe(true);
	});

	it("emits sanitized telemetry for admission and completion", async () => {
		const cwd = workspace();
		const harness = await createHarness({
			cwd,
			subagents: { enabled: true, review: "off" },
			subagentRunner: claimingRunner,
		});
		harnesses.push(harness);
		await harness.session.delegateSubagent({
			callId: "telemetry-scout",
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
		const events = harness.session.getSubagentTelemetry();
		expect(events.some((event) => event.kind === "admit")).toBe(true);
		expect(events.some((event) => event.kind === "complete")).toBe(true);
		expect(JSON.stringify(events)).not.toContain("Inspect selector");
		expect(JSON.stringify(events)).not.toContain(cwd);
	});
});
