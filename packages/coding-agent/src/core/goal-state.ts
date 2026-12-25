import { arr, compile, int, lit, obj, opt, type Static, str, union } from "@knolo/schema";
import type { SessionEntry } from "./session-manager.ts";
import { type Criterion, CriterionSchema } from "./subagents/contracts.ts";

export const GOAL_ENTRY_TYPE = "knolo.goal.v1";

export const GoalRecordSchema = obj({
	goalId: str({ minLength: 1 }),
	revision: int({ minimum: 1 }),
	originatingUserEntry: str({ minLength: 1 }),
	objective: str({ minLength: 1, maxLength: 4000 }),
	constraints: arr(str({ minLength: 1, maxLength: 500 }), { maxItems: 16 }),
	state: union([lit("active"), lit("paused"), lit("completed")]),
	criteria: arr(CriterionSchema, { maxItems: 8 }),
	supersededIds: arr(str({ minLength: 1 }), { maxItems: 32 }),
	intentRevision: opt(int({ minimum: 1 })),
	criterionRevision: opt(int({ minimum: 0 })),
});
export type GoalRecord = Static<typeof GoalRecordSchema>;

const GoalValidator = compile(GoalRecordSchema);

export function parseGoalRecord(value: unknown): GoalRecord | undefined {
	const result = GoalValidator.validate(value);
	return result.ok ? result.value : undefined;
}

export function foldGoalState(entries: readonly SessionEntry[]): GoalRecord | undefined {
	let current: GoalRecord | undefined;
	for (const entry of entries) {
		if (entry.type !== "custom" || entry.customType !== GOAL_ENTRY_TYPE) continue;
		const record = parseGoalRecord(entry.data);
		if (!record) continue;
		if (!current || record.revision >= current.revision) current = record;
	}
	return current;
}

export function buildGoalReminder(
	goal: GoalRecord | undefined,
	ledger?: ReadonlyArray<{ id: string; required: boolean; status: string; nextAction?: string }>,
): string | undefined {
	if (!goal || goal.state !== "active") return undefined;
	const open = (ledger ?? goal.criteria.map((criterion) => ({ ...criterion, status: "open", nextAction: undefined })))
		.filter((criterion) => criterion.required && criterion.status !== "passed" && criterion.status !== "waived")
		.map((criterion) => criterion.id);
	const blocker = ledger?.find(
		(criterion) => criterion.required && criterion.status !== "passed" && criterion.status !== "waived",
	);
	const lines = [
		`Current goal revision ${goal.revision}: ${goal.objective}`,
		goal.constraints.length > 0 ? `Constraints: ${goal.constraints.join("; ")}` : undefined,
		open.length > 0 ? `Open required checks: ${open.join(", ")}` : undefined,
		blocker?.nextAction ? `Next unresolved blocker: ${blocker.id} (${blocker.nextAction})` : undefined,
	].filter((line): line is string => Boolean(line));
	return lines.join("\n");
}

export function nextGoalRecord(input: {
	previous?: GoalRecord;
	originatingUserEntry: string;
	objective: string;
	constraints?: string[];
	criteria?: Criterion[];
	state?: GoalRecord["state"];
	intentChanged?: boolean;
	criteriaChanged?: boolean;
}): GoalRecord {
	const previous = input.previous;
	const criteria = input.criteria ?? previous?.criteria ?? [];
	if (criteria.length > 8) {
		throw new Error("Managed work supports at most 8 criteria");
	}
	const criteriaChanged =
		input.criteriaChanged ?? JSON.stringify(criteria) !== JSON.stringify(previous?.criteria ?? []);
	const intentChanged = input.intentChanged ?? (!previous || input.objective !== previous.objective);
	return {
		goalId: previous?.goalId ?? `goal-${input.originatingUserEntry}`,
		revision: (previous?.revision ?? 0) + 1,
		originatingUserEntry: previous?.originatingUserEntry ?? input.originatingUserEntry,
		objective: input.objective,
		constraints: input.constraints ?? previous?.constraints ?? [],
		state: input.state ?? previous?.state ?? "active",
		criteria,
		supersededIds: previous ? [...previous.supersededIds, `${previous.goalId}:${previous.revision}`] : [],
		intentRevision: (previous?.intentRevision ?? previous?.revision ?? 0) + (intentChanged || !previous ? 1 : 0) || 1,
		criterionRevision: (previous?.criterionRevision ?? 0) + (criteriaChanged ? 1 : 0),
	};
}
