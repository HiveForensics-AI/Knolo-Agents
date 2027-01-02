import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { canonicalCbor, digestDomain } from "@knolo/core";
import { canonicalizeRunLogValue } from "../extensions/runlog/canonical.ts";
import { verifyRecordedRunLog } from "../extensions/runlog/verify.ts";
import type { SessionEntry, SessionHeader } from "./session-manager.ts";

export const SESSION_RUNLOG_TYPE = "knolo.runlog.v1";
export const SESSION_ENTRY_DIGEST_DOMAIN = "knolo-agent-session-entry";

export interface SessionRunLogLinkData {
	runId: string;
	runRoot?: string;
	parentSession?: string;
	parentEntryId?: string | null;
	entryId?: string;
	digest?: string;
	prev?: string | null;
}

export type SessionRunLogLinkKind = "start" | "chain" | "seal" | "fork";

export interface SessionRunLogVerifyResult {
	ok: boolean;
	status: "verified" | "failed" | "unverified";
	errors: string[];
	unchecked: string[];
}

export interface SessionRunLogHost {
	getEntries(): SessionEntry[];
	appendCustomEntry(customType: string, data?: unknown): string;
	getHeader(): SessionHeader | null;
	getLeafId(): string | null;
}

export function isSessionRunLogLink(entry: SessionEntry): boolean {
	return entry.type === "custom" && entry.customType === SESSION_RUNLOG_TYPE;
}

export function readSessionRunLogLink(entry: SessionEntry): SessionRunLogLinkData | undefined {
	if (!isSessionRunLogLink(entry) || entry.type !== "custom") return undefined;
	const data = entry.data;
	if (!data || typeof data !== "object") return undefined;
	const record = data as Record<string, unknown>;
	if (typeof record.runId !== "string" || record.runId.length === 0) return undefined;
	return {
		runId: record.runId,
		...(typeof record.runRoot === "string" ? { runRoot: record.runRoot } : {}),
		...(typeof record.parentSession === "string" ? { parentSession: record.parentSession } : {}),
		...(record.parentEntryId === null || typeof record.parentEntryId === "string"
			? { parentEntryId: record.parentEntryId }
			: {}),
		...(typeof record.entryId === "string" ? { entryId: record.entryId } : {}),
		...(typeof record.digest === "string" ? { digest: record.digest } : {}),
		...(record.prev === null || typeof record.prev === "string" ? { prev: record.prev } : {}),
	};
}

export function sessionRunLogLinkKind(link: SessionRunLogLinkData): SessionRunLogLinkKind {
	if (link.entryId && link.digest) return "chain";
	if (link.runRoot) return "seal";
	if (link.parentSession) return "fork";
	return "start";
}

export function digestSessionEntry(prev: string | null, entry: SessionEntry): string {
	return digestDomain(SESSION_ENTRY_DIGEST_DOMAIN, canonicalCbor(canonicalizeRunLogValue({ prev, entry }) as never));
}

export function lastSessionRunLogDigest(entries: readonly SessionEntry[]): string | null {
	let prev: string | null = null;
	for (const entry of entries) {
		const link = readSessionRunLogLink(entry);
		if (link && sessionRunLogLinkKind(link) === "chain" && link.digest) prev = link.digest;
	}
	return prev;
}

export function chainedSessionEntryIds(entries: readonly SessionEntry[]): Set<string> {
	const ids = new Set<string>();
	for (const entry of entries) {
		const link = readSessionRunLogLink(entry);
		if (link && sessionRunLogLinkKind(link) === "chain" && link.entryId) ids.add(link.entryId);
	}
	return ids;
}

export function lastSessionRunLogRunId(entries: readonly SessionEntry[]): string | undefined {
	for (let index = entries.length - 1; index >= 0; index--) {
		const link = readSessionRunLogLink(entries[index]!);
		if (link) return link.runId;
	}
	return undefined;
}

export function carrySessionRunLogLink(
	session: SessionRunLogHost,
	parentSession: string,
	parentEntryId: string | null,
): void {
	const links = session
		.getEntries()
		.map(readSessionRunLogLink)
		.filter((link) => link !== undefined);
	const last = links.at(-1);
	if (!last) return;
	session.appendCustomEntry(SESSION_RUNLOG_TYPE, {
		runId: last.runId,
		parentSession,
		parentEntryId,
	});
}

export function findRunLogDirs(roots: readonly string[], runId: string): string[] {
	const found: string[] = [];
	for (const root of roots) {
		if (!root || !existsSync(root)) continue;
		if (runLogMatches(root, runId)) found.push(root);
		let names: string[] = [];
		try {
			names = readdirSync(root);
		} catch {
			continue;
		}
		for (const name of names) {
			const dir = join(root, name);
			if (runLogMatches(dir, runId)) found.push(dir);
		}
	}
	return found;
}

export async function verifySessionRunLog(options: {
	sessionFile: string;
	runLogs?: readonly string[];
}): Promise<SessionRunLogVerifyResult> {
	const errors: string[] = [];
	const unchecked: string[] = [];
	let entries: Array<SessionHeader | SessionEntry>;
	try {
		entries = readSessionFile(options.sessionFile);
	} catch (error) {
		return failed([error instanceof Error ? error.message : String(error)]);
	}
	const header = entries.find((entry): entry is SessionHeader => entry.type === "session");
	const sessionEntries = entries.filter((entry): entry is SessionEntry => entry.type !== "session");
	const links = sessionEntries.map(readSessionRunLogLink).filter((link) => link !== undefined);
	if (links.length === 0) {
		return { ok: true, status: "unverified", errors: [], unchecked: [] };
	}

	const content = sessionEntries.filter((entry) => !isSessionRunLogLink(entry));
	const chain = links.filter((link) => sessionRunLogLinkKind(link) === "chain");
	if (chain.length !== content.length) {
		errors.push(
			`Session hash chain covers ${chain.length} entries, but the session has ${content.length} recorded entries.`,
		);
	}
	let prev: string | null = null;
	for (let index = 0; index < content.length; index++) {
		const entry = content[index]!;
		const link = chain[index];
		if (!link) {
			errors.push(`Session entry ${entry.id} has no hash-chain record.`);
			continue;
		}
		if (link.entryId !== entry.id) {
			errors.push(`Session hash chain expected entry ${entry.id}, found ${link.entryId}.`);
		}
		const digest = digestSessionEntry(prev, entry);
		if (link.prev !== prev || link.digest !== digest) {
			errors.push(`Session entry ${entry.id} does not match its hash-chain record.`);
		}
		prev = digest;
	}

	const starts = links.filter((link) => sessionRunLogLinkKind(link) === "start");
	const seals = new Map(
		links.filter((link) => sessionRunLogLinkKind(link) === "seal").map((link) => [link.runId, link.runRoot!]),
	);
	if (starts.length === 0) {
		errors.push("Recorded session is missing a run-log start link.");
	}
	const runIds = [...new Set(starts.map((link) => link.runId))];
	const searchRoots = [
		...(options.runLogs ?? []),
		header?.cwd ? join(header.cwd, ".knolo-agent", "runlogs") : "",
	].filter((root, index, all) => root.length > 0 && all.indexOf(root) === index);
	for (const runId of runIds) {
		const runRoot = seals.get(runId);
		if (!runRoot) {
			errors.push(`Run ${runId} has no session run-root seal.`);
			continue;
		}
		const dirs = findRunLogDirs(searchRoots, runId);
		if (dirs.length === 0) {
			errors.push(`No run log found for ${runId}.`);
			continue;
		}
		const report = await verifyRecordedRunLog(dirs[0]!, { strictRetrieval: false });
		if (!report.ok) {
			errors.push(`Run log ${runId} failed verification: ${report.code}: ${report.message}`);
			continue;
		}
		if (report.runRoot !== runRoot) {
			errors.push(`Run ${runId} root does not match the session seal.`);
		}
		if (report.incomplete) {
			errors.push(`Run log ${runId} is incomplete.`);
		}
		for (const item of readRedactions(dirs[0]!)) {
			unchecked.push(`Run ${runId} seq ${item.seq} field ${item.field} cannot be checked against the session.`);
		}
	}

	if (errors.length > 0) return failed(errors, unchecked);
	return { ok: true, status: "verified", errors: [], unchecked };
}

function failed(errors: string[], unchecked: string[] = []): SessionRunLogVerifyResult {
	return { ok: false, status: "failed", errors, unchecked };
}

function readSessionFile(sessionFile: string): Array<SessionHeader | SessionEntry> {
	const text = readFileSync(sessionFile, "utf8");
	if (text.length === 0) throw new Error(`Session file is empty: ${sessionFile}`);
	return text
		.split("\n")
		.filter((line) => line.trim().length > 0)
		.map((line) => JSON.parse(line) as SessionHeader | SessionEntry);
}

function runLogMatches(dir: string, runId: string): boolean {
	const file = join(dir, "run.jsonl");
	if (!existsSync(file)) return false;
	try {
		const first = readFileSync(file, "utf8")
			.split("\n")
			.find((line) => line.trim().length > 0);
		if (!first) return false;
		const entry = JSON.parse(first) as { runId?: unknown };
		return entry.runId === runId;
	} catch {
		return false;
	}
}

function readRedactions(dir: string): Array<{ seq: number; field: string }> {
	const file = join(dir, "run.redactions.jsonl");
	if (!existsSync(file)) return [];
	return readFileSync(file, "utf8")
		.split("\n")
		.filter((line) => line.trim().length > 0)
		.map((line) => JSON.parse(line) as { seq: number; field: string });
}
