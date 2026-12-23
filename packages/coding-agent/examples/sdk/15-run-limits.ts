/**
 * Run Limits
 *
 * Optional ceilings for one logical run. Missing fields stay unrestricted.
 * These limits are not a security sandbox.
 *
 * From packages/coding-agent:
 *   node --experimental-strip-types examples/sdk/15-run-limits.ts
 */

import { createAgentSession, SessionManager, SettingsManager } from "@knolo/agent";

const { session } = await createAgentSession({
	sessionManager: SessionManager.inMemory(),
	settingsManager: SettingsManager.inMemory(),
	runLimits: {
		maxParallelTools: 4,
		maxModelRequests: 20,
		maxToolCalls: 64,
		maxNestedDepth: 3,
		maxDurationMs: 300_000,
	},
});

try {
	console.log("Configured run limits:", session.getRunLimits());
	console.log("Run snapshot before the first prompt:", session.getRunSnapshot() ?? "(none)");
} finally {
	session.dispose();
}
