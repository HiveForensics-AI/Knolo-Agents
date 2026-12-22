export const LONG_TASK_VARIANTS = [
	"single_agent",
	"subprocess_example",
	"example_fixed",
	"managed_brief",
	"managed_goal",
	"managed_review",
] as const;

export type LongTaskVariant = (typeof LONG_TASK_VARIANTS)[number];

export type LongTaskCase = {
	file: string;
	fullName: string;
	evalSet: string;
	caseId: string;
};

export type LongTaskEvalTask = LongTaskCase & {
	variant: LongTaskVariant;
	model: string;
	runNumber: number;
};

export function createLongTaskPlan(
	cases: readonly LongTaskCase[],
	model: string,
	runsPerVariant: number,
	variants: readonly LongTaskVariant[] = LONG_TASK_VARIANTS,
): LongTaskEvalTask[] {
	if (!model.includes("/") || model.startsWith("/") || model.endsWith("/")) {
		throw new TypeError("Model identity must contain a provider and model.");
	}
	if (!Number.isSafeInteger(runsPerVariant) || runsPerVariant < 1) {
		throw new TypeError("Runs per variant must be a positive integer.");
	}
	if (variants.length === 0) throw new TypeError("At least one long-task variant is required.");
	const tasks: LongTaskEvalTask[] = [];
	for (const evalCase of cases) {
		for (let runNumber = 1; runNumber <= runsPerVariant; runNumber += 1) {
			const ordered = runNumber % 2 === 1 ? [...variants] : [...variants].reverse();
			for (const variant of ordered) tasks.push({ ...evalCase, variant, model, runNumber });
		}
	}
	return tasks;
}
