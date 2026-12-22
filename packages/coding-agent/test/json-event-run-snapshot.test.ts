import { describe, expect, it } from "vitest";
import { toJsonEvent } from "../src/modes/json-event.ts";

describe("toJsonEvent run snapshot", () => {
	it("keeps the default agent_settled payload unchanged", () => {
		expect(toJsonEvent({ type: "agent_settled", aborted: false })).toEqual({
			type: "agent_settled",
			aborted: false,
		});
	});

	it("adds an optional run snapshot on configured runs", () => {
		const run = {
			runId: "run-1",
			state: "settled" as const,
			stop: "completed" as const,
			modelRequests: 1,
			toolCalls: 0,
			nestedCalls: 0,
			deniedCalls: 0,
			activeTopLevel: 0,
			peakTopLevel: 0,
			elapsedMs: 4,
		};
		expect(toJsonEvent({ type: "agent_settled", aborted: false }, { run })).toEqual({
			type: "agent_settled",
			aborted: false,
			run,
		});
	});
});
