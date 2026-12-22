import { describe, expect, it } from "vitest";
import { combineMaxParallelTools, createRunControl, normalizeRunLimits, type RunClock } from "../src/run-control.ts";

function fakeClock(start = 0): RunClock & { advance(ms: number): void; pending: Array<() => void> } {
	let now = start;
	const pending: Array<() => void> = [];
	return {
		pending,
		now: () => now,
		schedule(callback, _delayMs) {
			pending.push(callback);
			return () => {
				const index = pending.indexOf(callback);
				if (index >= 0) pending.splice(index, 1);
			};
		},
		advance(ms: number) {
			now += ms;
			const due = pending.splice(0);
			for (const callback of due) callback();
		},
	};
}

describe("run control", () => {
	it("validates limits and treats missing fields as unrestricted", () => {
		expect(normalizeRunLimits(undefined)).toEqual({});
		expect(normalizeRunLimits({ maxToolCalls: 0, maxNestedDepth: 0 })).toEqual({
			maxToolCalls: 0,
			maxNestedDepth: 0,
		});
		expect(() => normalizeRunLimits({ maxModelRequests: 0 })).toThrow(/maxModelRequests/);
		expect(() => normalizeRunLimits({ maxParallelTools: 0 })).toThrow(/maxParallelTools/);
		expect(() => normalizeRunLimits({ maxDurationMs: 1.5 })).toThrow(/maxDurationMs/);
	});

	it("reserves model requests synchronously and marks model_limit only when another is needed", () => {
		const control = createRunControl({ runId: "r1", limits: { maxModelRequests: 2 } });
		expect(control.reserveModelRequest()).toBe(true);
		expect(control.reserveModelRequest()).toBe(true);
		expect(control.snapshot().modelRequests).toBe(2);
		expect(control.snapshot().stop).toBeUndefined();
		expect(control.canReserveModelRequest()).toBe(false);
		control.noteNeededModelRequest();
		expect(control.snapshot().stop).toBe("model_limit");
		expect(control.reserveModelRequest()).toBe(false);
		expect(control.snapshot().modelRequests).toBe(2);
	});

	it("refuses a top-level batch as a whole and records denied calls separately", () => {
		const control = createRunControl({ limits: { maxToolCalls: 2 } });
		expect(control.reserveTopLevelBatch(2)).toEqual({ ok: true });
		expect(control.reserveTopLevelBatch(1)).toMatchObject({ ok: false, stop: "tool_limit" });
		expect(control.snapshot()).toMatchObject({ toolCalls: 2, deniedCalls: 1, stop: "tool_limit" });
	});

	it("treats maxToolCalls 0 as no tool execution", () => {
		const control = createRunControl({ limits: { maxToolCalls: 0 } });
		expect(control.reserveTopLevelBatch(1)).toMatchObject({ ok: false, stop: "tool_limit" });
		expect(control.admitNestedCall(1)).toMatchObject({ ok: false, stop: "tool_limit" });
	});

	it("denies nested calls deeper than maxNestedDepth without parsing ids", () => {
		const control = createRunControl({ limits: { maxNestedDepth: 0 } });
		expect(control.admitNestedCall(1)).toMatchObject({ ok: false, stop: "depth_limit" });
		expect(control.snapshot()).toMatchObject({ nestedCalls: 0, deniedCalls: 1, stop: "depth_limit" });
	});

	it("counts nested admissions against the shared tool budget", () => {
		const control = createRunControl({ limits: { maxToolCalls: 3, maxNestedDepth: 2 } });
		expect(control.reserveTopLevelBatch(1)).toEqual({ ok: true });
		expect(control.admitNestedCall(1)).toEqual({ ok: true });
		expect(control.admitNestedCall(1)).toEqual({ ok: true });
		expect(control.snapshot()).toMatchObject({ toolCalls: 3, nestedCalls: 2 });
		expect(control.admitNestedCall(1)).toMatchObject({ ok: false, stop: "tool_limit" });
	});

	it("returns a defensive snapshot copy", () => {
		const control = createRunControl({ runId: "copy" });
		const first = control.snapshot();
		first.modelRequests = 99;
		expect(control.snapshot().modelRequests).toBe(0);
	});

	it("still admits the abort-settling model request after cancellation", () => {
		const control = createRunControl({ limits: { maxModelRequests: 2 } });
		expect(control.reserveModelRequest()).toBe(true);
		control.requestStop("cancelled");
		expect(control.signal.aborted).toBe(true);
		expect(control.canReserveModelRequest()).toBe(true);
		expect(control.reserveModelRequest()).toBe(true);
		expect(control.reserveTopLevelBatch(1)).toMatchObject({ ok: false, stop: "cancelled" });
	});

	it("keeps the first terminal cause and reports draining after a deadline", () => {
		const clock = fakeClock();
		const control = createRunControl({ limits: { maxDurationMs: 10 }, clock });
		clock.advance(10);
		expect(control.signal.aborted).toBe(true);
		expect(control.snapshot()).toMatchObject({ state: "draining", stop: "deadline" });
		control.requestStop("cancelled");
		expect(control.settle("completed").stop).toBe("deadline");
	});

	it("combines parallel caps by the stricter supplied value", () => {
		expect(combineMaxParallelTools(undefined, undefined)).toBeUndefined();
		expect(combineMaxParallelTools(4, undefined)).toBe(4);
		expect(combineMaxParallelTools(undefined, 2)).toBe(2);
		expect(combineMaxParallelTools(8, 3)).toBe(3);
	});
});
