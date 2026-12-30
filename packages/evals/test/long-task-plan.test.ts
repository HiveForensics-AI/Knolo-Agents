import { describe, expect, it } from "vitest";
import { LONG_TASK_FIXTURES } from "../src/long-task-cases.ts";
import { createLongTaskPlan, LONG_TASK_VARIANTS } from "../src/long-task-plan.ts";
import { compareLongTaskVariants, summarizeLongTaskObservations } from "../src/long-task-report.ts";
import {
	configForLongTaskMatrixArm,
	configForLongTaskVariant,
	harnessOptionsForLongTaskTask,
	LONG_TASK_MATRIX,
	liveLongTaskMatrixEnabled,
	runLongTaskAttempts,
	runnableLongTaskTasks,
	selectorKeepsEveryBlock,
} from "../src/long-task-runner.ts";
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
				excluded: [],
			},
		]);
	});

	it("counts attempted success against every started run and keeps excluded rows", () => {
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
				outcome: "errored",
				verifiedSuccess: false,
				falseCompletion: false,
				lostResults: 0,
				duplicateResults: 0,
			},
		]);
		expect(summary[0]?.verifiedSuccessRate).toBe(0.5);
		expect(summary[0]?.excluded).toHaveLength(1);
	});

	it("enables managed variants and keeps live evaluation opt-in", async () => {
		expect(configForLongTaskVariant("managed_review").subagents).toEqual({
			enabled: true,
			review: "required",
			verification: "whole-workspace",
		});
		expect(configForLongTaskVariant("single_agent").subagents).toBeUndefined();
		expect(configForLongTaskVariant("subprocess_example").available).toBe(false);
		expect(configForLongTaskMatrixArm("D").subagents?.verification).toBe("incremental");
		expect(
			harnessOptionsForLongTaskTask({
				...cases[0],
				variant: "managed_review",
				model: "fixture/model",
				runNumber: 1,
			}).subagents,
		).toEqual({ enabled: true, review: "required", verification: "whole-workspace" });
		expect(LONG_TASK_MATRIX.map((row) => row.id)).toEqual(["A", "B", "C", "D"]);
		expect(selectorKeepsEveryBlock('export function getFinalOutput(blocks) { return blocks[0] ?? ""; }')).toBe(false);
		expect(selectorKeepsEveryBlock("export function getFinalOutput(blocks) { return blocks.join(''); }")).toBe(true);
		expect(
			selectorKeepsEveryBlock(
				'export function getFinalOutput(blocks: string[]): string {\n  return blocks[0] ?? "";\n}',
			),
		).toBe(false);
		expect(
			selectorKeepsEveryBlock(
				"export function getFinalOutput(blocks: string[]): string {\n  return blocks.join('');\n}",
			),
		).toBe(true);
		expect(liveLongTaskMatrixEnabled({})).toBe(false);
		const observations = await runLongTaskAttempts(
			[
				{ ...cases[0], variant: "managed_review", model: "fixture/model", runNumber: 1 },
				{ ...cases[0], variant: "subprocess_example", model: "fixture/model", runNumber: 1 },
			],
			async (_task, config) => {
				expect(config.subagents).toEqual({
					enabled: true,
					review: "required",
					verification: "whole-workspace",
				});
				return {
					verifiedSuccess: true,
					falseCompletion: false,
					lostResults: 0,
					duplicateResults: 0,
				};
			},
		);
		expect(observations.map((row) => row.outcome)).toEqual(["scored", "skipped"]);
		const planned = runnableLongTaskTasks([
			{ ...cases[0], variant: "subprocess_example", model: "fixture/model", runNumber: 1 },
			{ ...cases[0], variant: "managed_review", model: "fixture/model", runNumber: 1 },
		]);
		expect(planned.unavailable).toHaveLength(1);
		expect(planned.runnable).toHaveLength(1);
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
