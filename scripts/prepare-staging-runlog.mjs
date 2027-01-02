#!/usr/bin/env node
// Build unpublished @knolo/runlog from knolo-core staging and place the built
// package where Knolo-Agents can depend on it. Source stays in the staging
// checkout; this script copies only the built package files.

import { spawnSync } from "node:child_process";
import {
	cpSync,
	existsSync,
	mkdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const KNOLO_CORE_STAGING_COMMIT = "e8eefcfacabadbc831226b7ed7f9139a5d1486f9";
export const KNOLO_CORE_STAGING_REPO = "https://github.com/HiveForensics-AI/knolo-core.git";

const scriptDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(scriptDir, "..");
const stagingRoot = resolve(process.env.KNOLO_CORE_STAGING ?? join(repoRoot, ".knolo-staging", "knolo-core"));
const outputRoot = join(repoRoot, ".knolo-staging");
const runlogOut = join(outputRoot, "runlog");
const coreOut = join(outputRoot, "core");

function run(command, args, cwd) {
	const result = spawnSync(command, args, { cwd, stdio: "inherit", env: process.env });
	if (result.error) throw result.error;
	if (result.status !== 0) {
		throw new Error(`${command} ${args.join(" ")} failed in ${cwd}`);
	}
}

function isNpmCliPath(candidate) {
	return typeof candidate === "string" && /(?:^|[/\\])npm-cli\.js$/.test(candidate);
}

function npmCliCandidates(name) {
	const execDir = dirname(process.execPath);
	return [
		name === "npm" && isNpmCliPath(process.env.npm_execpath) ? process.env.npm_execpath : undefined,
		join(execDir, "node_modules", "npm", "bin", `${name}-cli.js`),
		join(execDir, "..", "lib", "node_modules", "npm", "bin", `${name}-cli.js`),
	].filter(Boolean);
}

export function resolveNpmCli(name) {
	for (const candidate of npmCliCandidates(name)) {
		if (existsSync(candidate)) return candidate;
	}
	throw new Error(`Cannot locate the ${name} CLI next to ${process.execPath}`);
}

function runNpm(args, cwd) {
	run(process.execPath, [resolveNpmCli("npm"), ...args], cwd);
}

function runNpx(args, cwd) {
	run(process.execPath, [resolveNpmCli("npx"), ...args], cwd);
}

function git(args, cwd) {
	run("git", args, cwd);
}

function ensureCheckout() {
	if (existsSync(join(stagingRoot, ".git")) || existsSync(join(stagingRoot, "packages", "runlog", "package.json"))) {
		if (existsSync(join(stagingRoot, ".git"))) {
			const head = spawnSync("git", ["rev-parse", "HEAD"], { cwd: stagingRoot, encoding: "utf8" });
			if (head.status === 0 && head.stdout.trim() === KNOLO_CORE_STAGING_COMMIT) {
				return;
			}
			git(["fetch", "--depth", "1", "origin", KNOLO_CORE_STAGING_COMMIT], stagingRoot);
			git(["checkout", "--detach", KNOLO_CORE_STAGING_COMMIT], stagingRoot);
			return;
		}
		return;
	}
	mkdirSync(dirname(stagingRoot), { recursive: true });
	git(["clone", "--filter=blob:none", KNOLO_CORE_STAGING_REPO, stagingRoot], repoRoot);
	git(["checkout", "--detach", KNOLO_CORE_STAGING_COMMIT], stagingRoot);
}

function buildStaging() {
	if (!existsSync(join(stagingRoot, "node_modules"))) {
		runNpm(["install", "--ignore-scripts"], stagingRoot);
	}
	runNpm(["run", "build", "--workspace", "@knolo/core"], stagingRoot);
	runNpx(["tsc", "-p", "packages/runlog/tsconfig.json"], stagingRoot);
}

function copyBuiltPackage(fromDir, toDir) {
	rmSync(toDir, { recursive: true, force: true });
	mkdirSync(toDir, { recursive: true });
	const manifest = JSON.parse(readFileSync(join(fromDir, "package.json"), "utf8"));
	delete manifest.devDependencies;
	delete manifest.scripts;
	writeFileSync(join(toDir, "package.json"), `${JSON.stringify(manifest, null, 2)}\n`);
	cpSync(join(fromDir, "dist"), join(toDir, "dist"), { recursive: true });
	const readme = join(fromDir, "README.md");
	if (existsSync(readme)) cpSync(readme, join(toDir, "README.md"));
}

function writePin() {
	writeFileSync(
		join(outputRoot, "PIN.json"),
		`${JSON.stringify(
			{
				commit: KNOLO_CORE_STAGING_COMMIT,
				core: "6.2.8",
				runlog: "0.1.0",
			},
			null,
			2,
		)}\n`,
	);
}

function alreadyPrepared() {
	const pinPath = join(outputRoot, "PIN.json");
	if (!existsSync(pinPath) || !existsSync(join(runlogOut, "dist", "index.js"))) return false;
	try {
		const pin = JSON.parse(readFileSync(pinPath, "utf8"));
		return pin.commit === KNOLO_CORE_STAGING_COMMIT;
	} catch {
		return false;
	}
}

export function prepareStagingRunlog() {
	if (alreadyPrepared() && process.env.KNOLO_STAGING_FORCE !== "1") {
		return { runlogOut, coreOut, skipped: true };
	}
	ensureCheckout();
	buildStaging();
	mkdirSync(outputRoot, { recursive: true });
	copyBuiltPackage(join(stagingRoot, "packages", "core"), coreOut);
	copyBuiltPackage(join(stagingRoot, "packages", "runlog"), runlogOut);
	writePin();
	return { runlogOut, coreOut, skipped: false };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
	prepareStagingRunlog();
}
