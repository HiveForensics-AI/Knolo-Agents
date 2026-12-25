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
	excluded?: readonly LongTaskObservation[];
};

function rate(successes: number, total: number): number | null {
	return total === 0 ? null : successes / total;
}

export function compareLongTaskVariants(
	summaries: readonly LongTaskVariantSummary[],
	challenger: LongTaskVariant,
	baselines: readonly LongTaskVariant[],
): {
	challenger: LongTaskVariant;
	baseline: LongTaskVariant;
	verifiedSuccessDelta: number | null;
	falseCompletionDelta: number | null;
}[] {
	const byVariant = new Map(summaries.map((summary) => [summary.variant, summary]));
	const current = byVariant.get(challenger);
	return baselines.map((baseline) => {
		const other = byVariant.get(baseline);
		return {
			challenger,
			baseline,
			verifiedSuccessDelta:
				current?.verifiedSuccessRate == null || other?.verifiedSuccessRate == null
					? null
					: current.verifiedSuccessRate - other.verifiedSuccessRate,
			falseCompletionDelta:
				current?.falseCompletionRate == null || other?.falseCompletionRate == null
					? null
					: current.falseCompletionRate - other.falseCompletionRate,
		};
	});
}

export function summarizeLongTaskObservations(observations: readonly LongTaskObservation[]): LongTaskVariantSummary[] {
	const byVariant = new Map<LongTaskVariant, LongTaskObservation[]>();
	for (const observation of observations) {
		const list = byVariant.get(observation.variant) ?? [];
		list.push(observation);
		byVariant.set(observation.variant, list);
	}
	return [...byVariant.entries()].map(([variant, runs]) => {
		const started = runs.filter((run) => run.outcome !== "skipped");
		return {
			variant,
			runs: runs.length,
			verifiedSuccessRate: rate(started.filter((run) => run.verifiedSuccess).length, started.length),
			falseCompletionRate: rate(started.filter((run) => run.falseCompletion).length, started.length),
			lostResults: runs.reduce((sum, run) => sum + run.lostResults, 0),
			duplicateResults: runs.reduce((sum, run) => sum + run.duplicateResults, 0),
			excluded: runs.filter((run) => run.outcome !== "scored"),
		};
	});
}
