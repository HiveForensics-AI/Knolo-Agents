import { afterEach, describe, expect, it } from "vitest";
import { areExperimentalFeaturesEnabled } from "../src/core/experimental.ts";

describe("areExperimentalFeaturesEnabled", () => {
	const originalKnoloExperimental = process.env.KNOLO_EXPERIMENTAL;

	afterEach(() => {
		if (originalKnoloExperimental === undefined) {
			delete process.env.KNOLO_EXPERIMENTAL;
		} else {
			process.env.KNOLO_EXPERIMENTAL = originalKnoloExperimental;
		}
	});

	it("returns false when KNOLO_EXPERIMENTAL is unset", () => {
		delete process.env.KNOLO_EXPERIMENTAL;

		expect(areExperimentalFeaturesEnabled()).toBe(false);
	});

	it("returns false when KNOLO_EXPERIMENTAL is empty", () => {
		process.env.KNOLO_EXPERIMENTAL = "";

		expect(areExperimentalFeaturesEnabled()).toBe(false);
	});

	it("returns true when KNOLO_EXPERIMENTAL is set to 1", () => {
		process.env.KNOLO_EXPERIMENTAL = "1";

		expect(areExperimentalFeaturesEnabled()).toBe(true);
	});

	it("returns false when KNOLO_EXPERIMENTAL is set to 0", () => {
		process.env.KNOLO_EXPERIMENTAL = "0";

		expect(areExperimentalFeaturesEnabled()).toBe(false);
	});

	it("returns false when KNOLO_EXPERIMENTAL is set to a non-1 value", () => {
		process.env.KNOLO_EXPERIMENTAL = "true";

		expect(areExperimentalFeaturesEnabled()).toBe(false);
	});
});
