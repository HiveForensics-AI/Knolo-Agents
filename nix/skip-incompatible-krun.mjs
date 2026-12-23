#!/usr/bin/env node

// npm workspaces install every local package. The krun runners declare os/cpu,
// so npm ci fails on hosts they do not support. Remove the runners that cannot
// run on this host before the Nix workspace install. Darwin arm64 keeps the
// Darwin runner; Linux x64 keeps the Linux runner.

import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";

const runners = [
	{
		cpu: "arm64",
		dir: "packages/sandbox-krun-darwin-arm64",
		name: "@knolo/sandbox-krun-runner-darwin-arm64",
		os: "darwin",
	},
	{
		cpu: "x64",
		dir: "packages/sandbox-krun-linux-x64",
		name: "@knolo/sandbox-krun-runner-linux-x64",
		os: "linux",
	},
];

const hostOs = process.platform;
const hostCpu = process.arch === "x64" ? "x64" : process.arch;
const skipped = runners.filter((runner) => runner.os !== hostOs || runner.cpu !== hostCpu);

if (skipped.length === 0) {
	process.exit(0);
}

const sandboxPath = "packages/sandbox/package.json";
const sandbox = JSON.parse(readFileSync(sandboxPath, "utf8"));
const lockPath = "package-lock.json";
const lock = JSON.parse(readFileSync(lockPath, "utf8"));

for (const runner of skipped) {
	if (sandbox.optionalDependencies) {
		delete sandbox.optionalDependencies[runner.name];
	}
	if (lock.packages?.["packages/sandbox"]?.optionalDependencies) {
		delete lock.packages["packages/sandbox"].optionalDependencies[runner.name];
	}
	delete lock.packages?.[`node_modules/${runner.name}`];
	delete lock.packages?.[runner.dir];
	if (existsSync(runner.dir)) {
		rmSync(runner.dir, { recursive: true, force: true });
	}
	console.log(`Skipped ${runner.name} on ${hostOs}-${hostCpu}`);
}

writeFileSync(sandboxPath, `${JSON.stringify(sandbox, null, 2)}\n`);
writeFileSync(lockPath, `${JSON.stringify(lock, null, 2)}\n`);
