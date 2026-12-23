/**
 * Interrupted-turn recovery
 *
 * Recovery writes stay off unless the host or a global setting enables them.
 * Inspection is always available. Repair never reruns the interrupted tool.
 *
 * From packages/coding-agent:
 *   node --experimental-strip-types examples/sdk/16-interrupted-turn.ts
 */

import { createAgentSession, SessionManager, SettingsManager } from "@knolo/agent";

const { session: inspectOnly } = await createAgentSession({
	sessionManager: SessionManager.inMemory(),
	settingsManager: SettingsManager.inMemory(),
});

try {
	console.log("Recovery enabled by default:", inspectOnly.isInterruptedTurnRecoveryEnabled());
	console.log("Inspection:", inspectOnly.inspectInterruptedTurn());
} finally {
	inspectOnly.dispose();
}

const { session } = await createAgentSession({
	sessionManager: SessionManager.inMemory(),
	settingsManager: SettingsManager.inMemory(),
	interruptedTurnRecovery: true,
});

try {
	const inspection = session.inspectInterruptedTurn();
	console.log("Recovery enabled:", session.isInterruptedTurnRecoveryEnabled());
	console.log("Inspection:", inspection);

	if (inspection.status === "incomplete_tail" && inspection.assistantEntryId) {
		const repaired = await session.resolveInterruptedTurn({
			expectedLeafId: inspection.leafId,
			assistantEntryId: inspection.assistantEntryId,
			action: "mark_interrupted",
		});
		console.log("After repair:", repaired);
	}
} finally {
	session.dispose();
}
