import { describe, expect, it } from "vitest";
import { decideVerification, stricterReviewPolicy } from "../src/core/verification/decision.ts";

const required = { id: "both-blocks", required: true, waived: false };

describe("verification decision", () => {
	it("keeps a passing check pending when required review is missing", () => {
		const decision = decideVerification({
			criteria: [
				{
					...required,
					check: { criterionId: "both-blocks", verdict: "pass", inputDigest: "abc", bound: true },
				},
			],
			reviewPolicy: "required",
			pendingRequiredWork: false,
			currentDigest: "abc",
		});
		expect(decision.state).toBe("pending");
		expect(decision.canClose).toBe(false);
		expect(decision.reasons).toEqual([{ criterionId: "both-blocks", code: "review_missing" }]);
		expect(decision.next).toEqual(["review"]);
	});

	it("does not let a second passing check clear an unknown review", () => {
		const decision = decideVerification({
			criteria: [
				{
					...required,
					check: { criterionId: "both-blocks", verdict: "pass", inputDigest: "abc", bound: true },
					review: {
						criterionId: "both-blocks",
						verdict: "unknown",
						inputDigest: "abc",
						coverage: "declared",
					},
				},
			],
			reviewPolicy: "required",
			pendingRequiredWork: false,
			currentDigest: "abc",
		});
		expect(decision.state).toBe("blocked");
		expect(decision.canClose).toBe(false);
		expect(decision.reasons[0]?.code).toBe("review_unknown");
	});

	it("treats a waiver as unverified permission to close", () => {
		const decision = decideVerification({
			criteria: [{ ...required, waived: true }],
			reviewPolicy: "required",
			pendingRequiredWork: false,
		});
		expect(decision.state).toBe("unverified");
		expect(decision.canClose).toBe(true);
		expect(decision.reasons).toEqual([{ criterionId: "both-blocks", code: "user_waived" }]);
	});

	it("keeps waived criteria from closing while required children are pending", () => {
		const decision = decideVerification({
			criteria: [{ ...required, waived: true }],
			reviewPolicy: "required",
			pendingRequiredWork: true,
		});
		expect(decision.canClose).toBe(false);
		expect(decision.state).toBe("pending");
		expect(decision.reasons).toContainEqual({ criterionId: "*", code: "required_work_pending" });
	});

	it("blocks an unbound restored check", () => {
		const decision = decideVerification({
			criteria: [
				{
					...required,
					check: { criterionId: "both-blocks", verdict: "pass", inputDigest: "abc", bound: false },
				},
			],
			reviewPolicy: "off",
			pendingRequiredWork: false,
			currentDigest: "abc",
		});
		expect(decision.state).toBe("blocked");
		expect(decision.reasons[0]?.code).toBe("check_unbound");
	});

	it("lets host-required review win over caller-off", () => {
		expect(stricterReviewPolicy("off", "required")).toBe("required");
		expect(stricterReviewPolicy("required", "off")).toBe("required");
		expect(stricterReviewPolicy(undefined, "required")).toBe("required");
	});

	it("keeps an on-risk reviewer objection after a later passing check", () => {
		const decision = decideVerification({
			criteria: [
				{
					...required,
					check: { criterionId: "both-blocks", verdict: "pass", inputDigest: "abc", bound: true },
					review: {
						criterionId: "both-blocks",
						verdict: "fail",
						inputDigest: "abc",
						coverage: "workspace",
					},
				},
			],
			reviewPolicy: "on-risk",
			pendingRequiredWork: false,
			currentDigest: "abc",
		});
		expect(decision.state).toBe("needs-repair");
		expect(decision.canClose).toBe(false);
		expect(decision.reasons[0]?.code).toBe("review_objection");
	});

	it("keeps an on-risk unknown review after a later passing check", () => {
		const decision = decideVerification({
			criteria: [
				{
					...required,
					check: { criterionId: "both-blocks", verdict: "pass", inputDigest: "abc", bound: true },
					review: {
						criterionId: "both-blocks",
						verdict: "unknown",
						inputDigest: "abc",
						coverage: "workspace",
					},
				},
			],
			reviewPolicy: "on-risk",
			pendingRequiredWork: false,
			currentDigest: "abc",
		});
		expect(decision.state).toBe("blocked");
		expect(decision.canClose).toBe(false);
		expect(decision.reasons[0]?.code).toBe("review_unknown");
	});

	it("allows ordinary completion when there are no criteria", () => {
		expect(
			decideVerification({
				criteria: [],
				reviewPolicy: "required",
				pendingRequiredWork: false,
			}),
		).toEqual({ state: "unverified", reasons: [], next: [], canClose: true });
	});

	it("keeps an empty criteria list from closing while required children are pending", () => {
		const decision = decideVerification({
			criteria: [],
			reviewPolicy: "required",
			pendingRequiredWork: true,
		});
		expect(decision.canClose).toBe(false);
		expect(decision.state).toBe("pending");
		expect(decision.reasons).toContainEqual({ criterionId: "*", code: "required_work_pending" });
	});
});
