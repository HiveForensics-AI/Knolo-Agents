// Root prepare installs the local pnpm 11 CLI used by package-install tests.
// npm --prefix from a workspace lifecycle can retarget the workspace root on
// Windows and re-enter prepare. Install from tools/pnpm-cli with workspaces off.
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const prefix = join(root, "tools", "pnpm-cli");
const npm = process.platform === "win32" ? "npm.cmd" : "npm";
const env = { ...process.env };
for (const key of Object.keys(env)) {
	const lower = key.toLowerCase();
	if (lower === "npm_config_prefix" || lower === "npm_config_local_prefix" || key === "PREFIX") {
		delete env[key];
	}
}

const result = spawnSync(
	npm,
	["install", "--ignore-scripts", "--no-package-lock", "--workspaces=false", "--no-audit", "--no-fund"],
	{
		cwd: prefix,
		env,
		stdio: "inherit",
		shell: process.platform === "win32",
	},
);
if (result.error) throw result.error;
process.exit(result.status ?? 1);
