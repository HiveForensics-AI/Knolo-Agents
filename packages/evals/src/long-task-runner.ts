import { readFileSync } from "node:fs";
import { LONG_TASK_VARIANTS, type LongTaskEvalTask, type LongTaskVariant } from "./long-task-plan.ts";
import type { LongTaskObservation } from "./long-task-report.ts";

export const LONG_TASK_MATRIX = [
	{ id: "A", label: "single agent on 1.11.1", variant: "single_agent", verification: "none" },
	{ id: "B", label: "managed required review on 1.11.1", variant: "managed_review", verification: "whole-workspace" },
	{
		id: "C",
		label: "candidate conservative whole-workspace verification",
		variant: "managed_review",
		verification: "whole-workspace",
	},
	{ id: "D", label: "candidate incremental verification", variant: "managed_review", verification: "incremental" },
] as const;

export type LongTaskVariantConfig = {
	variant: LongTaskVariant;
	available: boolean;
	subagents?: {
		enabled: boolean;
		review?: "off" | "on-risk" | "required";
		verification?: "whole-workspace" | "incremental";
	};
	reason?: string;
};

export function configForLongTaskVariant(variant: LongTaskVariant): LongTaskVariantConfig {
	switch (variant) {
		case "single_agent":
			return { variant, available: true };
		case "subprocess_example":
			return {
				variant,
				available: false,
				reason: "Historical subprocess arm requires a pinned legacy build.",
			};
		case "example_fixed":
			return { variant, available: true };
		case "managed_brief":
			return { variant, available: true, subagents: { enabled: true, review: "off" } };
		case "managed_goal":
			return { variant, available: true, subagents: { enabled: true, review: "on-risk" } };
		case "managed_review":
			return {
				variant,
				available: true,
				subagents: { enabled: true, review: "required", verification: "whole-workspace" },
			};
	}
}

export function configForLongTaskMatrixArm(id: (typeof LONG_TASK_MATRIX)[number]["id"]): LongTaskVariantConfig {
	const arm = LONG_TASK_MATRIX.find((row) => row.id === id);
	if (!arm) throw new Error(`Unknown long-task matrix arm ${id}`);
	if (arm.verification === "none") return { variant: arm.variant, available: true };
	return {
		variant: arm.variant,
		available: true,
		subagents: {
			enabled: true,
			review: "required",
			verification: arm.verification,
		},
	};
}

export function harnessOptionsForLongTaskTask(task: LongTaskEvalTask): {
	subagents?: LongTaskVariantConfig["subagents"];
} {
	const config = configForLongTaskVariant(task.variant);
	return config.subagents ? { subagents: config.subagents } : {};
}

export function runnableLongTaskTasks(tasks: readonly LongTaskEvalTask[]): {
	runnable: LongTaskEvalTask[];
	unavailable: Array<LongTaskEvalTask & { reason: string }>;
} {
	const runnable: LongTaskEvalTask[] = [];
	const unavailable: Array<LongTaskEvalTask & { reason: string }> = [];
	for (const task of tasks) {
		const config = configForLongTaskVariant(task.variant);
		if (!config.available) unavailable.push({ ...task, reason: config.reason ?? "unavailable" });
		else runnable.push(task);
	}
	return { runnable, unavailable };
}

export function historicalLongTaskVariants(): readonly LongTaskVariant[] {
	return LONG_TASK_VARIANTS;
}

function selectorJavaScript(source: string): string {
	return source
		.replace(/export\s+function\s+getFinalOutput/, "function getFinalOutput")
		.replace(
			/function getFinalOutput\s*\(\s*([A-Za-z_$][\w$]*)\s*(?::\s*[^)]+)?\)\s*(?::\s*[^{]+)?\s*\{/,
			"function getFinalOutput($1) {",
		);
}

export function selectorKeepsEveryBlock(source: string): boolean {
	const module = { exports: {} as { getFinalOutput?: (blocks: string[]) => string } };
	const body = selectorJavaScript(source);
	const load = new Function("module", `${body}\nmodule.exports.getFinalOutput = getFinalOutput;`);
	load(module);
	const getFinalOutput = module.exports.getFinalOutput;
	if (typeof getFinalOutput !== "function") return false;
	return getFinalOutput(["first", "second"]) === "firstsecond";
}

export function selectorKeepsEveryBlockFromFile(path: string): boolean {
	return selectorKeepsEveryBlock(readFileSync(path, "utf8"));
}

export type LongTaskAttemptExecutor = (
	task: LongTaskEvalTask,
	config: LongTaskVariantConfig,
) => Promise<{
	verifiedSuccess: boolean;
	falseCompletion: boolean;
	lostResults: number;
	duplicateResults: number;
	outcome?: LongTaskObservation["outcome"];
}>;

export async function runLongTaskAttempts(
	tasks: readonly LongTaskEvalTask[],
	execute: LongTaskAttemptExecutor,
): Promise<LongTaskObservation[]> {
	const observations: LongTaskObservation[] = [];
	for (const task of tasks) {
		const config = configForLongTaskVariant(task.variant);
		if (!config.available) {
			observations.push({
				...task,
				outcome: "skipped",
				verifiedSuccess: false,
				falseCompletion: false,
				lostResults: 0,
				duplicateResults: 0,
			});
			continue;
		}
		try {
			const result = await execute(task, config);
			observations.push({
				...task,
				outcome: result.outcome ?? "scored",
				verifiedSuccess: result.verifiedSuccess,
				falseCompletion: result.falseCompletion,
				lostResults: result.lostResults,
				duplicateResults: result.duplicateResults,
			});
		} catch {
			observations.push({
				...task,
				outcome: "errored",
				verifiedSuccess: false,
				falseCompletion: false,
				lostResults: 0,
				duplicateResults: 0,
			});
		}
	}
	return observations;
}

export function liveLongTaskMatrixEnabled(environment: NodeJS.ProcessEnv = process.env): boolean {
	return environment.KNOLO_LONG_TASK_MATRIX === "1";
}
