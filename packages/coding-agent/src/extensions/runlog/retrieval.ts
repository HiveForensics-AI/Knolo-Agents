export interface RetrievalLink {
	receiptId: string;
	receiptDigest: string;
	packDigest: string;
	packDigestType: "image-bytes" | "pack-state";
	stateRoot?: string;
	journalSeq?: number;
}

const DIGEST = /^sha256-[a-f0-9]{64}$/;

export function isKnoloRetrievalTool(toolName: string): boolean {
	const name = toolName.toLowerCase();
	return (
		name === "knolo" ||
		name === "knolo_query" ||
		name === "query" ||
		name.includes("knolo") ||
		name.includes("retriev")
	);
}

export function extractRetrievalLink(result: {
	details?: unknown;
	structuredContent?: unknown;
	content?: unknown;
}): RetrievalLink | undefined {
	return readLink(result.structuredContent) ?? readLink(result.details) ?? readLink(result.content) ?? undefined;
}

function readLink(value: unknown): RetrievalLink | undefined {
	if (!value || typeof value !== "object") return undefined;
	if (Array.isArray(value)) {
		for (const item of value) {
			const nested = readLink(item);
			if (nested) return nested;
		}
		return undefined;
	}
	const record = value as Record<string, unknown>;
	const nested = record.receipt ?? record.retrieval ?? record.evidence ?? record.structuredContent;
	if (nested && nested !== value) {
		const fromNested = readLink(nested);
		if (fromNested) {
			return {
				...fromNested,
				packDigest: fromNested.packDigest || digestOf(record.packDigest) || "",
				packDigestType: fromNested.packDigestType,
			};
		}
	}
	const receiptId = stringOf(record.receiptId) ?? stringOf(record.id);
	const receiptDigest = digestOf(record.receiptDigest) ?? digestOf(record.digest);
	const packDigest = digestOf(record.packDigest);
	const packDigestType =
		record.packDigestType === "pack-state"
			? "pack-state"
			: record.packDigestType === "image-bytes"
				? "image-bytes"
				: undefined;
	if (!receiptId || !receiptDigest || !packDigest || !packDigestType) return undefined;
	const link: RetrievalLink = { receiptId, receiptDigest, packDigest, packDigestType };
	const stateRoot = digestOf(record.stateRoot);
	if (stateRoot) link.stateRoot = stateRoot;
	if (typeof record.journalSeq === "number" && Number.isSafeInteger(record.journalSeq) && record.journalSeq >= 0) {
		link.journalSeq = record.journalSeq;
	}
	return link;
}

function stringOf(value: unknown): string | undefined {
	return typeof value === "string" && value.trim() ? value : undefined;
}

function digestOf(value: unknown): string | undefined {
	return typeof value === "string" && DIGEST.test(value) ? value : undefined;
}
