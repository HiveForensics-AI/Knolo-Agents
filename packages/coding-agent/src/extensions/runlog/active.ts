import { AsyncLocalStorage } from "node:async_hooks";
import type { RunLogRecorder } from "./recorder.ts";

const storage = new AsyncLocalStorage<RunLogRecorder>();
let root: RunLogRecorder | undefined;

export function setActiveRunLogRecorder(recorder: RunLogRecorder | undefined): void {
	root = recorder;
}

export function getActiveRunLogRecorder(): RunLogRecorder | undefined {
	return storage.getStore() ?? root;
}

export function runWithRunLogRecorder<T>(recorder: RunLogRecorder, run: () => Promise<T>): Promise<T> {
	return storage.run(recorder, run);
}
