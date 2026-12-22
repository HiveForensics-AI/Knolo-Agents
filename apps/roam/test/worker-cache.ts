// Session workers compile the same checkout at each fresh Knolo. Share their bytecode within one test run, not the Knolo's
// other caches (a provider's model catalog, for one). The runner owns and removes the target, each Knolo its link alone.

import { mkdir, symlink } from "node:fs/promises";
import { join } from "node:path";

/** Links a fresh Knolo's worker compile cache to this run's before its first fork. Outside the runner nothing is shared. */
export async function warmWorkers(cacheDir: string): Promise<void> {
	const shared = process.env.KNOLO_ROAM_TEST_WORKER_CACHE;
	if (shared === undefined) return;
	await mkdir(cacheDir, { recursive: true, mode: 0o700 });
	// A junction needs no privilege to create symbolic links on Windows. Never replace a Knolo's existing cache.
	await symlink(shared, join(cacheDir, "node"), process.platform === "win32" ? "junction" : "dir");
}
