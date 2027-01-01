import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { copyStagingRunlogDist } from "./copy-staging-runlog-dist.mjs";

test("copies built run-log writer files into the SDK dist", (t) => {
	const root = mkdtempSync(join(tmpdir(), "knolo-copy-runlog-"));
	t.after(() => rmSync(root, { force: true, recursive: true }));
	const sourceDir = join(root, "source");
	const destDir = join(root, "dest");
	mkdirSync(sourceDir);
	writeFileSync(join(sourceDir, "index.js"), "export const writer = true;\n");
	writeFileSync(join(sourceDir, "index.d.ts"), "export declare const writer: true;\n");
	writeFileSync(join(sourceDir, "writer.js"), "export const start = true;\n");

	assert.equal(copyStagingRunlogDist({ sourceDir, destDir }), destDir);
	assert.equal(readFileSync(join(destDir, "index.js"), "utf8"), "export const writer = true;\n");
	assert.equal(readFileSync(join(destDir, "writer.js"), "utf8"), "export const start = true;\n");
	assert.throws(() => readFileSync(join(destDir, "index.d.ts"), "utf8"));
});

test("fails when the staging run-log writer is missing", (t) => {
	const root = mkdtempSync(join(tmpdir(), "knolo-copy-runlog-missing-"));
	t.after(() => rmSync(root, { force: true, recursive: true }));
	assert.throws(
		() => copyStagingRunlogDist({ sourceDir: join(root, "missing"), destDir: join(root, "dest") }),
		/prepare-staging-runlog/,
	);
});
