import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fauxAssistantMessage } from "@knolo/ai";
import { afterEach, describe, expect, it } from "vitest";
import { nextGoalRecord } from "../../src/core/goal-state.ts";
import type { ChildRunner } from "../../src/core/subagents/child.ts";
import { createHarness, type Harness } from "./harness.ts";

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

describe("managed verification navigation and revisions", () => {
	const harnesses: Harness[] = [];

	afterEach(() => {
		while (harnesses.length > 0) harnesses.pop()?.cleanup();
	});

	it("increments intent and criterion revisions independently", () => {
		const first = nextGoalRecord({
			originatingUserEntry: "u1",
			objective: "Keep both blocks",
			criteria: [{ id: "a", requirement: "A", required: true }],
		});
		const added = nextGoalRecord({
			previous: first,
			originatingUserEntry: "u1",
			objective: first.objective,
			criteria: [
				{ id: "a", requirement: "A", required: true },
				{ id: "b", requirement: "B", required: true },
			],
			intentChanged: false,
			criteriaChanged: true,
		});
		expect(added.intentRevision).toBe(first.intentRevision);
		expect(added.criterionRevision).toBe((first.criterionRevision ?? 0) + 1);
	});

	it("rejects more than eight criteria instead of slicing them away", async () => {
		const cwd = mkdtempSync(join(tmpdir(), "knolo-criterion-limit-"));
		writeFileSync(join(cwd, "selector.ts"), "return blocks[0]\n");
		const harness = await createHarness({
			cwd,
			subagents: { enabled: true, review: "off" },
			subagentRunner: runner,
		});
		harnesses.push(harness);
		expect(() =>
			harness.session.recordGoalCriteria(
				Array.from({ length: 9 }, (_, index) => ({
					id: `c${index}`,
					requirement: `Requirement ${index}`,
					required: true,
				})),
			),
		).toThrow(/at most 8 criteria/);
	});

	it("rebuilds managed state after tree navigation and leaves no live worker", async () => {
		const cwd = mkdtempSync(join(tmpdir(), "knolo-nav-verify-"));
		writeFileSync(join(cwd, "selector.ts"), "return blocks[0]\n");
		const harness = await createHarness({
			cwd,
			subagents: { enabled: true, review: "off" },
			subagentRunner: runner,
		});
		harnesses.push(harness);
		harness.session.recordGoalCriteria([{ id: "both-blocks", requirement: "Keep both blocks", required: true }]);
		harness.setResponses([fauxAssistantMessage("First branch.")]);
		await harness.session.prompt("Keep both text blocks.");
		const firstLeaf = harness.sessionManager.getLeafId();
		harness.setResponses([fauxAssistantMessage("Second branch.")]);
		await harness.session.prompt("Continue on this branch.");
		expect(firstLeaf).toBeTruthy();
		await harness.session.navigateTree(firstLeaf!);
		expect(
			harness.session.getSubagentStatus().every((item) => item.state !== "running" && item.state !== "queued"),
		).toBe(true);
		expect(await harness.session.getVerificationStatus()).toEqual(
			expect.objectContaining({ criteria: expect.any(Array) }),
		);
	});

	it("leaves live managed state unchanged when navigation is cancelled", async () => {
		const cwd = mkdtempSync(join(tmpdir(), "knolo-nav-cancel-"));
		writeFileSync(join(cwd, "selector.ts"), "return blocks.join('')\n");
		const harness = await createHarness({
			cwd,
			subagents: { enabled: true, review: "off" },
			subagentRunner: runner,
			extensionFactories: [
				(knolo) => {
					knolo.on("session_before_tree", () => ({ cancel: true }));
				},
			],
		});
		harnesses.push(harness);
		harness.session.recordGoalCriteria([{ id: "both-blocks", requirement: "Keep both blocks", required: true }]);
		harness.session.registerCriterionCheck("both-blocks", "grep -q 'blocks.join' selector.ts");
		expect((await harness.session.runCriterionCheck("both-blocks")).checkVerdict).toBe("pass");
		harness.setResponses([fauxAssistantMessage("First branch.")]);
		await harness.session.prompt("Keep both text blocks.");
		const firstLeaf = harness.sessionManager.getLeafId();
		harness.setResponses([fauxAssistantMessage("Second branch.")]);
		await harness.session.prompt("Continue on this branch.");
		const liveLeaf = harness.sessionManager.getLeafId();
		const before = await harness.session.getVerificationStatus();
		const result = await harness.session.navigateTree(firstLeaf!, { summarize: false });
		expect(result.cancelled).toBe(true);
		expect(harness.sessionManager.getLeafId()).toBe(liveLeaf);
		expect(await harness.session.getVerificationStatus()).toEqual(before);
	});
});
