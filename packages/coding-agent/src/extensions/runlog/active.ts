import type { RunLogRecorder } from "./recorder.ts";

let active: RunLogRecorder | undefined;

export function setActiveRunLogRecorder(recorder: RunLogRecorder | undefined): void {
	active = recorder;
}

export function getActiveRunLogRecorder(): RunLogRecorder | undefined {
	return active;
}
