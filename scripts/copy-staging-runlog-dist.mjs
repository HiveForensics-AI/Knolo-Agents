#!/usr/bin/env node

import { cpSync, existsSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const defaultSource = join(repoRoot, ".knolo-staging", "runlog", "dist");
const defaultDest = join(repoRoot, "packages", "coding-agent", "dist", "vendor", "runlog");

/** Copy the built staging run-log writer into the coding-agent SDK dist. */
export function copyStagingRunlogDist({ sourceDir = defaultSource, destDir = defaultDest } = {}) {
	if (!existsSync(join(sourceDir, "index.js"))) {
		throw new Error("Staging @knolo/runlog is not built. Run node scripts/prepare-staging-runlog.mjs.");
	}
	rmSync(destDir, { force: true, recursive: true });
	mkdirSync(destDir, { recursive: true });
	let copied = 0;
	for (const name of readdirSync(sourceDir)) {
		if (!name.endsWith(".js")) continue;
		cpSync(join(sourceDir, name), join(destDir, name));
		copied += 1;
	}
	if (copied === 0) {
		throw new Error(`No run-log writer files found in ${sourceDir}.`);
	}
	return destDir;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
	copyStagingRunlogDist();
}
