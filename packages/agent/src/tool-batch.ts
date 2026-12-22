/** Positive safe integer, or undefined when the caller omitted a cap. */
export function normalizeMaxParallelTools(value: number | undefined): number | undefined {
	if (value === undefined) return undefined;
	if (!Number.isSafeInteger(value) || value < 1) {
		throw new Error("maxParallelTools must be a positive safe integer");
	}
	return value;
}

export function parallelWorkerCount(pendingCount: number, maxParallelTools: number | undefined): number {
	if (pendingCount <= 0) return 0;
	if (maxParallelTools === undefined) return pendingCount;
	return Math.min(maxParallelTools, pendingCount);
}

export type ToolBatchState = {
	fatal: { cause: unknown } | undefined;
};

/**
 * Run a fixed worker pool over pending source indices. Each worker claims an
 * index synchronously before its next await. Fatal failures close admission;
 * started workers are always joined.
 */
export async function runToolWorkers(options: {
	pendingCount: number;
	workerCount: number;
	state: ToolBatchState;
	runIndex: (pendingIndex: number) => Promise<void>;
}): Promise<void> {
	let cursor = 0;
	const latch = (cause: unknown) => {
		if (!options.state.fatal) options.state.fatal = { cause };
	};
	const worker = async () => {
		while (!options.state.fatal && cursor < options.pendingCount) {
			const pendingIndex = cursor++;
			try {
				await options.runIndex(pendingIndex);
			} catch (cause) {
				latch(cause);
			}
		}
	};

	const settlements = await Promise.allSettled(Array.from({ length: options.workerCount }, () => worker()));
	for (const settlement of settlements) {
		if (settlement.status === "rejected") latch(settlement.reason);
	}
}
