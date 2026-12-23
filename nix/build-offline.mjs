#!/usr/bin/env node
// Nix installs the workspace with npm and does not put pnpm on PATH.
// Root `build:offline` shells out to pnpm, so the flake builds each package
// through npm instead.
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const steps = [
	["packages/telemetry", "build"],
	["packages/schema", "build"],
	["packages/chord", "build"],
	["packages/tui", "build"],
	["packages/codemode", "build"],
	["packages/mcp", "build"],
	["packages/ai", "build:offline"],
	["packages/durable", "build"],
	["packages/env", "build"],
	["packages/agent", "build"],
	["packages/coding-agent", "build"],
	["packages/agents", "build"],
	["packages/spawn", "build"],
];

export function npmBuildEnv(root, env = process.env) {
	const bin = join(root, "node_modules", ".bin");
	const separator = process.platform === "win32" ? ";" : ":";
	return {
		...env,
		PATH: `${bin}${separator}${env.PATH ?? ""}`,
	};
}

export function runOfflineBuild(root = join(dirname(fileURLToPath(import.meta.url)), "..")) {
	const env = npmBuildEnv(root);
	for (const [dir, script] of steps) {
		const result = spawnSync("npm", ["run", script], {
			cwd: join(root, dir),
			env,
			stdio: "inherit",
		});
		if (result.error) throw result.error;
		if (result.status !== 0) process.exit(result.status ?? 1);
	}
}

const invokedDirectly =
	Boolean(process.argv[1]) && import.meta.url === pathToFileURL(process.argv[1]).href;
if (invokedDirectly) runOfflineBuild();
