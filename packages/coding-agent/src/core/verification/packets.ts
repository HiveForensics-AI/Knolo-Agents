import { readFile } from "node:fs/promises";
import { join, posix } from "node:path";
import { SUBAGENT_LIMITS } from "../subagents/contracts.ts";
import { isRestrictedSnapshotPath } from "../subagents/snapshot.ts";
import { generateUnifiedPatch } from "../tools/edit-diff.ts";
import { matchesDeclaredPath } from "./inputs.ts";
import { changedInputs, HOST_INDEX_LIMITS, type WorkspaceIndex } from "./workspace.ts";

const MAX_HUNK_CHARS = 24_000;
const MAX_PACKET_FILES = 32;

export type ReviewBaseline = {
	index: WorkspaceIndex;
	contents: ReadonlyMap<string, string>;
};

export type ReviewPacketPlan = {
	scope: string[];
	hunks: string[];
	helpers: string[];
	unresolved: string[];
	changed: string[];
};

function importTargets(path: string, text: string): string[] {
	const targets: string[] = [];
	const pattern = /from\s+["'](\.[^"']+)["']/g;
	for (const match of text.matchAll(pattern)) {
		const spec = match[1];
		if (!spec) continue;
		const base = path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : ".";
		const joined = posix.normalize(`${base}/${spec}`);
		if (joined.startsWith("../") || joined === ".." || posix.isAbsolute(joined)) continue;
		targets.push(joined, `${joined}.ts`, `${joined}.js`, `${joined}/index.ts`);
	}
	return targets;
}

export async function captureReviewBaseline(root: string, index: WorkspaceIndex): Promise<ReviewBaseline> {
	const contents = new Map<string, string>();
	let bytes = 0;
	for (const path of [...index.files.keys()].sort()) {
		if (isRestrictedSnapshotPath(path)) continue;
		try {
			const text = await readFile(join(root, path), "utf8");
			const size = Buffer.byteLength(text);
			if (bytes + size > HOST_INDEX_LIMITS.maxBytes) break;
			contents.set(path, text);
			bytes += size;
		} catch {
			// Binary or unreadable files stay out of the text baseline.
		}
	}
	return { index, contents };
}

export async function planReviewPacket(input: {
	root: string;
	baseline?: ReviewBaseline;
	current: WorkspaceIndex;
	declaredPaths?: readonly string[];
	helperHints?: readonly string[];
}): Promise<ReviewPacketPlan> {
	const changed = input.baseline
		? changedInputs(input.baseline.index, input.current)
				.filter((item) => item.kind !== "directory-membership")
				.map((item) => item.path)
		: [];
	const helpers = new Set<string>(input.helperHints ?? []);
	const hunks: string[] = [];
	const unresolved: string[] = [
		...new Set([...(input.baseline?.index.incomplete ?? []), ...input.current.incomplete]),
	];
	let hunkChars = 0;

	for (const path of changed.slice(0, MAX_PACKET_FILES)) {
		if (isRestrictedSnapshotPath(path)) {
			hunks.push(`Restricted path changed: ${path}`);
			continue;
		}
		const before = input.baseline?.contents.get(path) ?? "";
		let after = "";
		try {
			after = input.current.files.has(path) ? await readFile(join(input.root, path), "utf8") : "";
		} catch {
			unresolved.push(path);
			continue;
		}
		for (const target of importTargets(path, after || before)) {
			if (input.current.files.has(target)) helpers.add(target);
		}
		const patch = generateUnifiedPatch(path, before, after);
		if (hunkChars + patch.length > MAX_HUNK_CHARS) {
			unresolved.push("hunk_budget");
			break;
		}
		hunks.push(patch);
		hunkChars += patch.length;
	}

	const declaredFiles = expandDeclaredFiles(input.current, input.declaredPaths);
	if (hunks.length === 0) {
		for (const file of declaredFiles.slice(0, 8)) {
			if (isRestrictedSnapshotPath(file)) continue;
			const text = await readFile(join(input.root, file), "utf8").catch(() => "");
			if (text) hunks.push(`Declared ${file}:\n${text.slice(0, 2_000)}`);
		}
	}
	const helperFiles = [...helpers].filter(
		(path) => input.current.files.has(path) && !changed.includes(path) && !isRestrictedSnapshotPath(path),
	);
	for (const path of helperFiles.slice(0, 8)) {
		const text =
			input.baseline?.contents.get(path) ?? (await readFile(join(input.root, path), "utf8").catch(() => ""));
		if (!text) continue;
		const excerpt = text.length > 2_000 ? `${text.slice(0, 2_000)}\n…` : text;
		hunks.push(`Helper ${path}:\n${excerpt}`);
	}

	const scoped = [...new Set([...changed, ...helperFiles, ...declaredFiles])].filter(
		(path) => input.current.files.has(path) && !isRestrictedSnapshotPath(path),
	);
	const maxScope = Math.min(64, SUBAGENT_LIMITS.maxSnapshotFiles);
	const scope =
		input.current.files.size <= SUBAGENT_LIMITS.maxSnapshotFiles && scoped.length === 0
			? ["*"]
			: scoped.length > 0
				? scoped.slice(0, maxScope)
				: [...input.current.files.keys()].slice(0, Math.min(8, maxScope));

	if (changed.length > MAX_PACKET_FILES || helperFiles.length > 8 || scoped.length > maxScope) {
		unresolved.push("coverage_incomplete");
	}
	if (input.current.files.size > SUBAGENT_LIMITS.maxSnapshotFiles && (scope.includes("*") || scoped.length === 0)) {
		unresolved.push("coverage_incomplete");
	}

	return { scope, hunks, helpers: helperFiles, unresolved, changed };
}

function expandDeclaredFiles(index: WorkspaceIndex, declaredPaths: readonly string[] | undefined): string[] {
	const files = [...index.files.keys()];
	const matched: string[] = [];
	for (const pattern of declaredPaths ?? []) {
		if (pattern === "*") continue;
		for (const file of files) {
			if (matchesDeclaredPath(file, pattern) && !matched.includes(file)) matched.push(file);
		}
	}
	return matched;
}
