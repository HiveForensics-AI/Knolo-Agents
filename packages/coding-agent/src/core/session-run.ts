import { createRunControl, type RunControl, type RunLimits, type RunSnapshot, type RunStop } from "@knolo/agent-core";

/**
 * Owns one logical coding-session run: the shared controller, continuation
 * admission, and the settled snapshot. AgentSession stays the public facade.
 */
export class SessionRun {
	readonly control: RunControl;

	constructor(limits?: RunLimits) {
		this.control = createRunControl({ limits });
	}

	canAdmitModelRequest(): boolean {
		return this.control.canReserveModelRequest();
	}

	/** Returns true when another conversational request cannot be sent. */
	denyContinuationIfNeeded(): boolean {
		if (this.control.canReserveModelRequest()) return false;
		this.control.noteNeededModelRequest();
		return true;
	}

	requestCancel(): void {
		this.control.requestStop("cancelled");
	}

	settle(options: { aborted: boolean; failed: boolean }): RunSnapshot {
		const current = this.control.snapshot();
		let stop: RunStop = "completed";
		if (current.stop) stop = current.stop;
		else if (options.aborted || this.control.signal.aborted) stop = "cancelled";
		else if (options.failed) stop = "failed";
		return this.control.settle(stop);
	}

	dispose(): void {
		this.control.dispose();
	}
}
