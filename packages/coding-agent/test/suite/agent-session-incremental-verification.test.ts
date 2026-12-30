import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fauxAssistantMessage } from "@knolo/ai";
import { afterEach, describe, expect, it } from "vitest";
import { SessionManager } from "../../src/core/session-manager.ts";
import type { ChildRunner } from "../../src/core/subagents/child.ts";
import { readSnapshot } from "../../src/core/subagents/snapshot.ts";
import { createHarness, type Harness } from "./harness.ts";

function largeWorkspace(): string {
	const root = mkdtempSync(join(tmpdir(), "knolo-incremental-"));
	mkdirSync(join(root, "packages", "a", "src"), { recursive: true });
	mkdirSync(join(root, "packages", "b", "src"), { recursive: true });
	writeFileSync(join(root, "packages", "a", "src", "selector.ts"), "return blocks[0]\n");
	writeFileSync(
		join(root, "packages", "a", "src", "helper.ts"),
		"export const joinBlocks = (blocks: string[]) => blocks.join('')\n",
	);
	writeFileSync(join(root, "packages", "b", "src", "index.ts"), "export {}\n");
	writeFileSync(join(root, "package.json"), "{}\n");
	writeFileSync(join(root, "tsconfig.json"), "{}\n");
	writeFileSync(join(root, "pnpm-lock.yaml"), "lockfileVersion: 9\n");
	writeFileSync(join(root, "dirty-user.ts"), "user edit stays local\n");
	writeFileSync(join(root, "README.md"), "readme\n");
	for (let index = 0; index < 10_000; index += 1) {
		writeFileSync(join(root, `bulk-${index}.txt`), "x");
	}
	return root;
}

describe("incremental verification acceptance", () => {
	const harnesses: Harness[] = [];

	afterEach(() => {
		while (harnesses.length > 0) harnesses.pop()?.cleanup();
	});

	it("covers admission, scoped packets, selective invalidation, and drift", async () => {
		const cwd = largeWorkspace();
		let reviews = 0;
		let lastQuestion = "";
		const runner: ChildRunner = async (request) => {
			if (request.assignment.role === "reviewer") {
				reviews += 1;
				lastQuestion = request.assignment.question;
			}
			const selectorPath = [...request.snapshot.files.keys()][0];
			const read = selectorPath ? readSnapshot(request.snapshot, selectorPath) : undefined;
			return {
				kind: "reported",
				report: {
					summary: "Reviewed the scoped packet.",
					findings: request.assignment.criteria.map((criterion) => ({
						criterionId: criterion.id,
						assessment: reviews < 3 ? ("unknown" as const) : ("supports" as const),
						observation: "Packet inspected.",
						readIds: read ? [read.readId] : [],
					})),
					blockers: [],
				},
			};
		};
		const harness = await createHarness({
			cwd,
			subagents: {
				enabled: true,
				review: "required",
				maxActive: 2,
				verification: "incremental",
				childTimeoutMs: 5_000,
			},
			subagentRunner: runner,
		});
		harnesses.push(harness);
		harness.session.recordGoalCriteria([
			{ id: "selector", requirement: "Keep both blocks", required: true },
			{ id: "lockfile", requirement: "Keep the lockfile", required: true },
		]);
		harness.session.registerTrustedCheck("selector", {
			id: "selector-check",
			version: "1",
			command: "grep -q 'joinBlocks' packages/a/src/selector.ts",
			paths: ["packages/a/src/**"],
			directoryMembership: ["packages/a/src"],
		});
		harness.session.registerTrustedCheck("lockfile", {
			id: "lockfile-check",
			version: "1",
			command: "test -f pnpm-lock.yaml && test -f tsconfig.json",
			paths: ["pnpm-lock.yaml", "tsconfig.json"],
		});

		const first = harness.session.delegateSubagent({
			callId: "scout-a",
			role: "scout",
			question: "Inspect selector",
			criteria: [{ id: "selector", requirement: "Keep both blocks", required: true }],
			scope: ["packages/a/src/selector.ts"],
		});
		const second = harness.session.delegateSubagent({
			callId: "scout-a",
			role: "scout",
			question: "Inspect selector",
			criteria: [{ id: "selector", requirement: "Keep both blocks", required: true }],
			scope: ["packages/a/src/selector.ts"],
		});
		const [left, right] = await Promise.all([first, second]);
		expect(left.taskId).toBe(right.taskId);
		await expect(
			harness.session.delegateSubagent({
				callId: "scout-a",
				role: "scout",
				question: "Different question",
				criteria: [{ id: "selector", requirement: "Keep both blocks", required: true }],
				scope: ["packages/a/src/selector.ts"],
			}),
		).rejects.toThrow(/different input|conflict/i);

		harness.session.recordGoalCriteria([
			{ id: "selector", requirement: "Keep both blocks", required: true },
			{ id: "lockfile", requirement: "Keep the lockfile", required: true },
		]);
		expect(
			harness.session
				.getCriterionLedger()
				?.list()
				.find((row) => row.id === "selector"),
		).toBeDefined();

		harness.setResponses([
			fauxAssistantMessage("Inspecting the selector."),
			fauxAssistantMessage("Still blocked."),
			fauxAssistantMessage("Still blocked."),
			fauxAssistantMessage("Still blocked."),
		]);
		await harness.session.prompt("Keep both text blocks.");
		writeFileSync(
			join(cwd, "packages", "a", "src", "selector.ts"),
			"import { joinBlocks } from './helper.ts'\nreturn joinBlocks(blocks)\n",
		);
		const failedUnknown = await harness.session.runCriterionCheck("selector");
		expect(failedUnknown.checkVerdict).toBe("pass");
		expect(failedUnknown.status).not.toBe("passed");

		harness.setResponses([
			fauxAssistantMessage("Reviewing the selector change."),
			fauxAssistantMessage("Review recorded."),
			fauxAssistantMessage("Still blocked."),
			fauxAssistantMessage("Still blocked."),
			fauxAssistantMessage("Still blocked."),
		]);
		await harness.session.prompt("The selector now joins both blocks.");
		expect(lastQuestion).toContain("selector.ts");
		expect(lastQuestion).toContain("helper.ts");
		expect(lastQuestion).not.toContain("user edit stays local");
		expect(await harness.session.canCompleteManagedWork()).toBe(false);

		const passedAgain = await harness.session.runCriterionCheck("selector");
		expect(passedAgain.checkVerdict).toBe("pass");
		expect(await harness.session.canCompleteManagedWork()).toBe(false);

		harness.setResponses([
			fauxAssistantMessage("Reviewing the current selector."),
			fauxAssistantMessage("Review recorded."),
			fauxAssistantMessage("Ready."),
			fauxAssistantMessage("Ready."),
			fauxAssistantMessage("Ready."),
		]);
		await harness.session.prompt("Please review the current selector.");
		await harness.session.runCriterionCheck("selector");
		await harness.session.runCriterionCheck("lockfile");
		expect(reviews).toBeGreaterThan(2);
		expect(await harness.session.canCompleteManagedWork()).toBe(true);

		const reviewsAfterPass = reviews;
		writeFileSync(join(cwd, "README.md"), "readme changed\n");
		expect((await harness.session.runCriterionCheck("selector")).checkVerdict).toBe("pass");
		expect(
			harness.session
				.getCriterionLedger()
				?.list()
				.find((row) => row.id === "selector")?.checkVerdict,
		).toBe("pass");
		expect(reviews).toBe(reviewsAfterPass);

		writeFileSync(join(cwd, "packages", "a", "src", "helper.ts"), "export const joinBlocks = () => ''\n");
		expect(await harness.session.canCompleteManagedWork()).toBe(false);

		writeFileSync(join(cwd, "tsconfig.json"), '{"compilerOptions":{}}\n');
		expect(await harness.session.canCompleteManagedWork()).toBe(false);
		expect(
			harness.session
				.getCriterionLedger()
				?.list()
				.find((row) => row.id === "lockfile")?.checkVerdict,
		).not.toBe("pass");

		writeFileSync(join(cwd, "packages", "a", "src", "extra.ts"), "export {}\n");
		expect(await harness.session.canCompleteManagedWork()).toBe(false);

		harness.session.registerTrustedCheck("selector", {
			id: "selector-check",
			version: "1",
			command: "printf 'return blocks[0]\\n' > packages/a/src/selector.ts",
			paths: ["packages/a/src/**"],
			directoryMembership: ["packages/a/src"],
		});
		const drifted = await harness.session.runCriterionCheck("selector");
		expect(drifted.checkVerdict).toBe("unknown");
		expect(await harness.session.canCompleteManagedWork()).toBe(false);
	}, 240_000);

	it("keeps whole-workspace checks current only while the workspace generation is unchanged", async () => {
		const cwd = largeWorkspace();
		const harness = await createHarness({
			cwd,
			subagents: { enabled: true, review: "off" },
		});
		harnesses.push(harness);
		harness.session.recordGoalCriteria([{ id: "selector", requirement: "Keep both blocks", required: true }]);
		harness.session.registerTrustedCheck("selector", {
			id: "selector-check",
			version: "1",
			command: "grep -q 'blocks.join' packages/a/src/selector.ts || true",
			paths: ["packages/a/src/**"],
		});
		writeFileSync(join(cwd, "packages", "a", "src", "selector.ts"), "return blocks.join('')\n");
		expect((await harness.session.runCriterionCheck("selector")).checkVerdict).toBe("pass");
		writeFileSync(join(cwd, "README.md"), "readme changed\n");
		expect(await harness.session.canCompleteManagedWork()).toBe(false);
	}, 240_000);

	it("does not keep an earlier review current after a declared input change and check rerun", async () => {
		const cwd = mkdtempSync(join(tmpdir(), "knolo-review-rebind-"));
		writeFileSync(join(cwd, "selector.ts"), "return blocks.join('')\n");
		const runner: ChildRunner = async (request) => {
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
			subagents: { enabled: true, review: "required", verification: "incremental" },
			subagentRunner: runner,
		});
		harnesses.push(harness);
		harness.session.recordGoalCriteria([{ id: "selector", requirement: "Keep both blocks", required: true }]);
		harness.session.registerTrustedCheck("selector", {
			id: "selector-check",
			version: "1",
			command: "grep -q 'blocks.join' selector.ts",
			paths: ["selector.ts"],
		});
		expect((await harness.session.runCriterionCheck("selector")).checkVerdict).toBe("pass");
		harness.setResponses([
			fauxAssistantMessage("Reviewing the selector."),
			fauxAssistantMessage("Review recorded."),
			fauxAssistantMessage("Ready."),
		]);
		await harness.session.prompt("Keep both text blocks.");
		expect(await harness.session.canCompleteManagedWork()).toBe(true);

		writeFileSync(join(cwd, "selector.ts"), "return blocks.join('') + ''\n");
		expect((await harness.session.runCriterionCheck("selector")).checkVerdict).toBe("pass");
		const status = await harness.session.getVerificationStatus();
		expect(status.canClose).toBe(false);
		expect(status.state).not.toBe("verified");
		expect(harness.session.getCriterionLedger()?.list()[0]?.reviewVerdict).not.toBe("pass");
	});

	it("does not keep a review current after a reviewed helper changes", async () => {
		const cwd = mkdtempSync(join(tmpdir(), "knolo-review-helper-"));
		writeFileSync(join(cwd, "selector.ts"), "return blocks[0]\n");
		writeFileSync(join(cwd, "helper.ts"), "export const joinBlocks = (blocks: string[]) => blocks.join('')\n");
		let lastQuestion = "";
		const runner: ChildRunner = async (request) => {
			if (request.assignment.role === "reviewer") lastQuestion = request.assignment.question;
			const selector = request.snapshot.files.has("selector.ts")
				? readSnapshot(request.snapshot, "selector.ts")
				: undefined;
			return {
				kind: "reported",
				report: {
					summary: "Reviewed the selector.",
					findings: request.assignment.criteria.map((criterion) => ({
						criterionId: criterion.id,
						assessment: "supports" as const,
						observation: "Selector holds.",
						readIds: selector ? [selector.readId] : [],
					})),
					blockers: [],
				},
			};
		};
		const harness = await createHarness({
			cwd,
			subagents: { enabled: true, review: "required", verification: "incremental" },
			subagentRunner: runner,
		});
		harnesses.push(harness);
		harness.session.recordGoalCriteria([{ id: "selector", requirement: "Keep both blocks", required: true }]);
		harness.session.registerTrustedCheck("selector", {
			id: "selector-check",
			version: "1",
			command: "grep -q 'blocks' selector.ts",
			paths: ["selector.ts"],
		});
		harness.setResponses([fauxAssistantMessage("Capturing the review baseline.")]);
		await harness.session.prompt("Keep both text blocks.");
		writeFileSync(join(cwd, "selector.ts"), "import { joinBlocks } from './helper.ts'\nreturn joinBlocks(blocks)\n");
		expect((await harness.session.runCriterionCheck("selector")).checkVerdict).toBe("pass");
		harness.setResponses([
			fauxAssistantMessage("Reviewing the selector."),
			fauxAssistantMessage("Review recorded."),
			fauxAssistantMessage("Ready."),
		]);
		await harness.session.prompt("The selector now joins both blocks.");
		expect(lastQuestion).toContain("Helper helper.ts");
		expect(await harness.session.canCompleteManagedWork()).toBe(true);

		writeFileSync(join(cwd, "helper.ts"), "export const joinBlocks = () => ''\n");
		const status = await harness.session.getVerificationStatus();
		expect(status.canClose).toBe(false);
		expect(status.state).not.toBe("verified");
	});

	it("rejects a review plan that exceeds the hunk budget", async () => {
		const cwd = mkdtempSync(join(tmpdir(), "knolo-review-cap-"));
		writeFileSync(join(cwd, "selector.ts"), "return blocks[0]\n");
		const runner: ChildRunner = async (request) => ({
			kind: "reported",
			report: {
				summary: "Reviewed.",
				findings: request.assignment.criteria.map((criterion) => ({
					criterionId: criterion.id,
					assessment: "supports" as const,
					observation: "Looks fine.",
					readIds: ["read-1"],
				})),
				blockers: [],
			},
		});
		const harness = await createHarness({
			cwd,
			subagents: { enabled: true, review: "required", verification: "incremental" },
			subagentRunner: runner,
		});
		harnesses.push(harness);
		harness.session.recordGoalCriteria([{ id: "selector", requirement: "Keep both blocks", required: true }]);
		harness.setResponses([fauxAssistantMessage("Ready.")]);
		await harness.session.prompt("Keep both text blocks.");
		writeFileSync(join(cwd, "selector.ts"), `${"x".repeat(30_000)}\nreturn blocks.join('')\n`);
		await harness.session.requestFreshReview();
		const started = Date.now();
		while (harness.session.getSubagentStatus().some((item) => item.state === "queued" || item.state === "running")) {
			if (Date.now() - started > 2_000) throw new Error("Reviewer did not finish");
			await new Promise((resolve) => setTimeout(resolve, 10));
		}
		harness.session.collectReadyReports();
		const status = await harness.session.getVerificationStatus();
		expect(status.canClose).toBe(false);
		expect(
			status.reasons.some((reason) => reason.code === "coverage_incomplete") || status.state !== "verified",
		).toBe(true);
	});

	it("reopens twice and navigates a sibling branch without executing history", async () => {
		const cwd = mkdtempSync(join(tmpdir(), "knolo-reopen-nav-"));
		writeFileSync(join(cwd, "selector.ts"), "return blocks.join('')\n");
		const sessionDir = mkdtempSync(join(tmpdir(), "knolo-reopen-nav-session-"));
		const sessionManager = SessionManager.create(cwd, sessionDir);
		let checks = 0;
		const runner: ChildRunner = async (request) => ({
			kind: "reported",
			report: {
				summary: "Inspected.",
				findings: request.assignment.criteria.map((criterion) => ({
					criterionId: criterion.id,
					assessment: "unknown" as const,
					observation: "Parent still needs to verify.",
					readIds: [],
				})),
				blockers: [],
			},
		});
		const first = await createHarness({
			cwd,
			sessionManager,
			subagents: { enabled: true, review: "off", verification: "incremental" },
			subagentRunner: runner,
		});
		harnesses.push(first);
		first.session.recordGoalCriteria([{ id: "selector", requirement: "Keep both blocks", required: true }]);
		first.session.registerTrustedCheck("selector", {
			id: "selector-check",
			version: "1",
			command: "grep -q 'blocks.join' selector.ts",
			paths: ["selector.ts"],
		});
		first.setResponses([fauxAssistantMessage("Checking the selector.")]);
		await first.session.prompt("Keep both text blocks.");
		expect((await first.session.runCriterionCheck("selector")).checkVerdict).toBe("pass");
		checks += 1;
		const sessionFile = first.sessionManager.getSessionFile();
		first.cleanup();
		harnesses.pop();

		const reopen = async () => {
			const resumed = await createHarness({
				cwd,
				sessionManager: SessionManager.open(sessionFile!, sessionDir),
				subagents: { enabled: true, review: "off", verification: "incremental" },
				subagentRunner: runner,
			});
			harnesses.push(resumed);
			expect(await resumed.session.getVerificationStatus()).toEqual(
				expect.objectContaining({ state: "blocked", canClose: false }),
			);
			resumed.session.registerTrustedCheck("selector", {
				id: "selector-check",
				version: "1",
				command: "grep -q 'blocks.join' selector.ts",
				paths: ["selector.ts"],
			});
			expect((await resumed.session.runCriterionCheck("selector")).checkVerdict).toBe("pass");
			checks += 1;
			return resumed;
		};
		const second = await reopen();
		second.cleanup();
		harnesses.pop();
		const third = await reopen();
		expect(checks).toBe(3);
		third.setResponses([fauxAssistantMessage("First branch.")]);
		await third.session.prompt("Keep both text blocks.");
		const firstLeaf = third.sessionManager.getLeafId();
		third.setResponses([fauxAssistantMessage("Sibling branch.")]);
		await third.session.prompt("Continue on a sibling.");
		await third.session.navigateTree(firstLeaf!);
		expect(
			third.session.getSubagentStatus().every((item) => item.state !== "running" && item.state !== "queued"),
		).toBe(true);
		expect(await third.session.canCompleteManagedWork()).toBe(true);
	}, 240_000);
});
