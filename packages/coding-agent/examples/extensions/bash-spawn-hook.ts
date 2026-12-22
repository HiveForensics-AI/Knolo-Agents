/**
 * Bash Spawn Hook Example
 *
 * Adjusts command, cwd, and env before execution.
 *
 * Usage:
 *   knolo-agent -e ./bash-spawn-hook.ts
 */

import type { ExtensionAPI } from "@knolo/agent";
import { createBashTool } from "@knolo/agent";

export default function (knolo: ExtensionAPI) {
	const cwd = process.cwd();

	const bashTool = createBashTool(cwd, {
		spawnHook: ({ command, cwd, env }) => ({
			command: `source ~/.profile\n${command}`,
			cwd,
			env: { ...env, KNOLO_SPAWN_HOOK: "1" },
		}),
	});

	knolo.registerTool({
		...bashTool,
		execute: async (id, params, signal, onUpdate, _ctx) => {
			return bashTool.execute(id, params, signal, onUpdate);
		},
	});
}
