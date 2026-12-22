// The terminals plugin's test Knolo owns its scope across restarts.

import type { WorkspaceId } from "@knolo/roam/v1";
import { listTerminals } from "@knolo/roam/v1/server";
import type { TestServer } from "@knolo/roam/v1/testing";
import { closeTerminalScope, daemonConnection } from "../../../test/kept-terminals.ts";
import { terminalsPlugin } from "../plugin.ts";

/** Final teardown: clients, server, then all kept terminals of this Knolo. */
export function closeTerminalTest(knolo: WorkspaceId, ...resources: Pick<TestServer, "close">[]): Promise<void> {
	return closeTerminalScope(scopeOf(knolo), ...resources);
}

/** The kept terminals of Knolo `knolo` on this machine, as a daemon of the test's own lists them. */
export function keptOf(knolo: WorkspaceId): Promise<Awaited<ReturnType<typeof listTerminals>>> {
	return daemonConnection((connection) => listTerminals(connection, scopeOf(knolo)));
}

/** The kept terminals' scope of Knolo `knolo` (the host's). */
export function scopeOf(knolo: WorkspaceId): string {
	return `${terminalsPlugin.id("kept")}:${knolo}`;
}
