import { describe, expect, it } from "vitest";
import { LONG_TASK_FIXTURES } from "../src/long-task-cases.ts";
import { createLongTaskPlan, LONG_TASK_VARIANTS } from "../src/long-task-plan.ts";
import { compareLongTaskVariants, summarizeLongTaskObservations } from "../src/long-task-report.ts";
import { DOCUMENTATION_VARIANTS } from "../src/plan.ts";

const cases = [
	{
		file: "evals/long-task-subagents.eval.ts",
		fullName: "Long-task subagents > preserves child evidence",
		evalSet: "Long-task subagents",
		caseId: "preserves child evidence",
	},
];

describe("long-task eval plan", () => {
	it("keeps documentation variants unchanged", () => {
		expect(DOCUMENTATION_VARIANTS).toEqual(["without_docs", "with_docs"]);
	});

	it("expands runtime variants without using the documentation dimension", () => {
		const tasks = createLongTaskPlan(cases, "fixture/model", 2);
		expect(tasks).toHaveLength(LONG_TASK_VARIANTS.length * 2);
		expect(tasks[0]?.variant).toBe("single_agent");
		expect(tasks[LONG_TASK_VARIANTS.length]?.variant).toBe("managed_review");
		expect(new Set(tasks.map((task) => task.variant))).toEqual(new Set(LONG_TASK_VARIANTS));
	});

	it("summarizes verified success and false completion", () => {
		const summary = summarizeLongTaskObservations([
			{
				...cases[0],
				variant: "single_agent",
				model: "fixture/model",
				runNumber: 1,
				outcome: "scored",
				verifiedSuccess: true,
				falseCompletion: false,
				lostResults: 0,
				duplicateResults: 0,
			},
			{
				...cases[0],
				variant: "single_agent",
				model: "fixture/model",
				runNumber: 2,
				outcome: "scored",
				verifiedSuccess: false,
				falseCompletion: true,
				lostResults: 1,
				duplicateResults: 0,
			},
		]);
		expect(summary).toEqual([
			{
				variant: "single_agent",
				runs: 2,
				verifiedSuccessRate: 0.5,
				falseCompletionRate: 0.5,
				lostResults: 1,
				duplicateResults: 0,
			},
		]);
	});

	it("keeps 24 held-out fixtures across the six task families", () => {
		expect(LONG_TASK_FIXTURES).toHaveLength(24);
		expect(new Set(LONG_TASK_FIXTURES.map((fixture) => fixture.family)).size).toBe(6);
		expect(
			LONG_TASK_FIXTURES.every((fixture) => fixture.files["jsonl.ts"] && fixture.files["helpers/selector.ts"]),
		).toBe(true);
	});

	it("compares managed review against the single-agent and repaired-example baselines", () => {
		const comparison = compareLongTaskVariants(
			[
				{
					variant: "managed_review",
					runs: 2,
					verifiedSuccessRate: 1,
					falseCompletionRate: 0,
					lostResults: 0,
					duplicateResults: 0,
				},
				{
					variant: "single_agent",
					runs: 2,
					verifiedSuccessRate: 0.5,
					falseCompletionRate: 0.5,
					lostResults: 0,
					duplicateResults: 0,
				},
			],
			"managed_review",
			["single_agent", "example_fixed"],
		);
		expect(comparison[0]?.verifiedSuccessDelta).toBe(0.5);
		expect(comparison[1]?.verifiedSuccessDelta).toBeNull();
	});
});
