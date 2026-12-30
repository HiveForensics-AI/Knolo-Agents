import { digestInputs, type InputRef, type WorkspaceIndex } from "./workspace.ts";

export type CoverageLevel = "declared" | "workspace" | "incomplete";

export type CheckDeclaration = {
	id: string;
	version: string;
	paths: readonly string[];
	directoryMembership?: readonly string[];
	environmentId: string;
	reviewRequired: boolean;
};

export type ResolvedInputs = {
	coverage: CoverageLevel;
	refs: readonly InputRef[];
	digest: string;
	missing: readonly string[];
};

export function matchesDeclaredPath(path: string, pattern: string): boolean {
	if (pattern === "*" || pattern === path) return true;
	if (pattern.endsWith("/**")) return path === pattern.slice(0, -3) || path.startsWith(pattern.slice(0, -2));
	if (pattern.endsWith("/*")) {
		const parent = pattern.slice(0, -2);
		return path.startsWith(`${parent}/`) && !path.slice(parent.length + 1).includes("/");
	}
	return path.startsWith(`${pattern.replace(/\/$/, "")}/`);
}

export function resolveDeclaredInputs(index: WorkspaceIndex, declaration: CheckDeclaration): ResolvedInputs {
	if (declaration.paths.length === 0 || declaration.paths.includes("*")) {
		const refs = [...index.files.values(), ...index.directories.values()];
		return {
			coverage: index.incomplete.length > 0 ? "incomplete" : "workspace",
			refs,
			digest: digestInputs(refs),
			missing: index.incomplete,
		};
	}
	const refs: InputRef[] = [];
	const missing: string[] = [];
	for (const pattern of declaration.paths) {
		const matched = [...index.files.values()].filter((item) => matchesDeclaredPath(item.path, pattern));
		if (matched.length === 0) {
			missing.push(pattern);
			refs.push({ path: pattern, kind: "absent", digest: `absent:${pattern}` });
		} else {
			refs.push(...matched);
		}
	}
	for (const directory of declaration.directoryMembership ?? []) {
		const membership = index.directories.get(directory === "" ? "." : directory);
		if (!membership) missing.push(directory);
		else refs.push(membership);
	}
	return {
		coverage: missing.length > 0 || index.incomplete.length > 0 ? "incomplete" : "declared",
		refs,
		digest: digestInputs(refs),
		missing,
	};
}

export function inputsChanged(previous: ResolvedInputs, next: ResolvedInputs): boolean {
	return previous.digest !== next.digest || previous.coverage !== next.coverage;
}
