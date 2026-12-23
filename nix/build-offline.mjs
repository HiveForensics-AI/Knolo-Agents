#!/usr/bin/env node
// Nix installs the workspace with npm and does not put pnpm on PATH.
// Root `build:offline` shells out to pnpm, so the flake builds each package
// through npm instead.
import { spawnSync } from "node:child_process";
import {
	closeSync,
	existsSync,
	lstatSync,
	openSync,
	readdirSync,
	readFileSync,
	readSync,
	realpathSync,
	writeFileSync,
} from "node:fs";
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

const ENV_NODE_SHEBANG = /^#!\/usr\/bin\/env(?:\s+-S)?\s+node(?=$|\s)/;

export function npmBuildEnv(root, env = process.env) {
	const bin = join(root, "node_modules", ".bin");
	const separator = process.platform === "win32" ? ";" : ":";
	return {
		...env,
		PATH: `${bin}${separator}${env.PATH ?? ""}`,
	};
}

export function rewriteEnvNodeShebang(contents, nodePath) {
	const newline = contents.indexOf("\n");
	const firstLine = newline === -1 ? contents : contents.slice(0, newline);
	if (!ENV_NODE_SHEBANG.test(firstLine)) return null;
	const rewritten = firstLine.replace(ENV_NODE_SHEBANG, `#!${nodePath}`);
	return rewritten + (newline === -1 ? "" : contents.slice(newline));
}

function collectNodeModulesDirs(root) {
	const dirs = [];
	const rootModules = join(root, "node_modules");
	if (existsSync(rootModules)) dirs.push(rootModules);
	for (const workspaceRoot of ["packages", "apps"]) {
		const workspaceDir = join(root, workspaceRoot);
		if (!existsSync(workspaceDir)) continue;
		for (const entry of readdirSync(workspaceDir, { withFileTypes: true })) {
			if (!entry.isDirectory()) continue;
			const nested = join(workspaceDir, entry.name, "node_modules");
			if (existsSync(nested)) dirs.push(nested);
		}
	}
	return dirs;
}

function patchFileShebang(file, nodePath, seen) {
	let real;
	try {
		real = realpathSync(file);
	} catch {
		return;
	}
	if (seen.has(real)) return;
	seen.add(real);

	let stat;
	try {
		stat = lstatSync(real);
	} catch {
		return;
	}
	if (!stat.isFile()) return;

	const fd = openSync(real, "r");
	const prefix = Buffer.alloc(128);
	let bytesRead = 0;
	try {
		bytesRead = readSync(fd, prefix, 0, prefix.length, 0);
	} finally {
		closeSync(fd);
	}
	if (bytesRead < 2 || prefix[0] !== 0x23 || prefix[1] !== 0x21) return;

	const contents = readFileSync(real, "utf8");
	const rewritten = rewriteEnvNodeShebang(contents, nodePath);
	if (rewritten === null) return;
	writeFileSync(real, rewritten);
}

function walkAndPatch(dir, nodePath, seen) {
	let entries;
	try {
		entries = readdirSync(dir, { withFileTypes: true });
	} catch {
		return;
	}
	for (const entry of entries) {
		const path = join(dir, entry.name);
		if (entry.isDirectory()) {
			walkAndPatch(path, nodePath, seen);
			continue;
		}
		if (entry.isSymbolicLink() || entry.isFile()) {
			patchFileShebang(path, nodePath, seen);
		}
	}
}

// npm workspace installs keep a nested TypeScript under packages/agents and
// packages/spawn. Those bins still start with `#!/usr/bin/env node`, and the
// Nix sandbox has no `/usr/bin/env`. Point them at the Node already running
// this helper so `npm run build` can execute `tsc`.
export function patchNodeShebangs(root, nodePath = process.execPath) {
	const seen = new Set();
	for (const dir of collectNodeModulesDirs(root)) {
		walkAndPatch(dir, nodePath, seen);
	}
}

export function runOfflineBuild(root = join(dirname(fileURLToPath(import.meta.url)), "..")) {
	patchNodeShebangs(root);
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
