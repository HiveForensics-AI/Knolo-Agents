import { describe, expect, it } from "vitest";
import { mergeRunLimits } from "../src/core/run-limits.ts";
import type { CreateAgentSessionOptions } from "../src/core/sdk.ts";

describe("SDK run limit options", () => {
	it("keeps host ceilings stricter than settings", () => {
		expect(
			mergeRunLimits({ maxModelRequests: 20, maxToolCalls: 64 }, { maxModelRequests: 8, maxParallelTools: 4 }),
		).toEqual({
			maxModelRequests: 8,
			maxToolCalls: 64,
			maxParallelTools: 4,
		});
	});

	it("accepts the documented CreateAgentSessionOptions fields", () => {
		const options: CreateAgentSessionOptions = {
			runLimits: {
				maxParallelTools: 4,
				maxModelRequests: 20,
				maxToolCalls: 64,
				maxNestedDepth: 3,
				maxDurationMs: 300_000,
			},
			interruptedTurnRecovery: true,
		};
		expect(options.runLimits?.maxDurationMs).toBe(300_000);
		expect(options.interruptedTurnRecovery).toBe(true);
	});
});
