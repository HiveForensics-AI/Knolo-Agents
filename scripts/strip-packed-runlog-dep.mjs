import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const UNPUBLISHED_PACKAGE = "@knolo/runlog";

/** Remove the unpublished staging runlog dependency from a packed tarball. */
export function stripPackedRunlogDependency(tarballPath) {
	const extractDir = mkdtempSync(join(tmpdir(), "knolo-strip-runlog-"));
	try {
		execFileSync("tar", ["-xzf", tarballPath, "-C", extractDir]);
		const manifestPath = join(extractDir, "package", "package.json");
		const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
		let changed = false;
		for (const field of ["dependencies", "optionalDependencies", "peerDependencies"]) {
			if (manifest[field]?.[UNPUBLISHED_PACKAGE]) {
				delete manifest[field][UNPUBLISHED_PACKAGE];
				changed = true;
			}
		}
		if (!changed) return false;
		writeFileSync(manifestPath, `${JSON.stringify(manifest, null, "\t")}\n`);
		execFileSync("tar", ["-czf", tarballPath, "-C", extractDir, "package"]);
		return true;
	} finally {
		rmSync(extractDir, { force: true, recursive: true });
	}
}
