import { arr, compile, int, lit, obj, type Static, str, union } from "@knolo/schema";
import type { SessionEntry } from "../session-manager.ts";
import {
	type Assignment,
	AssignmentSchema,
	type AttemptOutcome,
	parseSubmission,
	SUBAGENT_LIMITS,
	SubmissionSchema,
	subagentInputKey,
} from "./contracts.ts";
import type { AttemptRecord } from "./coordinator.ts";
import type { SnapshotRead } from "./snapshot.ts";

export const SUBAGENT_ENTRY_TYPE = "knolo.subagent.v1";
export const SUBAGENT_DELIVERY_TYPE = "knolo.subagent.delivery.v1";

const AttemptStateSchema = union([
	lit("queued"),
	lit("running"),
	lit("checking"),
	lit("ready"),
	lit("delivered"),
	lit("cancelled"),
	lit("failed"),
	lit("superseded"),
	lit("interrupted"),
]);

const SnapshotReadSchema = obj({
	readId: str({ minLength: 1 }),
	path: str({ minLength: 1 }),
	start: int({ minimum: 0 }),
	end: int({ minimum: 0 }),
	digest: str({ minLength: 1 }),
	text: str({ maxLength: 32 * 1024 }),
});

export const SubagentJournalRecordSchema = obj({
	kind: union([lit("attempt"), lit("result")]),
	assignment: AssignmentSchema,
	callId: str({ minLength: 1 }),
	state: AttemptStateSchema,
	reason: str({ maxLength: 500 }),
	report: SubmissionSchema,
	deliveryId: str({ minLength: 1 }),
	writerId: str({ minLength: 1 }),
	revision: int({ minimum: 1 }),
	reads: arr(SnapshotReadSchema, { maxItems: SUBAGENT_LIMITS.maxSnapshotReads }),
});

export type SubagentJournalRecord = {
	kind: "attempt" | "result";
	assignment: Assignment;
	callId: string;
	inputKey?: string;
	state: AttemptRecord["state"] | "interrupted";
	reason?: string;
	report?: Static<typeof SubmissionSchema>;
	deliveryId?: string;
	writerId: string;
	revision: number;
	reads?: SnapshotRead[];
	snapshotDigest?: string;
	workspaceGeneration?: string;
	reviewInputDigest?: string;
	reviewCoverage?: "declared" | "workspace" | "incomplete";
	runLog?: { runId: string; runRoot?: string };
};

const JournalValidator = compile(
	obj({
		kind: union([lit("attempt"), lit("result")]),
		assignment: AssignmentSchema,
		callId: str({ minLength: 1 }),
		state: AttemptStateSchema,
		writerId: str({ minLength: 1 }),
		revision: int({ minimum: 1 }),
	}),
);
const ReadsValidator = compile(arr(SnapshotReadSchema, { maxItems: SUBAGENT_LIMITS.maxSnapshotReads }));

export function parseJournalRecord(value: unknown): SubagentJournalRecord | undefined {
	if (!value || typeof value !== "object") return undefined;
	const raw = value as Record<string, unknown>;
	const base = JournalValidator.validate({
		kind: raw.kind,
		assignment: raw.assignment,
		callId: raw.callId,
		state: raw.state,
		writerId: raw.writerId,
		revision: raw.revision,
	});
	if (!base.ok) return undefined;
	let report: SubagentJournalRecord["report"];
	if (raw.report !== undefined) {
		try {
			report = parseSubmission(raw.report);
		} catch {
			return undefined;
		}
	}
	let reads: SnapshotRead[] | undefined;
	if (raw.reads !== undefined) {
		const boundedReads = Array.isArray(raw.reads) ? raw.reads.slice(0, SUBAGENT_LIMITS.maxSnapshotReads) : raw.reads;
		const parsedReads = ReadsValidator.validate(boundedReads);
		if (!parsedReads.ok) return undefined;
		reads = parsedReads.value;
	}
	return {
		kind: base.value.kind,
		assignment: base.value.assignment,
		callId: base.value.callId,
		inputKey: typeof raw.inputKey === "string" && raw.inputKey.length > 0 ? raw.inputKey : undefined,
		state: base.value.state,
		reason: typeof raw.reason === "string" ? raw.reason.slice(0, 500) : undefined,
		report,
		deliveryId: typeof raw.deliveryId === "string" && raw.deliveryId.length > 0 ? raw.deliveryId : undefined,
		writerId: base.value.writerId,
		revision: base.value.revision,
		reads,
		snapshotDigest:
			typeof raw.snapshotDigest === "string" && raw.snapshotDigest.length > 0 ? raw.snapshotDigest : undefined,
		workspaceGeneration:
			typeof raw.workspaceGeneration === "string" && raw.workspaceGeneration.length > 0
				? raw.workspaceGeneration
				: undefined,
		reviewInputDigest:
			typeof raw.reviewInputDigest === "string" && raw.reviewInputDigest.length > 0
				? raw.reviewInputDigest
				: undefined,
		reviewCoverage:
			raw.reviewCoverage === "declared" || raw.reviewCoverage === "workspace" || raw.reviewCoverage === "incomplete"
				? raw.reviewCoverage
				: undefined,
		runLog: readJournalRunLog(raw.runLog),
	};
}

function readJournalRunLog(value: unknown): SubagentJournalRecord["runLog"] {
	if (!value || typeof value !== "object") return undefined;
	const record = value as Record<string, unknown>;
	if (typeof record.runId !== "string" || record.runId.length === 0) return undefined;
	return {
		runId: record.runId,
		...(typeof record.runRoot === "string" && record.runRoot.length > 0 ? { runRoot: record.runRoot } : {}),
	};
}

export function deliveryIdFor(sessionId: string, assignment: Assignment, reportRevision = 1): string {
	return `${sessionId}:${assignment.anchorEntryId}:${assignment.taskId}:${assignment.attempt}:${reportRevision}`;
}

export function collectReceiptIds(entries: readonly SessionEntry[]): Set<string> {
	const ids = new Set<string>();
	for (const entry of entries) {
		if (entry.type === "custom_message" && entry.details && typeof entry.details === "object") {
			const deliveryIds = (entry.details as { deliveryIds?: unknown }).deliveryIds;
			if (Array.isArray(deliveryIds)) {
				for (const id of deliveryIds) if (typeof id === "string") ids.add(id);
			}
		}
		if (entry.type === "message" && entry.message.role === "toolResult") {
			const details = entry.message.details;
			if (details && typeof details === "object") {
				const deliveryIds = (details as { deliveryIds?: unknown }).deliveryIds;
				if (Array.isArray(deliveryIds)) {
					for (const id of deliveryIds) if (typeof id === "string") ids.add(id);
				}
			}
		}
	}
	return ids;
}

export function foldSubagentJournal(
	entries: readonly SessionEntry[],
	options: { writerId: string; now?: number },
): { records: AttemptRecord[]; receipts: Set<string>; writerConflict: boolean } {
	const latest = new Map<string, SubagentJournalRecord>();
	let writerConflict = false;
	for (const entry of entries) {
		if (entry.type !== "custom" || entry.customType !== SUBAGENT_ENTRY_TYPE) continue;
		const record = parseJournalRecord(entry.data);
		if (!record) continue;
		if (
			record.writerId !== options.writerId &&
			(record.state === "queued" || record.state === "running" || record.state === "checking")
		) {
			writerConflict = true;
		}
		const key = `${record.assignment.taskId}:${record.assignment.attempt}`;
		const previous = latest.get(key);
		if (!previous || record.revision >= previous.revision) latest.set(key, record);
	}

	const receipts = collectReceiptIds(entries);
	const records: AttemptRecord[] = [];
	for (const record of latest.values()) {
		let state = record.state === "interrupted" ? "failed" : record.state;
		let reason = record.reason;
		if (record.state === "queued" || record.state === "running" || record.state === "checking") {
			state = "failed";
			reason = "interrupted";
		}
		const deliveryId = record.deliveryId ?? deliveryIdFor(record.assignment.parentSessionId, record.assignment);
		if (receipts.has(deliveryId)) state = "delivered";
		const outcome: AttemptOutcome | undefined = record.report
			? { kind: "reported", report: record.report }
			: reason === "interrupted"
				? { kind: "failed", reason: "interrupted" }
				: undefined;
		const reads = new Map((record.reads ?? []).map((read) => [read.readId, read]));
		records.push({
			assignment: record.assignment,
			callId: record.callId,
			inputKey:
				record.inputKey && record.inputKey !== record.callId
					? record.inputKey
					: subagentInputKey(record.assignment),
			state,
			outcome,
			startedAt: options.now ?? Date.now(),
			controller: new AbortController(),
			reason,
			deliveryId,
			snapshot:
				reads.size > 0
					? {
							id: record.assignment.snapshotId,
							root: "",
							files: new Map(),
							reads,
						}
					: undefined,
			snapshotDigest: record.snapshotDigest,
			workspaceGeneration: record.workspaceGeneration,
			reviewInputDigest: record.reviewInputDigest,
			reviewCoverage: record.reviewCoverage,
		});
	}
	return { records, receipts, writerConflict };
}

export function journalPayload(
	record: AttemptRecord,
	kind: "attempt" | "result",
	writerId: string,
	revision: number,
): SubagentJournalRecord {
	return {
		kind,
		assignment: record.assignment,
		callId: record.callId,
		inputKey: record.inputKey,
		state: record.state,
		reason: record.reason,
		report: record.outcome?.kind === "reported" ? record.outcome.report : undefined,
		deliveryId: record.deliveryId,
		writerId,
		revision,
		reads: record.snapshot
			? [...record.snapshot.reads.values()].slice(0, SUBAGENT_LIMITS.maxSnapshotReads)
			: undefined,
		snapshotDigest: record.snapshotDigest,
		workspaceGeneration: record.workspaceGeneration,
		reviewInputDigest: record.reviewInputDigest,
		reviewCoverage: record.reviewCoverage,
		runLog: record.runLog,
	};
}

export function formatSubagentDelivery(record: AttemptRecord): string {
	if (record.state === "ready" && record.outcome?.kind === "reported") {
		const report = record.outcome.report;
		const findings = report.findings
			.map((finding) => {
				const reads = finding.readIds.length > 0 ? ` [${finding.readIds.join(", ")}]` : "";
				return `${finding.criterionId} ${finding.assessment}: ${finding.observation}${reads}`;
			})
			.join("\n");
		const blockers = report.blockers.length > 0 ? `Blockers: ${report.blockers.join("; ")}` : "";
		return [`${record.assignment.taskId} ready: ${report.summary}`, findings, blockers]
			.filter((line) => line.length > 0)
			.join("\n")
			.slice(0, 2000);
	}
	return `${record.assignment.taskId} ${record.state}: ${record.reason ?? record.state}`.slice(0, 500);
}
