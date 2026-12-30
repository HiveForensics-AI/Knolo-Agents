import { arr, bool, compile, int, lit, obj, type Static, str, union } from "@knolo/schema";

export const SUBAGENT_LIMITS = {
	maxCriteria: 8,
	maxFindings: 8,
	maxReadIdsPerFinding: 4,
	maxBlockers: 4,
	maxSubmissionBytes: 8 * 1024,
	maxSnapshotFiles: 256,
	maxSnapshotBytes: 2 * 1024 * 1024,
	maxSearchMatches: 50,
	maxReadBytes: 32 * 1024,
	maxSnapshotReads: 64,
	maxQuestionChars: 64_000,
} as const;

export const RoleSchema = union([lit("scout"), lit("planner"), lit("reviewer")]);
export type Role = Static<typeof RoleSchema>;

export const CriterionSchema = obj({
	id: str({ minLength: 1, maxLength: 64 }),
	requirement: str({ minLength: 1, maxLength: 500 }),
	required: bool(),
});
export type Criterion = Static<typeof CriterionSchema>;

export const AssignmentSchema = obj({
	taskId: str({ minLength: 1 }),
	attempt: int({ minimum: 1 }),
	parentSessionId: str({ minLength: 1 }),
	anchorEntryId: str({ minLength: 1 }),
	goalRevision: int({ minimum: 0 }),
	snapshotId: str({ minLength: 1 }),
	role: RoleSchema,
	question: str({ minLength: 1, maxLength: SUBAGENT_LIMITS.maxQuestionChars }),
	criteria: arr(CriterionSchema, { maxItems: SUBAGENT_LIMITS.maxCriteria }),
	scope: arr(str({ minLength: 1 }), { maxItems: 64 }),
	deadlineMs: int({ minimum: 1 }),
	maxTurns: int({ minimum: 1 }),
});
export type Assignment = Static<typeof AssignmentSchema>;

export const FindingSchema = obj({
	criterionId: str({ minLength: 1 }),
	assessment: union([lit("supports"), lit("contradicts"), lit("unknown")]),
	observation: str({ minLength: 1, maxLength: 2000 }),
	readIds: arr(str({ minLength: 1 }), { maxItems: SUBAGENT_LIMITS.maxReadIdsPerFinding }),
});
export type Finding = Static<typeof FindingSchema>;

export const SubmissionSchema = obj({
	summary: str({ minLength: 1, maxLength: 2000 }),
	findings: arr(FindingSchema, { maxItems: SUBAGENT_LIMITS.maxFindings }),
	blockers: arr(str({ minLength: 1, maxLength: 500 }), { maxItems: SUBAGENT_LIMITS.maxBlockers }),
});
export type Submission = Static<typeof SubmissionSchema>;

export type AttemptOutcome =
	| { kind: "reported"; report: Submission }
	| {
			kind: "failed";
			reason: "protocol" | "provider" | "truncated" | "incomplete" | "deadline" | "budget" | "interrupted";
	  }
	| { kind: "cancelled" | "superseded" };

export const AssignmentValidator = compile(AssignmentSchema);
export const SubmissionValidator = compile(SubmissionSchema);

export function parseAssignment(value: unknown): Assignment {
	const result = AssignmentValidator.validate(value);
	if (!result.ok) throw new Error("Invalid assignment");
	return result.value;
}

export function subagentInputKey(input: { role: string; question: string; criteria: unknown; scope: unknown }): string {
	return JSON.stringify({
		role: input.role,
		question: input.question,
		criteria: input.criteria,
		scope: input.scope,
	});
}

export function parseSubmission(value: unknown): Submission {
	const bytes = Buffer.byteLength(JSON.stringify(value), "utf8");
	if (bytes > SUBAGENT_LIMITS.maxSubmissionBytes) {
		throw new Error(`Submission exceeds ${SUBAGENT_LIMITS.maxSubmissionBytes} bytes`);
	}
	const result = SubmissionValidator.validate(value);
	if (!result.ok) throw new Error("Invalid submission");
	return result.value;
}
