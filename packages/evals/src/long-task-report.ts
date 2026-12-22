import type { LongTaskEvalTask, LongTaskVariant } from "./long-task-plan.ts";

export type LongTaskReportDimensions = {
	verifiedSuccess: boolean;
	falseCompletion: boolean;
	reviewQuality?: number;
	longTaskRetention?: number;
	costUsd?: number;
	wallMs?: number;
	lostResults: number;
	duplicateResults: number;
};

export type LongTaskObservation = LongTaskEvalTask &
	LongTaskReportDimensions & {
		outcome: "scored" | "unscored" | "skipped" | "errored";
	};

export type LongTaskVariantSummary = {
	variant: LongTaskVariant;
	runs: number;
	verifiedSuccessRate: number | null;
	falseCompletionRate: number | null;
	lostResults: number;
	duplicateResults: number;
};

function rate(successes: number, total: number): number | null {
	return total === 0 ? null : successes / total;
}

export function summarizeLongTaskObservations(observations: readonly LongTaskObservation[]): LongTaskVariantSummary[] {
	const byVariant = new Map<LongTaskVariant, LongTaskObservation[]>();
	for (const observation of observations) {
		const list = byVariant.get(observation.variant) ?? [];
		list.push(observation);
		byVariant.set(observation.variant, list);
	}
	return [...byVariant.entries()].map(([variant, runs]) => {
		const scored = runs.filter((run) => run.outcome === "scored");
		return {
			variant,
			runs: runs.length,
			verifiedSuccessRate: rate(scored.filter((run) => run.verifiedSuccess).length, scored.length),
			falseCompletionRate: rate(scored.filter((run) => run.falseCompletion).length, scored.length),
			lostResults: runs.reduce((sum, run) => sum + run.lostResults, 0),
			duplicateResults: runs.reduce((sum, run) => sum + run.duplicateResults, 0),
		};
	});
}
