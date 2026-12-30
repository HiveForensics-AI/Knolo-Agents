export type ReviewPolicy = "off" | "on-risk" | "required";

export type EvidenceVerdict = "pass" | "fail" | "unknown";

export type CheckEvidence = {
	criterionId: string;
	verdict: EvidenceVerdict;
	inputDigest?: string;
	bound: boolean;
};

export type ReviewEvidence = {
	criterionId: string;
	verdict: EvidenceVerdict;
	inputDigest?: string;
	coverage: "declared" | "workspace" | "incomplete";
};

export type CriterionDecisionInput = {
	id: string;
	required: boolean;
	waived: boolean;
	check?: CheckEvidence;
	review?: ReviewEvidence;
};

export type DecisionReason = {
	criterionId: string;
	code: string;
};

export type Decision = {
	state: "verified" | "pending" | "blocked" | "needs-repair" | "unverified";
	reasons: readonly DecisionReason[];
	next: readonly ("check" | "review" | "replan" | "ask-user")[];
	canClose: boolean;
};

export type DecisionInput = {
	criteria: readonly CriterionDecisionInput[];
	reviewPolicy: ReviewPolicy;
	pendingRequiredWork: boolean;
	currentDigest?: string;
};

function current(digest: string | undefined, evidenceDigest: string | undefined): boolean {
	if (!digest) return true;
	if (!evidenceDigest) return true;
	return digest === evidenceDigest;
}

function reviewRequired(policy: ReviewPolicy, criterion: CriterionDecisionInput): boolean {
	if (policy === "required") return criterion.required && !criterion.waived;
	if (policy === "on-risk") {
		return (
			criterion.required &&
			!criterion.waived &&
			(criterion.check?.verdict === "fail" || criterion.check?.verdict === "unknown" || !criterion.check)
		);
	}
	return false;
}

export function stricterReviewPolicy(caller?: ReviewPolicy, host?: ReviewPolicy): ReviewPolicy {
	const rank = { off: 0, "on-risk": 1, required: 2 } as const;
	const left = caller ?? "on-risk";
	const right = host ?? "off";
	return rank[left] >= rank[right] ? left : right;
}

export function decideVerification(input: DecisionInput): Decision {
	const reasons: DecisionReason[] = [];
	const next = new Set<Decision["next"][number]>();
	if (input.criteria.length === 0) {
		if (input.pendingRequiredWork) {
			return {
				state: "pending",
				reasons: [{ criterionId: "*", code: "required_work_pending" }],
				next: ["check"],
				canClose: false,
			};
		}
		return { state: "unverified", reasons: [], next: [], canClose: true };
	}

	const required = input.criteria.filter((criterion) => criterion.required);
	if (required.length > 0 && required.every((criterion) => criterion.waived)) {
		const reasons = required.map((criterion) => ({ criterionId: criterion.id, code: "user_waived" }));
		if (input.pendingRequiredWork) {
			return {
				state: "pending",
				reasons: [...reasons, { criterionId: "*", code: "required_work_pending" }],
				next: ["check"],
				canClose: false,
			};
		}
		return {
			state: "unverified",
			reasons,
			next: [],
			canClose: true,
		};
	}

	if (input.pendingRequiredWork) {
		reasons.push({ criterionId: "*", code: "required_work_pending" });
		next.add("check");
	}

	let blocked = false;
	let repair = false;
	let pending = false;

	for (const criterion of input.criteria) {
		if (!criterion.required || criterion.waived) continue;
		const check = criterion.check;
		const review = criterion.review;
		if (check && !check.bound) {
			blocked = true;
			reasons.push({ criterionId: criterion.id, code: "check_unbound" });
			next.add("check");
			continue;
		}
		if (check && !current(input.currentDigest, check.inputDigest)) {
			pending = true;
			reasons.push({ criterionId: criterion.id, code: "check_stale" });
			next.add("check");
			continue;
		}
		if (!check || check.verdict === "unknown") {
			pending = true;
			reasons.push({ criterionId: criterion.id, code: check ? "check_unknown" : "check_missing" });
			next.add("check");
			continue;
		}
		if (check.verdict === "fail") {
			repair = true;
			reasons.push({ criterionId: criterion.id, code: "check_failed" });
			next.add("replan");
			continue;
		}
		const recordedReviewBlocks =
			review !== undefined &&
			(review.verdict !== "pass" ||
				review.coverage === "incomplete" ||
				!current(input.currentDigest, review.inputDigest));
		if (!reviewRequired(input.reviewPolicy, criterion) && !recordedReviewBlocks) continue;
		if (!review) {
			pending = true;
			reasons.push({ criterionId: criterion.id, code: "review_missing" });
			next.add("review");
			continue;
		}
		if (!current(input.currentDigest, review.inputDigest) || review.coverage === "incomplete") {
			blocked = true;
			reasons.push({
				criterionId: criterion.id,
				code: review.coverage === "incomplete" ? "coverage_incomplete" : "review_stale",
			});
			next.add("review");
			continue;
		}
		if (review.verdict === "unknown") {
			blocked = true;
			reasons.push({ criterionId: criterion.id, code: "review_unknown" });
			next.add("review");
			continue;
		}
		if (review.verdict === "fail") {
			repair = true;
			reasons.push({ criterionId: criterion.id, code: "review_objection" });
			next.add("replan");
		}
	}

	if (repair) return { state: "needs-repair", reasons, next: [...next], canClose: false };
	if (blocked) return { state: "blocked", reasons, next: [...next], canClose: false };
	if (pending || input.pendingRequiredWork) return { state: "pending", reasons, next: [...next], canClose: false };
	return { state: "verified", reasons, next: [], canClose: true };
}
