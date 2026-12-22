// Pack @knolo/sandbox into the p2 launcher directory. The tarball is generated, not committed.
// Guest images stay out of the pack; the launcher downloads them on first start.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
	copyFileSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	statSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const SANDBOX = join(ROOT, "packages/sandbox");
const DEST = join(ROOT, "apps/p2/plugins/envs/sandbox");
const NAME = "knolo-sandbox-0.14.0.tgz";
const TARBALL = join(DEST, NAME);
const LOCK = join(DEST, "host-package-lock.json");
const force = process.argv.includes("--force");

function newestMtime(dir) {
	let newest = 0;
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		if (entry.name === "node_modules") continue;
		const path = join(dir, entry.name);
		newest = Math.max(newest, entry.isDirectory() ? newestMtime(path) : statSync(path).mtimeMs);
	}
	return newest;
}

function integrityOf(path) {
	return `sha512-${createHash("sha512").update(readFileSync(path)).digest("base64")}`;
}

function updateLock(integrity) {
	const lock = JSON.parse(readFileSync(LOCK, "utf8"));
	const pkg = lock.packages?.["node_modules/@knolo/sandbox"];
	if (!pkg) throw new Error("host-package-lock.json is missing node_modules/@knolo/sandbox");
	if (pkg.integrity === integrity) return;
	pkg.integrity = integrity;
	writeFileSync(LOCK, `${JSON.stringify(lock, null, "\t")}\n`);
}

const stale = !existsSync(TARBALL) || newestMtime(SANDBOX) > statSync(TARBALL).mtimeMs;
if (force || stale) {
	mkdirSync(DEST, { recursive: true });
	const tmp = mkdtempSync(join(tmpdir(), "knolo-sandbox-pack-"));
	try {
		const packed = spawnSync("npm", ["pack", "--pack-destination", tmp], {
			cwd: SANDBOX,
			encoding: "utf8",
		});
		if (packed.status !== 0) {
			throw new Error(packed.stderr || packed.stdout || `npm pack exited ${packed.status}`);
		}
		const produced = packed.stdout.trim().split("\n").at(-1);
		if (produced !== NAME) throw new Error(`npm pack produced ${produced}, expected ${NAME}`);
		copyFileSync(join(tmp, NAME), TARBALL);
	} finally {
		rmSync(tmp, { recursive: true, force: true });
	}
}

if (force || stale) updateLock(integrityOf(TARBALL));
console.log(TARBALL);
