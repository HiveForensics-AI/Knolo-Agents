import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { catalogRevision, readCatalogPublication } from "./publish-model-catalog-github.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));

test("builds a GitHub catalog index from the published snapshot", (t) => {
	const input = mkdtempSync(join(tmpdir(), "knolo-model-catalog-github-"));
	t.after(() => rmSync(input, { recursive: true, force: true }));
	const catalog = `${JSON.stringify({ anthropic: [{ id: "claude", type: "chat", provider: "anthropic" }] })}\n`;
	writeFileSync(join(input, "models.all.json"), catalog);
	const revision = catalogRevision(Buffer.from(catalog));
	writeFileSync(
		join(input, "publication.json"),
		`${JSON.stringify({ revision, minimumKnoloVersion: "1.7.1", sourceCommit: "abc" }, null, 2)}\n`,
	);

	const publication = readCatalogPublication(input);
	assert.equal(publication.revision, revision);
	assert.equal(publication.assetName, `${revision}.json`);
	assert.deepEqual(JSON.parse(publication.indexBytes.toString("utf8")).defaultRevision, revision);

	const dryRun = spawnSync(process.execPath, ["scripts/publish-model-catalog-github.mjs", "--input", input, "--dry-run"], {
		cwd: root,
		encoding: "utf8",
	});
	assert.equal(dryRun.status, 0, dryRun.stderr);
	assert.match(dryRun.stdout, /Validated GitHub catalog assets/);
});

test("rejects a publication revision that does not match models.all.json", (t) => {
	const input = mkdtempSync(join(tmpdir(), "knolo-model-catalog-github-mismatch-"));
	t.after(() => rmSync(input, { recursive: true, force: true }));
	writeFileSync(join(input, "models.all.json"), `${JSON.stringify({ anthropic: [] })}\n`);
	writeFileSync(
		join(input, "publication.json"),
		`${JSON.stringify({ revision: "sha256-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" })}\n`,
	);
	assert.throws(() => readCatalogPublication(input), /does not match models.all.json/);
});
