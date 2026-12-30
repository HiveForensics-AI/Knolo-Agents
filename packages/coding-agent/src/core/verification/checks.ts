import { executeBashWithOperations } from "../bash-executor.ts";
import { createLocalBashOperations } from "../tools/bash.ts";
import { type CheckDeclaration, type ResolvedInputs, resolveDeclaredInputs } from "./inputs.ts";
import { indexWorkspace } from "./workspace.ts";

export type TrustedCheck = CheckDeclaration & {
	command: string;
	cwd: string;
};

export type CheckRunResult = {
	criterionId: string;
	checkId: string;
	version: string;
	verdict: "pass" | "fail" | "unknown";
	stable: boolean;
	coverage: ResolvedInputs["coverage"];
	inputDigest: string;
	outputRef: string;
	exitStatus?: number;
};

export class TrustedCheckRegistry {
	private readonly checks = new Map<string, TrustedCheck>();

	register(check: TrustedCheck): void {
		this.checks.set(`${check.id}@${check.version}`, check);
		this.checks.set(check.id, check);
	}

	get(id: string, version?: string): TrustedCheck | undefined {
		return version ? this.checks.get(`${id}@${version}`) : this.checks.get(id);
	}
}

function checkIndexScope(check: TrustedCheck): readonly string[] | undefined {
	if (check.paths.includes("*")) return undefined;
	const membership = check.directoryMembership ?? [];
	return membership.length === 0 ? check.paths : [...check.paths, ...membership];
}

export async function runTrustedCheck(
	check: TrustedCheck,
	options: { signal?: AbortSignal; shellPath?: string; prefix?: string } = {},
): Promise<CheckRunResult> {
	const beforeIndex = await indexWorkspace(check.cwd, { scope: checkIndexScope(check) });
	const before = resolveDeclaredInputs(beforeIndex, check);
	if (options.signal?.aborted) {
		return {
			criterionId: check.id,
			checkId: check.id,
			version: check.version,
			verdict: "unknown",
			stable: false,
			coverage: before.coverage,
			inputDigest: before.digest,
			outputRef: "cancelled",
		};
	}
	const invocation = options.prefix ? `${options.prefix}\n${check.command}` : check.command;
	let exitStatus: number | undefined;
	let cancelled = false;
	try {
		const result = await executeBashWithOperations(
			invocation,
			check.cwd,
			createLocalBashOperations({ shellPath: options.shellPath }),
			{ signal: options.signal },
		);
		exitStatus = result.exitCode;
		cancelled = result.cancelled;
	} catch {
		return {
			criterionId: check.id,
			checkId: check.id,
			version: check.version,
			verdict: "unknown",
			stable: false,
			coverage: before.coverage,
			inputDigest: before.digest,
			outputRef: "infrastructure",
		};
	}
	const afterIndex = await indexWorkspace(check.cwd, { scope: checkIndexScope(check) });
	const after = resolveDeclaredInputs(afterIndex, check);
	const stable = before.digest === after.digest && before.coverage === after.coverage;
	if (cancelled || exitStatus === undefined || !stable || before.coverage === "incomplete") {
		return {
			criterionId: check.id,
			checkId: check.id,
			version: check.version,
			verdict: "unknown",
			stable,
			coverage: before.coverage,
			inputDigest: before.digest,
			outputRef: stable ? "unstable-or-cancelled" : "input-drift",
			exitStatus,
		};
	}
	return {
		criterionId: check.id,
		checkId: check.id,
		version: check.version,
		verdict: exitStatus === 0 ? "pass" : "fail",
		stable: true,
		coverage: before.coverage,
		inputDigest: before.digest,
		outputRef: `check-${check.id}-${before.digest.slice(0, 12)}`,
		exitStatus,
	};
}
