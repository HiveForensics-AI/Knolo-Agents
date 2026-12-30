import type { Criterion } from "./contracts.ts";
import type { AttemptRecord } from "./coordinator.ts";

export const CRITERION_ENTRY_TYPE = "knolo.criterion.v1";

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
	checkVerdict?: "pass" | "fail" | "unknown";
	checkDigest?: string;
	reviewVerdict?: "pass" | "fail" | "unknown";
	reviewDigest?: string;
	reviewCoverage?: "declared" | "workspace" | "incomplete";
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
	private blockingFinding = false;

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

	checksRun(): CheckRecord[] {
		return [...this.checks];
	}

	restore(
		rows: readonly CriterionRow[],
		checks: readonly CheckRecord[] = [],
		providerRetries: Readonly<Record<string, number>> = {},
	): void {
		for (const row of rows) {
			const current = this.rows.get(row.id);
			if (!current || current.requirement !== row.requirement || current.required !== row.required) continue;
			current.status = row.status;
			current.snapshotDigest = row.snapshotDigest;
			current.verifier = row.verifier;
			current.nextAction = row.nextAction;
			current.repairCycles = row.repairCycles;
			current.lastFailureKey = row.lastFailureKey;
			current.unchangedFailures = row.unchangedFailures;
			current.checkVerdict = row.checkVerdict;
			current.checkDigest = row.checkDigest;
			current.reviewVerdict = row.reviewVerdict;
			current.reviewDigest = row.reviewDigest;
			current.reviewCoverage = row.reviewCoverage;
		}
		this.checks.push(...checks);
		for (const [taskId, count] of Object.entries(providerRetries)) {
			if (typeof count === "number" && count > 0) this.providerRetries.set(taskId, count);
		}
		this.blockingFinding = [...this.rows.values()].some(
			(row) => row.required && row.verifier === "reviewer" && (row.status === "failed" || row.status === "unknown"),
		);
	}

	providerRetryCounts(): Record<string, number> {
		return Object.fromEntries(this.providerRetries);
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
		this.blockingFinding = this.hasBlockingFinding();
	}

	recordCheck(check: CheckRecord): void {
		this.checks.push(check);
		const row = this.rows.get(check.criterionId);
		if (!row || row.status === "waived") return;
		row.snapshotDigest = check.inputDigest;
		row.checkDigest = check.inputDigest;
		row.checkVerdict = check.exitStatus === 0 ? "pass" : "fail";
		if (row.reviewVerdict === "fail" || row.reviewVerdict === "unknown") {
			return;
		}
		if (row.verifier === "reviewer" && (row.status === "failed" || row.status === "unknown")) {
			return;
		}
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
				if (row.status === "passed" || row.status === "failed" || row.status === "unknown") {
					row.status = "open";
					row.nextAction = "recheck";
					row.checkVerdict = undefined;
					row.reviewVerdict = undefined;
					row.reviewDigest = undefined;
				}
			}
		}
		this.blockingFinding = this.hasBlockingFinding();
	}

	invalidateIfDigestChanged(currentDigest: string): void {
		const stale = new Set<string>();
		for (const row of this.rows.values()) {
			if (row.snapshotDigest && row.snapshotDigest !== currentDigest) stale.add(row.snapshotDigest);
		}
		if (stale.size > 0) this.invalidate(stale);
	}

	clearReview(criterionId: string): void {
		const row = this.rows.get(criterionId);
		if (!row || row.status === "waived") return;
		row.reviewVerdict = undefined;
		row.reviewDigest = undefined;
		row.reviewCoverage = undefined;
		if (row.checkVerdict !== "pass") {
			row.status = "open";
			row.nextAction = "review";
		}
		this.blockingFinding = this.hasBlockingFinding();
	}

	clearCheck(criterionId: string): void {
		const row = this.rows.get(criterionId);
		if (!row || row.status === "waived") return;
		row.checkVerdict = undefined;
		row.checkDigest = undefined;
		row.snapshotDigest = undefined;
		if (row.reviewVerdict === "fail" || row.reviewVerdict === "unknown") {
			this.blockingFinding = this.hasBlockingFinding();
			return;
		}
		row.status = "open";
		row.nextAction = "recheck";
		this.blockingFinding = this.hasBlockingFinding();
	}

	invalidateCriteria(ids: ReadonlySet<string>): void {
		for (const row of this.rows.values()) {
			if (!ids.has(row.id) || row.status === "waived") continue;
			if (row.status === "passed" || row.status === "failed" || row.status === "unknown") {
				row.status = "open";
				row.nextAction = "recheck";
				row.checkVerdict = undefined;
				row.reviewVerdict = undefined;
				row.reviewDigest = undefined;
			}
		}
		this.blockingFinding = this.hasBlockingFinding();
	}

	recordReview(finding: ReviewFinding, inputDigest?: string): void {
		const row = this.rows.get(finding.criterionId);
		if (!row) return;
		if (!finding.evidence.trim()) {
			row.status = "unknown";
			row.nextAction = "reviewer objection lacked evidence";
			if (row.required) this.blockingFinding = true;
			return;
		}
		this.noteFailure(row, `${finding.criterionId}:${finding.objection}:${finding.evidence}`);
		row.verifier = "reviewer";
		row.reviewVerdict = "fail";
		if (inputDigest) row.reviewDigest = inputDigest;
		if (row.required) this.blockingFinding = true;
	}

	recordReviewPass(
		criterionId: string,
		evidence: string,
		inputDigest: string,
		options: { registeredCheck?: boolean; coverage?: CriterionRow["reviewCoverage"] } = {},
	): void {
		const row = this.rows.get(criterionId);
		if (!row || row.status === "waived") return;
		if (!evidence.trim()) {
			this.markUnknown(criterionId, "reviewer pass lacked evidence");
			return;
		}
		row.reviewDigest = inputDigest;
		row.reviewVerdict = "pass";
		row.reviewCoverage = options.coverage ?? row.reviewCoverage ?? "workspace";
		if (options.registeredCheck && row.checkVerdict !== "pass") {
			row.nextAction = row.nextAction ?? "check";
			this.blockingFinding = this.hasBlockingFinding();
			return;
		}
		row.status = "passed";
		row.verifier = options.registeredCheck ? "deterministic" : "reviewer";
		row.snapshotDigest = inputDigest;
		row.nextAction = undefined;
		row.unchangedFailures = 0;
		this.blockingFinding = this.hasBlockingFinding();
	}

	markUnknown(criterionId: string, reason: string): void {
		const row = this.rows.get(criterionId);
		if (!row || row.status === "waived") return;
		row.status = "unknown";
		row.nextAction = reason;
		if (reason.includes("review")) row.reviewVerdict = "unknown";
		else row.checkVerdict = "unknown";
	}

	canRetryProviderFailure(taskId: string): boolean {
		return (this.providerRetries.get(taskId) ?? 0) < 1;
	}

	noteProviderFailure(taskId: string): boolean {
		if (!this.canRetryProviderFailure(taskId)) return false;
		this.providerRetries.set(taskId, (this.providerRetries.get(taskId) ?? 0) + 1);
		return true;
	}

	canComplete(pendingRequired: boolean, blockingFinding = this.blockingFinding): boolean {
		if (pendingRequired || blockingFinding) return false;
		return [...this.rows.values()].every(
			(row) => !row.required || row.status === "passed" || row.status === "waived",
		);
	}

	hasBlockingFinding(): boolean {
		return [...this.rows.values()].some(
			(row) => row.required && row.verifier === "reviewer" && (row.status === "failed" || row.status === "unknown"),
		);
	}

	repairStopped(): boolean {
		const required = [...this.rows.values()].filter((row) => row.required);
		if (required.length === 0) return false;
		return required.every(
			(row) =>
				row.status === "passed" ||
				row.status === "waived" ||
				row.nextAction === "stop-repair" ||
				(row.status === "unknown" && Boolean(row.nextAction)),
		);
	}

	needsFreshReview(policy: "off" | "on-risk" | "required"): boolean {
		if (policy === "off") return false;
		if (policy === "required") {
			return [...this.rows.values()].some((row) => row.required && row.status !== "waived");
		}
		return [...this.rows.values()].some(
			(row) => row.required && (row.status === "failed" || row.status === "unknown"),
		);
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

export function applyReviewerSubmission(
	ledger: CriterionLedger,
	findings: ReadonlyArray<{
		criterionId: string;
		assessment: string;
		observation: string;
		readIds: readonly string[];
	}>,
	inputDigest: string | ((criterionId: string) => string),
	registeredChecks: ReadonlySet<string>,
	coverage: CriterionRow["reviewCoverage"] = "workspace",
): void {
	for (const finding of findings) {
		const evidence = finding.readIds.length > 0 ? `${finding.observation} [${finding.readIds.join(", ")}]` : "";
		if (finding.assessment === "contradicts") {
			ledger.recordReview(
				{
					criterionId: finding.criterionId,
					objection: finding.observation,
					evidence,
				},
				typeof inputDigest === "function" ? inputDigest(finding.criterionId) : inputDigest,
			);
			continue;
		}
		if (finding.assessment === "unknown" || !evidence) {
			ledger.markUnknown(finding.criterionId, "reviewer evidence missing");
			continue;
		}
		ledger.recordReviewPass(
			finding.criterionId,
			evidence,
			typeof inputDigest === "function" ? inputDigest(finding.criterionId) : inputDigest,
			{
				registeredCheck: registeredChecks.has(finding.criterionId),
				coverage,
			},
		);
	}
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
