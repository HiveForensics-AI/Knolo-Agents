import { AsyncLocalStorage } from "node:async_hooks";
import type { RunLogRecorder } from "./recorder.ts";

const storage = new AsyncLocalStorage<RunLogRecorder>();
const sessionRecorders = new Map<string, RunLogRecorder>();
let testFallback: RunLogRecorder | undefined;

/** Test-only fallback used when a child run has no session id. */
export function setActiveRunLogRecorder(recorder: RunLogRecorder | undefined): void {
	testFallback = recorder;
}

export function bindSessionRunLogRecorder(sessionId: string, recorder: RunLogRecorder | undefined): void {
	if (!sessionId) return;
	if (recorder) sessionRecorders.set(sessionId, recorder);
	else sessionRecorders.delete(sessionId);
}

export function getActiveRunLogRecorder(sessionId?: string): RunLogRecorder | undefined {
	const scoped = storage.getStore();
	if (scoped) return scoped;
	if (sessionId) {
		const bound = sessionRecorders.get(sessionId);
		if (bound) return bound;
	}
	return testFallback;
}

export function runWithRunLogRecorder<T>(recorder: RunLogRecorder, run: () => Promise<T>): Promise<T> {
	return storage.run(recorder, run);
}
