import type { Criterion } from "./contracts.ts";
import type { AttemptRecord } from "./coordinator.ts";

export type CriterionStatus = "open" | "passed" | "failed" | "unknown" | "waived";

export type CriterionRow = {
	id: string;
	requirement: string;
	required: boolean;
	sourceUserEntry: string;
	status: CriterionStatus;
	snapshotDigest?: string;
	verifier?: string;
	nextAction?: string;
	repairCycles: number;
	lastFailureKey?: string;
	unchangedFailures: number;
};

export type CheckRecord = {
	criterionId: string;
	invocation: string;
	cwd: string;
	exitStatus: number;
	outputRef: string;
	inputDigest: string;
};

export type ReviewFinding = {
	criterionId: string;
	objection: string;
	evidence: string;
};

export class CriterionLedger {
	private readonly rows = new Map<string, CriterionRow>();
	private readonly checks: CheckRecord[] = [];
	private providerRetries = new Map<string, number>();

	constructor(criteria: readonly Criterion[], sourceUserEntry: string) {
		for (const criterion of criteria) {
			this.rows.set(criterion.id, {
				id: criterion.id,
				requirement: criterion.requirement,
				required: criterion.required,
				sourceUserEntry,
				status: "open",
				repairCycles: 0,
				unchangedFailures: 0,
			});
		}
	}

	list(): CriterionRow[] {
		return [...this.rows.values()];
	}

	applyChildClaim(_criterionId: string, _claimedPass: boolean): void {
		// A child saying tests passed changes no row.
	}

	waive(criterionId: string, userDecision: boolean): void {
		const row = this.rows.get(criterionId);
		if (!row) throw new Error(`Unknown criterion ${criterionId}`);
		if (!userDecision) throw new Error("Only a recorded user decision can waive a required criterion");
		row.status = "waived";
		row.nextAction = undefined;
	}

	recordCheck(check: CheckRecord): void {
		this.checks.push(check);
		const row = this.rows.get(check.criterionId);
		if (!row || row.status === "waived") return;
		row.snapshotDigest = check.inputDigest;
		row.verifier = "deterministic";
		if (check.exitStatus === 0) {
			row.status = "passed";
			row.nextAction = undefined;
			row.unchangedFailures = 0;
			return;
		}
		this.noteFailure(row, `${check.criterionId}:${check.invocation}:${check.inputDigest}:${check.exitStatus}`);
	}

	invalidate(changedDigests: ReadonlySet<string>): void {
		for (const row of this.rows.values()) {
			if (row.status === "waived") continue;
			if (!row.snapshotDigest || changedDigests.has(row.snapshotDigest) || changedDigests.size === 0) {
				if (row.status === "passed" || row.status === "failed") {
					row.status = "open";
					row.nextAction = "recheck";
				}
			}
		}
	}

	recordReview(finding: ReviewFinding): void {
		const row = this.rows.get(finding.criterionId);
		if (!row) return;
		if (!finding.evidence.trim()) {
			row.status = "unknown";
			row.nextAction = "reviewer objection lacked evidence";
			return;
		}
		this.noteFailure(row, `${finding.criterionId}:${finding.objection}:${finding.evidence}`);
		row.verifier = "reviewer";
	}

	markUnknown(criterionId: string, reason: string): void {
		const row = this.rows.get(criterionId);
		if (!row || row.status === "waived") return;
		row.status = "unknown";
		row.nextAction = reason;
	}

	noteProviderFailure(criterionId: string): boolean {
		const used = this.providerRetries.get(criterionId) ?? 0;
		if (used >= 1) return false;
		this.providerRetries.set(criterionId, used + 1);
		return true;
	}

	canComplete(pendingRequired: boolean, blockingFinding: boolean): boolean {
		if (pendingRequired || blockingFinding) return false;
		return [...this.rows.values()].every(
			(row) => !row.required || row.status === "passed" || row.status === "waived",
		);
	}

	needsFreshReview(policy: "off" | "on-risk" | "required"): boolean {
		if (policy === "off") return false;
		if (policy === "required") return true;
		return [...this.rows.values()].some((row) => row.required && row.status !== "passed" && row.status !== "waived");
	}

	private noteFailure(row: CriterionRow, key: string): void {
		if (row.lastFailureKey === key) row.unchangedFailures += 1;
		else {
			row.lastFailureKey = key;
			row.unchangedFailures = 1;
		}
		row.repairCycles += 1;
		if (row.unchangedFailures >= 2 || row.repairCycles >= 2) {
			row.status = "failed";
			row.nextAction = "stop-repair";
			return;
		}
		row.status = "failed";
		row.nextAction = "repair";
	}
}

export function requiredChildPending(records: readonly AttemptRecord[]): boolean {
	return records.some(
		(record) =>
			record.assignment.criteria.some((criterion) => criterion.required) &&
			(record.state === "queued" ||
				record.state === "running" ||
				record.state === "checking" ||
				record.state === "ready"),
	);
}

export function reviewerPrompt(input: {
	objective: string;
	constraints: readonly string[];
	criteria: readonly Criterion[];
	diff: string;
}): string {
	return [
		`Objective: ${input.objective}`,
		`Constraints: ${input.constraints.join("; ") || "(none)"}`,
		`Criteria: ${input.criteria.map((criterion) => `${criterion.id}: ${criterion.requirement}`).join("; ")}`,
		"Inspect the current snapshot. Report the smallest counterexample with a file range.",
		"Do not use the implementer's rationale.",
		input.diff,
	].join("\n");
}
