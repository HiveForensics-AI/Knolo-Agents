import { type Assignment, parseSubmission, type Submission } from "./contracts.ts";
import type { Snapshot } from "./snapshot.ts";

export type ReportAcceptance =
	| { ok: true; report: Submission }
	| { ok: false; error: string; correctionAllowed: boolean };

export function acceptSubmission(
	assignment: Assignment,
	snapshot: Snapshot,
	toolCalls: ReadonlyArray<{ name: string }>,
	raw: unknown,
	correctionUsed: boolean,
): ReportAcceptance {
	if (toolCalls.length !== 1 || toolCalls[0]?.name !== "submit_report") {
		return { ok: false, error: "The final turn must contain only submit_report", correctionAllowed: !correctionUsed };
	}
	let report: Submission;
	try {
		report = parseSubmission(raw);
	} catch (error) {
		return {
			ok: false,
			error: error instanceof Error ? error.message : "Invalid submission",
			correctionAllowed: !correctionUsed,
		};
	}

	const assigned = new Set(assignment.criteria.map((criterion) => criterion.id));
	const seen = new Set<string>();
	for (const finding of report.findings) {
		if (!assigned.has(finding.criterionId)) {
			return { ok: false, error: `Unknown criterion ${finding.criterionId}`, correctionAllowed: !correctionUsed };
		}
		if (seen.has(finding.criterionId)) {
			return { ok: false, error: `Duplicate criterion ${finding.criterionId}`, correctionAllowed: !correctionUsed };
		}
		seen.add(finding.criterionId);
		if (finding.assessment !== "unknown" && finding.readIds.length === 0) {
			return {
				ok: false,
				error: `Criterion ${finding.criterionId} needs a read reference`,
				correctionAllowed: !correctionUsed,
			};
		}
		for (const readId of finding.readIds) {
			if (!snapshot.reads.has(readId)) {
				return { ok: false, error: `Unknown read ${readId}`, correctionAllowed: !correctionUsed };
			}
		}
	}
	for (const criterion of assignment.criteria) {
		if (!seen.has(criterion.id)) {
			return { ok: false, error: `Missing criterion ${criterion.id}`, correctionAllowed: !correctionUsed };
		}
	}
	return { ok: true, report };
}
