import { describe, expect, it } from "vitest";
import type { AssistantMessage } from "../src/types.ts";
import { AssistantMessageEventStream, EventStream, EventStreamMissingResultError } from "../src/utils/event-stream.ts";

// Regression tests for https://github.com/HiveForensics-AI/Knolo-Agents/issues/9055
describe("EventStream", () => {
	it("drains buffered events in order and ignores events pushed after completion", async () => {
		const stream = new EventStream<number, number>(
			(event) => event === 3,
			(event) => event,
		);
		stream.push(1);
		stream.push(2);
		stream.push(3);
		stream.push(4);

		expect(await stream.result()).toBe(3);

		const events: number[] = [];
		for await (const event of stream) {
			events.push(event);
		}
		expect(events).toEqual([1, 2, 3]);
	});

	it("preserves order when events arrive after buffered draining starts", async () => {
		const stream = new EventStream<number, number>(
			() => false,
			(event) => event,
		);
		stream.push(1);
		stream.push(2);

		const iterator = stream[Symbol.asyncIterator]();
		expect(await iterator.next()).toEqual({ value: 1, done: false });

		stream.push(3);
		expect(await iterator.next()).toEqual({ value: 2, done: false });
		expect(await iterator.next()).toEqual({ value: 3, done: false });

		stream.end(3);
		expect(await iterator.next()).toEqual({ value: undefined, done: true });
	});

	it("delivers events to waiting consumers in registration order", async () => {
		const stream = new EventStream<number, number>(
			() => false,
			(event) => event,
		);
		const firstIterator = stream[Symbol.asyncIterator]();
		const secondIterator = stream[Symbol.asyncIterator]();
		const firstEvent = firstIterator.next();
		const secondEvent = secondIterator.next();

		stream.push(1);
		stream.push(2);

		expect(await firstEvent).toEqual({ value: 1, done: false });
		expect(await secondEvent).toEqual({ value: 2, done: false });
	});

	it("ends every waiting iterator on a terminal push alone", async () => {
		const s = new EventStream<number, number>(
			(n) => n === 7,
			(n) => n,
		);
		const first = s[Symbol.asyncIterator]().next();
		const second = s[Symbol.asyncIterator]().next();
		s.push(7);
		expect(await first).toEqual({ value: 7, done: false });
		expect(await second).toEqual({ value: undefined, done: true });
		expect(await s.result()).toBe(7);
	});

	it("drains buffered events after end and resolves the explicit result", async () => {
		const stream = new EventStream<number, string>(
			() => false,
			(event) => String(event),
		);
		stream.push(1);
		stream.push(2);
		stream.end("complete");

		expect(await stream.result()).toBe("complete");

		const events: number[] = [];
		for await (const event of stream) {
			events.push(event);
		}
		expect(events).toEqual([1, 2]);
	});

	it("wakes all waiting consumers when ended without a result", async () => {
		const stream = new EventStream<number, number>(
			() => false,
			(event) => event,
		);
		const firstIterator = stream[Symbol.asyncIterator]();
		const secondIterator = stream[Symbol.asyncIterator]();
		const firstEvent = firstIterator.next();
		const secondEvent = secondIterator.next();

		stream.end();

		expect(await firstEvent).toEqual({ value: undefined, done: true });
		expect(await secondEvent).toEqual({ value: undefined, done: true });
	});

	it("completes a terminal push with zero waiting iterators", async () => {
		const stream = new EventStream<number, number>(
			(n) => n === 7,
			(n) => n,
		);
		stream.push(7);
		expect(await stream.result()).toBe(7);
		const events: number[] = [];
		for await (const event of stream) events.push(event);
		expect(events).toEqual([7]);
	});

	it("completes a terminal push with one waiting iterator", async () => {
		const stream = new EventStream<number, number>(
			(n) => n === 7,
			(n) => n,
		);
		const first = stream[Symbol.asyncIterator]().next();
		stream.push(7);
		expect(await first).toEqual({ value: 7, done: false });
		expect(await stream.result()).toBe(7);
	});

	it("keeps a result supplied after a bare end()", async () => {
		const stream = new EventStream<number, string>(
			() => false,
			(event) => String(event),
		);
		stream.end();
		stream.end("late");
		expect(await stream.result()).toBe("late");
	});

	it("ignores fail() after a bare end() so a later result can still arrive", async () => {
		const stream = new EventStream<number, string>(
			() => false,
			(event) => String(event),
		);
		stream.end();
		stream.fail(new Error("too late"));
		stream.end("late");
		expect(await stream.result()).toBe("late");
	});

	it("fails result() after a bare end() with no result", async () => {
		const stream = new EventStream<number, number>(
			() => false,
			(event) => event,
		);
		stream.end();
		await expect(stream.result()).rejects.toBeInstanceOf(EventStreamMissingResultError);
	});

	it("delivers buffered events before a failure rejects the next pull", async () => {
		const stream = new EventStream<number, number>(
			() => false,
			(event) => event,
		);
		const failure = new Error("late fail");
		stream.push(1);
		stream.push(2);
		stream.fail(failure);
		const iterator = stream[Symbol.asyncIterator]();
		expect(await iterator.next()).toEqual({ value: 1, done: false });
		expect(await iterator.next()).toEqual({ value: 2, done: false });
		await expect(iterator.next()).rejects.toBe(failure);
		await expect(stream.result()).rejects.toBe(failure);
	});

	it("rejects waiting pulls when failing before the first event", async () => {
		const stream = new EventStream<number, number>(
			() => false,
			(event) => event,
		);
		const failure = new Error("early fail");
		const pending = stream[Symbol.asyncIterator]().next();
		stream.fail(failure);
		await expect(pending).rejects.toBe(failure);
		await expect(stream.result()).rejects.toBe(failure);
	});

	it("preserves an undefined failure reason", async () => {
		const stream = new EventStream<number, number>(
			() => false,
			(event) => event,
		);
		stream.fail(undefined);
		await expect(stream.result()).rejects.toBeUndefined();
	});

	it("keeps the first terminal outcome", async () => {
		const stream = new EventStream<number, number>(
			(n) => n === 1,
			(n) => n,
		);
		stream.push(1);
		stream.push(2);
		stream.end(9);
		stream.fail(new Error("too late"));
		expect(await stream.result()).toBe(1);
		const events: number[] = [];
		for await (const event of stream) events.push(event);
		expect(events).toEqual([1]);
	});

	it("fails when result extraction throws", async () => {
		const failure = new Error("extract");
		const stream = new EventStream<number, number>(
			() => true,
			() => {
				throw failure;
			},
		);
		stream.push(1);
		await expect(stream.result()).rejects.toBe(failure);
	});

	it("does not leave an unobserved rejection when only iterating a failed stream", async () => {
		const stream = new EventStream<number, number>(
			() => false,
			(event) => event,
		);
		const failure = new Error("iterate only");
		const unhandled: unknown[] = [];
		const onUnhandled = (reason: unknown) => {
			unhandled.push(reason);
		};
		process.on("unhandledRejection", onUnhandled);
		try {
			stream.fail(failure);
			await expect(async () => {
				for await (const event of stream) void event;
			}).rejects.toBe(failure);
			await new Promise((resolve) => setImmediate(resolve));
			expect(unhandled).toEqual([]);
		} finally {
			process.off("unhandledRejection", onUnhandled);
		}
	});
});

function message(timestamp: number, durationMs?: number): AssistantMessage {
	return {
		role: "assistant",
		content: [],
		api: "openai-responses",
		provider: "openai",
		model: "m",
		usage: {
			input: 0,
			output: 0,
			cacheRead: 0,
			cacheWrite: 0,
			totalTokens: 0,
			cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
		},
		stopReason: "stop",
		timestamp,
		...(durationMs === undefined ? {} : { durationMs }),
	};
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe("AssistantMessageEventStream timing", () => {
	it("sets durationMs on the final done or error message of a response it saw start", async () => {
		const done = new AssistantMessageEventStream();
		const answer = message(Date.now());
		await sleep(20);
		done.push({ type: "done", reason: "stop", message: answer });
		expect(answer.durationMs).toBeGreaterThanOrEqual(15);
		expect((await done.result()).durationMs).toBe(answer.durationMs);

		const failed = new AssistantMessageEventStream();
		const error = { ...message(Date.now()), stopReason: "error" as const };
		failed.push({ type: "error", reason: "error", error });
		expect(error.durationMs).toBeGreaterThanOrEqual(0);

		const ended = new AssistantMessageEventStream();
		const result = message(Date.now());
		ended.end(result);
		expect(result.durationMs).toBeGreaterThanOrEqual(0);
	});

	it("keeps an existing duration, so a forwarding stream keeps the inner measurement", async () => {
		const outer = new AssistantMessageEventStream();
		await sleep(20);
		const inner = new AssistantMessageEventStream();
		const answer = message(Date.now());
		inner.push({ type: "done", reason: "stop", message: answer });
		const measured = answer.durationMs;
		outer.push({ type: "done", reason: "stop", message: answer });
		expect(answer.durationMs).toBe(measured);
		expect(measured).toBeLessThan(20);

		const preset = message(Date.now(), 1234);
		new AssistantMessageEventStream().push({ type: "done", reason: "stop", message: preset });
		expect(preset.durationMs).toBe(1234);
	});

	it("leaves a message untimed when it started before the stream, such as a fetched deferred result", () => {
		const fetched = message(Date.now() - 60_000);
		new AssistantMessageEventStream().push({ type: "done", reason: "stop", message: fetched });
		expect(fetched.durationMs).toBeUndefined();
	});

	it("does not time a message pushed after the stream completed", () => {
		const stream = new AssistantMessageEventStream();
		stream.push({ type: "done", reason: "stop", message: message(Date.now()) });
		const late = message(Date.now());
		stream.push({ type: "done", reason: "stop", message: late });
		expect(late.durationMs).toBeUndefined();
	});
});
