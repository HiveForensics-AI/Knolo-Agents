import { loadRunLog } from "./load.ts";
import { isKnoloRetrievalTool } from "./retrieval.ts";

export type RecordedRunVerifyReport =
	| {
			ok: true;
			runId: string;
			entries: number;
			runRoot: string;
			redactions: number;
			signed: boolean;
			anchored: boolean;
			incomplete: boolean;
	  }
	| {
			ok: false;
			seq: number | null;
			code: string;
			message: string;
	  };

export async function verifyRecordedRunLog(
	dir: string,
	options: {
		missingRetrievals?: readonly string[];
		strictRetrieval?: boolean;
		receipts?: string;
		packs?: string;
		answer?: string;
	} = {},
): Promise<RecordedRunVerifyReport> {
	const { readRunLog, verifyRunLog } = await loadRunLog();
	const report = await verifyRunLog(dir, {
		requireLinkedEvidence: false,
		skipCheckpoints: true,
		receipts: options.receipts,
		packs: options.packs,
		answer: options.answer,
	});
	if (!report.ok) return report;
	if (options.strictRetrieval !== false && (options.missingRetrievals?.length ?? 0) > 0) {
		return {
			ok: false,
			seq: null,
			code: "RETRIEVAL_RECEIPT_MISSING",
			message: `Knolo retrieval results lacked receipts: ${options.missingRetrievals!.join(", ")}`,
		};
	}
	const entries = await readRunLog(dir);
	const deniedCalls = new Set(
		entries
			.filter((entry) => entry.kind === "approval" && entry.data.decision === "deny")
			.map((entry) => String(entry.data.callId ?? "")),
	);
	const retrievalTools = entries.filter(
		(entry) =>
			entry.kind === "tool.call" &&
			isKnoloRetrievalTool(String(entry.data.tool ?? "")) &&
			!deniedCalls.has(String(entry.data.callId ?? "")),
	);
	const retrievals = entries.filter((entry) => entry.kind === "retrieval");
	if (options.strictRetrieval !== false && retrievalTools.length > retrievals.length) {
		return {
			ok: false,
			seq: null,
			code: "RETRIEVAL_RECEIPT_MISSING",
			message: "A Knolo retrieval tool result has no linked receipt.",
		};
	}
	return report;
}
