import { type RunVerifyReportV1, readRunLog, verifyRunLog } from "@knolo/runlog";

export async function verifyRecordedRunLog(
	dir: string,
	options: {
		missingRetrievals?: readonly string[];
		strictRetrieval?: boolean;
		receipts?: string;
		packs?: string;
		answer?: string;
	} = {},
): Promise<RunVerifyReportV1> {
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
	const retrievalTools = entries.filter(
		(entry) => entry.kind === "tool.call" && isRetrievalName(String(entry.data.tool ?? "")),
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

function isRetrievalName(tool: string): boolean {
	const name = tool.toLowerCase();
	return name.includes("knolo") || name.includes("retriev") || name === "query";
}
