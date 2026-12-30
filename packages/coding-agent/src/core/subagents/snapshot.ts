import { createHash, randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { lstat, open, readdir, realpath } from "node:fs/promises";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { SUBAGENT_LIMITS } from "./contracts.ts";

export type SnapshotFile = {
	path: string;
	digest: string;
	bytes: Buffer;
};

export type SnapshotRead = {
	readId: string;
	path: string;
	start: number;
	end: number;
	digest: string;
	text: string;
};

export type Snapshot = {
	id: string;
	root: string;
	files: Map<string, SnapshotFile>;
	reads: Map<string, SnapshotRead>;
};

const SECRET_NAME =
	/(^|\/)(\.env(\..+)?|credentials|secrets?|id_rsa|id_dsa|id_ecdsa|id_ed25519|.*\.(pem|key|p12|pfx)|.*\.npmrc|\.netrc|\.git-credentials)$/i;
const EMPTY_BYTES = Buffer.alloc(0);

export function isRestrictedSnapshotPath(path: string): boolean {
	return SECRET_NAME.test(path);
}

type WalkOptions = {
	scope: readonly string[];
	refuseRestricted: boolean;
	retainBytes: boolean;
	fileCapError: string;
	byteCapError: string;
};

function toPosix(path: string): string {
	return path.split(sep).join("/");
}

function assertRelativeSafe(root: string, requested: string): string {
	if (!requested || requested.includes("\0")) throw new Error("Invalid snapshot path");
	if (requested.split(/[\\/]/).includes("..")) throw new Error("Snapshot path escapes the authorized root");
	if (isAbsolute(requested)) throw new Error("Snapshot paths must be root-relative");
	const resolved = resolve(root, requested);
	const rel = relative(root, resolved);
	if (!rel || rel.startsWith("..") || isAbsolute(rel)) throw new Error("Snapshot path escapes the authorized root");
	return toPosix(rel);
}

function inScope(path: string, scope: readonly string[]): boolean {
	if (scope.length === 0) return true;
	return scope.some((entry) => path === entry || path.startsWith(`${entry.replace(/\/$/, "")}/`));
}

function directoryMayContainScope(path: string, scope: readonly string[]): boolean {
	if (scope.length === 0) return true;
	return scope.some((entry) => {
		const normalized = entry.replace(/\/$/, "");
		return (
			normalized === "*" ||
			path === normalized ||
			path.startsWith(`${normalized}/`) ||
			normalized.startsWith(`${path}/`)
		);
	});
}

async function readAuthorizedFile(
	root: string,
	relativePath: string,
	retainBytes: boolean,
): Promise<SnapshotFile & { size: number }> {
	const absolute = join(root, relativePath);
	const before = await lstat(absolute);
	if (before.isSymbolicLink()) throw new Error(`Refusing symlink: ${relativePath}`);
	if (!before.isFile()) throw new Error(`Refusing special file: ${relativePath}`);
	const handle = await open(absolute, constants.O_RDONLY | constants.O_NOFOLLOW);
	try {
		const after = await handle.stat();
		if (after.ino !== before.ino || after.dev !== before.dev || after.size !== before.size) {
			throw new Error(`Snapshot race detected for ${relativePath}`);
		}
		const bytes = await handle.readFile();
		return {
			path: relativePath,
			digest: createHash("sha256").update(bytes).digest("hex"),
			bytes: retainBytes ? bytes : EMPTY_BYTES,
			size: bytes.length,
		};
	} finally {
		await handle.close();
	}
}

async function walk(
	root: string,
	current: string,
	options: WalkOptions,
	files: Map<string, SnapshotFile>,
	total: { bytes: number },
): Promise<void> {
	const entries = await readdir(current, { withFileTypes: true });
	for (const entry of entries) {
		if (entry.name === ".git" || entry.name === "node_modules") continue;
		const absolute = join(current, entry.name);
		const relativePath = toPosix(relative(root, absolute));
		if (entry.isDirectory()) {
			if (!directoryMayContainScope(relativePath, options.scope)) continue;
			await walk(root, absolute, options, files, total);
			continue;
		}
		if (!inScope(relativePath, options.scope)) continue;
		if (entry.isSymbolicLink()) {
			if (!options.refuseRestricted) continue;
			throw new Error(`Refusing symlink: ${relativePath}`);
		}
		if (!entry.isFile()) {
			if (!options.refuseRestricted) continue;
			throw new Error(`Refusing special file: ${relativePath}`);
		}
		if (isRestrictedSnapshotPath(relativePath)) {
			if (!options.refuseRestricted) continue;
			throw new Error(`Refusing secret path: ${relativePath}`);
		}
		if (files.size >= SUBAGENT_LIMITS.maxSnapshotFiles) throw new Error(options.fileCapError);
		const preview = await lstat(absolute);
		if (
			preview.size > SUBAGENT_LIMITS.maxSnapshotBytes ||
			total.bytes + preview.size > SUBAGENT_LIMITS.maxSnapshotBytes
		) {
			throw new Error(options.byteCapError);
		}
		const file = await readAuthorizedFile(root, relativePath, options.retainBytes);
		total.bytes += file.size;
		if (total.bytes > SUBAGENT_LIMITS.maxSnapshotBytes) throw new Error(options.byteCapError);
		files.set(relativePath, file);
	}
}

function digestFiles(files: Map<string, SnapshotFile>): string {
	const hash = createHash("sha256");
	for (const path of [...files.keys()].sort()) {
		const file = files.get(path)!;
		hash.update(path);
		hash.update(file.digest);
	}
	return hash.digest("hex");
}

export async function digestWorkspace(root: string): Promise<string> {
	const { indexWorkspace } = await import("../verification/workspace.ts");
	return (await indexWorkspace(root)).generation;
}

export function digestSnapshot(snapshot: Snapshot): string {
	return digestFiles(snapshot.files);
}

export async function captureSnapshot(root: string, scope: readonly string[] = []): Promise<Snapshot> {
	if (scope.length === 0) throw new Error("Snapshot scope is required");
	const resolvedRoot = await realpath(root);
	const files = new Map<string, SnapshotFile>();
	const wholeWorkspace = scope.length === 1 && scope[0] === "*";
	if (!wholeWorkspace) {
		for (const entry of scope) assertRelativeSafe(resolvedRoot, entry);
	}
	await walk(
		resolvedRoot,
		resolvedRoot,
		{
			scope: wholeWorkspace ? [] : scope,
			refuseRestricted: !wholeWorkspace,
			retainBytes: true,
			fileCapError: "Snapshot file cap exceeded",
			byteCapError: "Snapshot byte cap exceeded",
		},
		files,
		{ bytes: 0 },
	);
	return { id: randomUUID(), root: resolvedRoot, files, reads: new Map() };
}

export function listSnapshot(snapshot: Snapshot): string[] {
	return [...snapshot.files.keys()].sort();
}

export function readSnapshot(snapshot: Snapshot, requested: string, start = 0, end?: number): SnapshotRead {
	const path = assertRelativeSafe(snapshot.root, requested);
	const file = snapshot.files.get(path);
	if (!file) throw new Error(`Path is outside the snapshot: ${requested}`);
	const text = file.bytes.toString("utf8");
	return sliceSnapshotRead(snapshot, path, file.digest, text, start, end);
}

function sliceSnapshotRead(
	snapshot: Snapshot,
	path: string,
	digest: string,
	text: string,
	start = 0,
	end?: number,
): SnapshotRead {
	const sliceEnd = Math.min(text.length, end ?? text.length);
	const sliceStart = Math.max(0, Math.min(start, sliceEnd));
	const slice = text.slice(sliceStart, sliceEnd);
	if (Buffer.byteLength(slice, "utf8") > SUBAGENT_LIMITS.maxReadBytes) {
		throw new Error("Snapshot read exceeds the byte cap");
	}
	if (snapshot.reads.size >= SUBAGENT_LIMITS.maxSnapshotReads) {
		throw new Error("Snapshot read cap exceeded");
	}
	const read: SnapshotRead = {
		readId: `read_${snapshot.reads.size + 1}`,
		path,
		start: sliceStart,
		end: sliceEnd,
		digest,
		text: slice,
	};
	snapshot.reads.set(read.readId, read);
	return read;
}

export function searchSnapshot(
	snapshot: Snapshot,
	query: string,
): Array<{ path: string; line: number; text: string; readId: string }> {
	if (!query) throw new Error("Search query is required");
	const matches: Array<{ path: string; line: number; text: string; readId: string }> = [];
	for (const file of snapshot.files.values()) {
		const text = file.bytes.toString("utf8");
		const lines = text.split("\n");
		let offset = 0;
		for (let index = 0; index < lines.length; index++) {
			const line = lines[index] ?? "";
			const start = offset;
			const end = offset + line.length;
			offset = end + 1;
			if (!line.includes(query)) continue;
			const read = sliceSnapshotRead(snapshot, file.path, file.digest, text, start, end);
			matches.push({ path: file.path, line: index + 1, text: line, readId: read.readId });
			if (matches.length >= SUBAGENT_LIMITS.maxSearchMatches) return matches;
		}
	}
	return matches;
}
