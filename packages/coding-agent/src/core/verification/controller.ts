import { type Decision, type DecisionInput, decideVerification } from "./decision.ts";

export type VerificationStatus = Decision & {
	generation?: string;
	criteria: readonly string[];
};

export class VerificationController {
	private last?: VerificationStatus;
	private inflight?: Promise<VerificationStatus>;

	async evaluate(
		input: DecisionInput & { generation?: string; criteriaIds?: readonly string[] },
	): Promise<VerificationStatus> {
		if (this.inflight) return this.inflight;
		this.inflight = Promise.resolve().then(() => {
			const decision = decideVerification(input);
			this.last = {
				...decision,
				generation: input.generation,
				criteria: input.criteriaIds ?? input.criteria.map((criterion) => criterion.id),
			};
			return this.last;
		});
		try {
			return await this.inflight;
		} finally {
			this.inflight = undefined;
		}
	}

	status(): VerificationStatus | undefined {
		return this.last;
	}
}

export function reviewPacket(input: {
	objective: string;
	constraints: readonly string[];
	criteria: readonly { id: string; requirement: string }[];
	hunks: readonly string[];
	checks: readonly string[];
	unresolved: readonly string[];
}): string {
	return [
		`Objective: ${input.objective}`,
		`Constraints: ${input.constraints.join("; ") || "(none)"}`,
		`Criteria: ${input.criteria.map((criterion) => `${criterion.id}: ${criterion.requirement}`).join("; ")}`,
		`Changed hunks:\n${input.hunks.join("\n") || "(none)"}`,
		`Checks: ${input.checks.join("; ") || "(none)"}`,
		`Unresolved coverage: ${input.unresolved.join("; ") || "(none)"}`,
	].join("\n");
}
