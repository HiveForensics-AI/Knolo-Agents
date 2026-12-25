import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { constants, type Dirent } from "node:fs";
import { lstat, open, readdir, realpath } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export const HOST_INDEX_LIMITS = {
	maxFiles: 50_000,
	maxBytes: 512 * 1024 * 1024,
	concurrency: 16,
} as const;

export type InputKind = "file" | "directory-membership" | "absent";

export type InputRef = {
	path: string;
	kind: InputKind;
	digest: string;
};

export type WorkspaceIndex = {
	root: string;
	generation: string;
	files: ReadonlyMap<string, InputRef>;
	directories: ReadonlyMap<string, InputRef>;
	incomplete: readonly string[];
	bytesRead: number;
	filesScanned: number;
};

export type DirtyBaseline = {
	git: boolean;
	head?: string;
	dirty: readonly InputRef[];
};

function toPosix(path: string): string {
	return path.split(sep).join("/");
}

function hashParts(parts: readonly string[]): string {
	const hash = createHash("sha256");
	for (const part of parts) {
		hash.update(String(Buffer.byteLength(part)));
		hash.update(":");
		hash.update(part);
		hash.update("\n");
	}
	return hash.digest("hex");
}

async function fingerprintFile(root: string, relativePath: string): Promise<{ ref: InputRef; bytes: number }> {
	const absolute = join(root, relativePath);
	const before = await lstat(absolute);
	if (!before.isFile()) {
		return {
			ref: { path: relativePath, kind: "absent", digest: hashParts(["absent", relativePath]) },
			bytes: 0,
		};
	}
	const handle = await open(absolute, constants.O_RDONLY | constants.O_NOFOLLOW);
	try {
		const after = await handle.stat();
		if (after.ino !== before.ino || after.dev !== before.dev || after.size !== before.size) {
			throw new Error(`Workspace race detected for ${relativePath}`);
		}
		const hash = createHash("sha256");
		const stream = handle.createReadStream();
		let bytes = 0;
		for await (const chunk of stream) {
			const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
			bytes += buffer.length;
			hash.update(buffer);
		}
		return {
			ref: {
				path: relativePath,
				kind: "file",
				digest: hashParts(["file", relativePath, String(after.mode & 0o111), hash.digest("hex")]),
			},
			bytes,
		};
	} finally {
		await handle.close();
	}
}

async function mapPool<T, R>(items: readonly T[], concurrency: number, worker: (item: T) => Promise<R>): Promise<R[]> {
	const results: R[] = [];
	let next = 0;
	async function run(): Promise<void> {
		while (next < items.length) {
			const index = next;
			next += 1;
			results[index] = await worker(items[index]!);
		}
	}
	await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, () => run()));
	return results;
}

export async function indexWorkspace(
	root: string,
	options: { scope?: readonly string[]; ignore?: readonly string[] } = {},
): Promise<WorkspaceIndex> {
	const resolvedRoot = await realpath(root);
	const files: string[] = [];
	const directories = new Map<string, string[]>();
	const incomplete: string[] = [];
	const ignore = new Set([".git", "node_modules", ...(options.ignore ?? [])]);

	async function walk(current: string): Promise<void> {
		let entries: Dirent[];
		try {
			entries = await readdir(current, { withFileTypes: true });
		} catch {
			incomplete.push(toPosix(relative(resolvedRoot, current)) || ".");
			return;
		}
		const membership: string[] = [];
		for (const entry of entries) {
			if (ignore.has(entry.name)) continue;
			const absolute = join(current, entry.name);
			const relativePath = toPosix(relative(resolvedRoot, absolute));
			membership.push(entry.name);
			if (entry.isDirectory()) {
				if (options.scope && options.scope.length > 0 && !inScopeDirectory(relativePath, options.scope)) continue;
				await walk(absolute);
				continue;
			}
			if (!entry.isFile()) continue;
			if (options.scope && options.scope.length > 0 && !inScopePath(relativePath, options.scope)) continue;
			files.push(relativePath);
		}
		const directoryPath = toPosix(relative(resolvedRoot, current)) || ".";
		directories.set(directoryPath, membership.sort());
	}

	await walk(resolvedRoot);
	if (files.length > HOST_INDEX_LIMITS.maxFiles) incomplete.push("file_budget");
	const selected = files.sort().slice(0, HOST_INDEX_LIMITS.maxFiles);
	const fingerprinted = await mapPool(selected, HOST_INDEX_LIMITS.concurrency, (path) =>
		fingerprintFile(resolvedRoot, path),
	);
	const fileMap = new Map<string, InputRef>();
	let bytesRead = 0;
	for (const item of fingerprinted) {
		fileMap.set(item.ref.path, item.ref);
		bytesRead += item.bytes;
		if (bytesRead > HOST_INDEX_LIMITS.maxBytes) incomplete.push("byte_budget");
	}
	const directoryMap = new Map<string, InputRef>();
	for (const [path, membership] of directories) {
		directoryMap.set(path, {
			path,
			kind: "directory-membership",
			digest: hashParts(["directory-membership", path, ...membership]),
		});
	}
	const generation = hashParts([
		...[...fileMap.values()].map((item) => `${item.path}:${item.digest}`),
		...[...directoryMap.values()].map((item) => `${item.path}:${item.digest}`),
	]);
	return {
		root: resolvedRoot,
		generation,
		files: fileMap,
		directories: directoryMap,
		incomplete,
		bytesRead,
		filesScanned: selected.length,
	};
}

function normalizeScope(entry: string): string {
	return entry
		.replace(/\/\*\*$/, "")
		.replace(/\/\*$/, "")
		.replace(/\/$/, "");
}

function inScopePath(path: string, scope: readonly string[]): boolean {
	return scope.some((entry) => {
		if (entry === "*") return true;
		const normalized = normalizeScope(entry);
		return path === normalized || path.startsWith(`${normalized}/`);
	});
}

function inScopeDirectory(path: string, scope: readonly string[]): boolean {
	return scope.some((entry) => {
		if (entry === "*") return true;
		const normalized = normalizeScope(entry);
		return path === normalized || path.startsWith(`${normalized}/`) || normalized.startsWith(`${path}/`);
	});
}

export function digestInputs(refs: readonly InputRef[]): string {
	const sorted = [...refs].sort(
		(left, right) => left.path.localeCompare(right.path) || left.kind.localeCompare(right.kind),
	);
	return hashParts(sorted.map((item) => `${item.kind}:${item.path}:${item.digest}`));
}

export async function captureDirtyBaseline(root: string): Promise<DirtyBaseline> {
	const index = await indexWorkspace(root);
	try {
		const inside = await execFileAsync("git", ["-C", root, "rev-parse", "--is-inside-work-tree"], {
			timeout: 5_000,
		});
		if (inside.stdout.trim() !== "true") {
			return { git: false, dirty: [...index.files.values()] };
		}
		const head = (await execFileAsync("git", ["-C", root, "rev-parse", "HEAD"], { timeout: 5_000 })).stdout.trim();
		const status = (await execFileAsync("git", ["-C", root, "status", "--porcelain"], { timeout: 5_000 })).stdout;
		const dirtyPaths = status
			.split("\n")
			.map((line) => line.slice(3).trim())
			.filter(Boolean);
		return {
			git: true,
			head,
			dirty: dirtyPaths.map(
				(path) => index.files.get(path) ?? { path, kind: "absent" as const, digest: hashParts(["absent", path]) },
			),
		};
	} catch {
		return {
			git: false,
			dirty: [...index.files.values()],
		};
	}
}

export function changedInputs(before: WorkspaceIndex, after: WorkspaceIndex): InputRef[] {
	const changed: InputRef[] = [];
	const paths = new Set([...before.files.keys(), ...after.files.keys()]);
	for (const path of paths) {
		const left = before.files.get(path);
		const right = after.files.get(path);
		if (!left) changed.push(right ?? { path, kind: "absent", digest: hashParts(["absent", path]) });
		else if (!right) changed.push({ path, kind: "absent", digest: hashParts(["absent", path]) });
		else if (left.digest !== right.digest) changed.push(right);
	}
	const directories = new Set([...before.directories.keys(), ...after.directories.keys()]);
	for (const path of directories) {
		const left = before.directories.get(path);
		const right = after.directories.get(path);
		if (!left || !right || left.digest !== right.digest) {
			changed.push(right ?? { path, kind: "directory-membership", digest: hashParts(["absent-dir", path]) });
		}
	}
	return changed;
}
