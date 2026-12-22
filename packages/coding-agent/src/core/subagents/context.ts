import type { Assignment } from "./contracts.ts";

export type ContextMode = "brief" | "selected-history" | "follow-up";

export function historyAllowance(
	window: number,
	reservedOutput: number,
	nextToolReturn: number,
	fixed: number,
): number {
	return Math.max(0, Math.min(Math.floor(0.8 * window), window - reservedOutput - nextToolReturn) - fixed);
}

export function assembleChildPrompt(
	assignment: Assignment,
	options: { mode?: ContextMode; snapshotPaths: readonly string[]; history?: readonly string[] },
): string {
	const mode = options.mode ?? "brief";
	const lines = [
		`Role: ${assignment.role}`,
		`Question: ${assignment.question}`,
		`Criteria: ${assignment.criteria.map((criterion) => `${criterion.id}: ${criterion.requirement}`).join("; ")}`,
		`Scope: ${assignment.scope.join(", ") || "(snapshot)"}`,
		`Snapshot files: ${options.snapshotPaths.join(", ")}`,
		"Return exactly one submit_report call. Do not use any other tool in the final turn.",
	];
	if (mode !== "brief" && options.history?.length) {
		lines.push("Selected history:", ...options.history.slice(-3));
	}
	return lines.join("\n");
}
