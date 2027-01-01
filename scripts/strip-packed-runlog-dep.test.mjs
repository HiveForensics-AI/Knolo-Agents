import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { stripPackedRunlogDependency } from "./strip-packed-runlog-dep.mjs";

test("strips the unpublished runlog dependency from a packed tarball", (t) => {
	const root = mkdtempSync(join(tmpdir(), "knolo-strip-runlog-test-"));
	t.after(() => rmSync(root, { force: true, recursive: true }));
	const packageDir = join(root, "package");
	mkdirSync(packageDir);
	writeFileSync(
		join(packageDir, "package.json"),
		`${JSON.stringify(
			{
				name: "@knolo/agent",
				version: "1.12.0",
				dependencies: {
					"@knolo/ai": "1.12.0",
					"@knolo/runlog": "file:../../.knolo-staging/runlog",
				},
			},
			null,
			"\t",
		)}\n`,
	);
	const tarballPath = join(root, "agent.tgz");
	execFileSync("tar", ["-czf", tarballPath, "-C", root, "package"]);

	assert.equal(stripPackedRunlogDependency(tarballPath), true);

	const extractDir = join(root, "extracted");
	mkdirSync(extractDir);
	execFileSync("tar", ["-xzf", tarballPath, "-C", extractDir]);
	const manifest = JSON.parse(readFileSync(join(extractDir, "package", "package.json"), "utf8"));
	assert.equal(manifest.dependencies["@knolo/ai"], "1.12.0");
	assert.equal(manifest.dependencies["@knolo/runlog"], undefined);
	assert.equal(stripPackedRunlogDependency(tarballPath), false);
});
