/**
 * Managed subagents
 *
 * Managed read-only scouts and reviewers stay off unless the host or a global
 * setting enables them. `hostSubagents: { enabled: false }` always wins.
 *
 * From packages/coding-agent:
 *   node --experimental-strip-types examples/sdk/17-managed-subagents.ts
 */

import { createAgentSession, SessionManager, SettingsManager } from "@knolo/agent";

const { session: defaultSession } = await createAgentSession({
	sessionManager: SessionManager.inMemory(),
	settingsManager: SettingsManager.inMemory(),
});

try {
	console.log("Default managed status:", defaultSession.getSubagentStatus());
} finally {
	defaultSession.dispose();
}

const { session } = await createAgentSession({
	sessionManager: SessionManager.inMemory(),
	settingsManager: SettingsManager.inMemory(),
	subagents: {
		enabled: true,
		maxActive: 2,
		maxQueued: 8,
		review: "on-risk",
	},
});

try {
	console.log("Enabled managed status:", session.getSubagentStatus());
	console.log("Can complete managed work:", await session.canCompleteManagedWork());
} finally {
	session.dispose();
}

const { session: denied } = await createAgentSession({
	sessionManager: SessionManager.inMemory(),
	settingsManager: SettingsManager.inMemory(),
	subagents: { enabled: true },
	hostSubagents: { enabled: false },
});

try {
	console.log("Host-denied managed status:", denied.getSubagentStatus());
} finally {
	denied.dispose();
}
