import { normalizeRunLimits, type RunLimits, type RunStop } from "@knolo/agent-core";

const RUN_LIMIT_KEYS = [
	"maxModelRequests",
	"maxToolCalls",
	"maxParallelTools",
	"maxNestedDepth",
	"maxDurationMs",
] as const satisfies ReadonlyArray<keyof RunLimits>;

/** Validate a settings or host runLimits object. Missing fields stay unrestricted. */
export function readRunLimits(value: unknown, source: string): RunLimits | undefined {
	if (value === undefined) return undefined;
	if (typeof value !== "object" || value === null || Array.isArray(value)) {
		throw new Error(`Invalid ${source} runLimits setting: expected an object.`);
	}
	const normalized = normalizeRunLimits(value as RunLimits);
	return Object.keys(normalized).length > 0 ? { ...normalized } : undefined;
}

/**
 * Merge numeric ceilings to the strictest supplied value.
 * Missing fields stay unrestricted.
 */
export function mergeRunLimits(...layers: Array<RunLimits | undefined>): RunLimits | undefined {
	const merged: RunLimits = {};
	for (const key of RUN_LIMIT_KEYS) {
		let min: number | undefined;
		for (const layer of layers) {
			const value = layer?.[key];
			if (value === undefined) continue;
			min = min === undefined ? value : Math.min(min, value);
		}
		if (min !== undefined) merged[key] = min;
	}
	return Object.keys(merged).length > 0 ? merged : undefined;
}

export function isRunLimitStop(
	stop: RunStop | undefined,
): stop is Extract<RunStop, "model_limit" | "tool_limit" | "depth_limit" | "deadline"> {
	return stop === "model_limit" || stop === "tool_limit" || stop === "depth_limit" || stop === "deadline";
}
