import type { AssistantMessage, AssistantMessageEvent } from "../types.ts";

class FifoQueue<T> {
	private incoming: T[] = [];
	private outgoing: T[] = [];

	get length(): number {
		return this.incoming.length + this.outgoing.length;
	}

	enqueue(value: T): void {
		this.incoming.push(value);
	}

	dequeue(): T | undefined {
		if (this.outgoing.length === 0) {
			while (this.incoming.length > 0) {
				this.outgoing.push(this.incoming.pop()!);
			}
		}
		return this.outgoing.pop();
	}
}

type StreamState = "open" | "completed" | "failed";

type StreamOutcome<R> = { kind: "ok"; value: R } | { kind: "err"; error: unknown };

type StreamWaiter<T> = {
	resolve: (value: IteratorResult<T>) => void;
	reject: (error: unknown) => void;
};

/** Thrown by `result()` when a stream ends without a terminal event or an explicit result. */
export class EventStreamMissingResultError extends Error {
	constructor() {
		super("Event stream ended without a result");
		this.name = "EventStreamMissingResultError";
	}
}

// Generic event stream class for async iteration
export class EventStream<T, R = T> implements AsyncIterable<T> {
	private queue = new FifoQueue<T>();
	private waiting = new FifoQueue<StreamWaiter<T>>();
	protected done = false;
	private state: StreamState = "open";
	private outcome: StreamOutcome<R> | undefined;
	private endedWithoutResult = false;
	private outcomePromise: Promise<StreamOutcome<R>>;
	private resolveOutcome!: (outcome: StreamOutcome<R>) => void;
	private isComplete: (event: T) => boolean;
	private extractResult: (event: T) => R;

	constructor(isComplete: (event: T) => boolean, extractResult: (event: T) => R) {
		this.isComplete = isComplete;
		this.extractResult = extractResult;
		this.outcomePromise = new Promise((resolve) => {
			this.resolveOutcome = resolve;
		});
	}

	push(event: T): void {
		if (this.done) return;

		let terminal = false;
		if (this.isComplete(event)) {
			try {
				this.completeOk(this.extractResult(event));
				terminal = true;
			} catch (error) {
				this.deliver(event);
				this.fail(error);
				return;
			}
		}

		this.deliver(event);
		if (terminal) this.completeWaitingIterators();
	}

	/**
	 * Fail the stream with `error`. Buffered events remain readable; the next pull
	 * after those events rejects with the same reason. `undefined` is preserved.
	 */
	fail(error: unknown): void {
		if (this.state === "completed" || this.state === "failed") return;
		if (this.endedWithoutResult && this.state === "open") return;
		this.state = "failed";
		this.done = true;
		this.settle({ kind: "err", error });
		this.rejectWaitingIterators(error);
	}

	end(result?: R): void {
		if (this.state === "failed") return;
		if (result !== undefined) {
			this.completeOk(result);
		} else if (this.state === "open") {
			this.done = true;
			this.endedWithoutResult = true;
		} else {
			this.done = true;
		}
		this.completeWaitingIterators();
	}

	async *[Symbol.asyncIterator](): AsyncIterator<T> {
		while (true) {
			if (this.queue.length > 0) {
				yield this.queue.dequeue()!;
				continue;
			}
			if (this.state === "failed") {
				throw this.outcome?.kind === "err" ? this.outcome.error : undefined;
			}
			if (this.done) {
				return;
			}
			const result = await new Promise<IteratorResult<T>>((resolve, reject) => {
				this.waiting.enqueue({ resolve, reject });
			});
			if (result.done) return;
			yield result.value;
		}
	}

	result(): Promise<R> {
		if (!this.outcome && this.endedWithoutResult && this.state !== "failed") {
			this.state = "failed";
			this.settle({ kind: "err", error: new EventStreamMissingResultError() });
		}
		return this.outcomePromise.then((outcome) => {
			if (outcome.kind === "ok") return outcome.value;
			throw outcome.error;
		});
	}

	private completeOk(result: R): void {
		if (this.state === "completed" || this.state === "failed") return;
		this.state = "completed";
		this.done = true;
		this.endedWithoutResult = false;
		this.settle({ kind: "ok", value: result });
	}

	private settle(outcome: StreamOutcome<R>): void {
		if (this.outcome) return;
		this.outcome = outcome;
		this.resolveOutcome(outcome);
	}

	private deliver(event: T): void {
		const waiter = this.waiting.dequeue();
		if (waiter) {
			waiter.resolve({ value: event, done: false });
		} else {
			this.queue.enqueue(event);
		}
	}

	private completeWaitingIterators(): void {
		while (this.waiting.length > 0) {
			const waiter = this.waiting.dequeue()!;
			waiter.resolve({ value: undefined as never, done: true });
		}
	}

	private rejectWaitingIterators(error: unknown): void {
		while (this.waiting.length > 0) {
			const waiter = this.waiting.dequeue()!;
			waiter.reject(error);
		}
	}
}

/**
 * Event stream of one assistant response. It also times the response: the final message (`done` or `error` event, or
 * the result passed to `end()`) gets `durationMs`, measured with a monotonic clock from the stream's creation, unless
 * the message already has one or its `timestamp` predates the stream. A stream that forwards a response which started
 * elsewhere, such as a deferred result fetched later, therefore leaves it untimed.
 */
export class AssistantMessageEventStream extends EventStream<AssistantMessageEvent, AssistantMessage> {
	readonly #startedAt = Date.now();
	readonly #startedAtMonotonic = performance.now();

	constructor() {
		super(
			(event) => event.type === "done" || event.type === "error",
			(event) => {
				if (event.type === "done") {
					return event.message;
				} else if (event.type === "error") {
					return event.error;
				}
				throw new Error("Unexpected event type for final result");
			},
		);
	}

	override push(event: AssistantMessageEvent): void {
		if (event.type === "done") this.#time(event.message);
		else if (event.type === "error") this.#time(event.error);
		super.push(event);
	}

	override end(result?: AssistantMessage): void {
		if (result !== undefined) this.#time(result);
		super.end(result);
	}

	#time(message: AssistantMessage): void {
		if (this.done || message.durationMs !== undefined || message.timestamp < this.#startedAt) return;
		message.durationMs = Math.max(0, Math.round(performance.now() - this.#startedAtMonotonic));
	}
}

/** Factory function for AssistantMessageEventStream (for use in extensions) */
export function createAssistantMessageEventStream(): AssistantMessageEventStream {
	return new AssistantMessageEventStream();
}
