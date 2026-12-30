import { mkdirSync, mkdtempSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { captureSnapshot, digestWorkspace } from "../src/core/subagents/snapshot.ts";
import { resolveDeclaredInputs } from "../src/core/verification/inputs.ts";
import { captureReviewBaseline, planReviewPacket } from "../src/core/verification/packets.ts";
import { changedInputs, indexWorkspace } from "../src/core/verification/workspace.ts";

function workspace(): string {
	return mkdtempSync(join(tmpdir(), "knolo-verify-ws-"));
}

describe("verification workspace", () => {
	it("indexes more than 256 files without using the child payload cap", async () => {
		const root = workspace();
		for (let index = 0; index < 256; index += 1) {
			writeFileSync(join(root, `file-${index}.txt`), "x");
		}
		await expect(captureSnapshot(root, ["*"])).resolves.toMatchObject({ files: expect.any(Map) });
		writeFileSync(join(root, "file-256.txt"), "x");
		const indexed = await indexWorkspace(root);
		expect(indexed.files.size).toBe(257);
		await expect(digestWorkspace(root)).resolves.toMatch(/^[a-f0-9]{64}$/);
		await expect(captureSnapshot(root, ["*"])).rejects.toThrow(/file cap/);
		await expect(captureSnapshot(root, ["file-0.txt"])).resolves.toMatchObject({ files: expect.any(Map) });
	});

	it("keeps a scoped child view under the byte ceiling", async () => {
		const root = workspace();
		writeFileSync(join(root, "small.ts"), "ok\n");
		writeFileSync(join(root, "huge.bin"), Buffer.alloc(2 * 1024 * 1024 + 1, 1));
		await expect(captureSnapshot(root, ["small.ts"])).resolves.toBeDefined();
		await expect(captureSnapshot(root, ["huge.bin"])).rejects.toThrow(/byte cap/);
		writeFileSync(join(root, "almost.bin"), Buffer.alloc(2 * 1024 * 1024 - 1, 1));
		await expect(captureSnapshot(root, ["almost.bin"])).resolves.toBeDefined();
	});

	it("records deleted, renamed, and directory membership changes", async () => {
		const root = workspace();
		mkdirSync(join(root, "src"));
		writeFileSync(join(root, "src", "a.ts"), "a\n");
		writeFileSync(join(root, "README.md"), "readme\n");
		const before = await indexWorkspace(root);
		renameSync(join(root, "src", "a.ts"), join(root, "src", "b.ts"));
		writeFileSync(join(root, "src", "c.ts"), "c\n");
		const after = await indexWorkspace(root);
		const changed = changedInputs(before, after).map((item) => item.path);
		expect(changed).toEqual(expect.arrayContaining(["src/a.ts", "src/b.ts", "src/c.ts", "src"]));
	});

	it("resolves declared inputs and treats a new matching file as a membership change", async () => {
		const root = workspace();
		mkdirSync(join(root, "pkg"));
		writeFileSync(join(root, "pkg", "index.ts"), "export {}\n");
		writeFileSync(join(root, "README.md"), "readme\n");
		const first = resolveDeclaredInputs(await indexWorkspace(root), {
			id: "pkg-check",
			version: "1",
			paths: ["pkg/**"],
			directoryMembership: ["pkg"],
			environmentId: "test",
			reviewRequired: true,
		});
		writeFileSync(join(root, "README.md"), "changed\n");
		const readmeOnly = resolveDeclaredInputs(await indexWorkspace(root), {
			id: "pkg-check",
			version: "1",
			paths: ["pkg/**"],
			directoryMembership: ["pkg"],
			environmentId: "test",
			reviewRequired: true,
		});
		expect(readmeOnly.digest).toBe(first.digest);
		writeFileSync(join(root, "pkg", "extra.ts"), "extra\n");
		const added = resolveDeclaredInputs(await indexWorkspace(root), {
			id: "pkg-check",
			version: "1",
			paths: ["pkg/**"],
			directoryMembership: ["pkg"],
			environmentId: "test",
			reviewRequired: true,
		});
		expect(added.digest).not.toBe(first.digest);
	});

	it("marks omitted changed files as incomplete review coverage", async () => {
		const root = workspace();
		mkdirSync(join(root, "src"));
		for (let index = 0; index < 80; index += 1) {
			writeFileSync(join(root, "src", `f${index}.ts`), `export const n${index} = ${index};\n`);
		}
		const baselineIndex = await indexWorkspace(root);
		const baseline = await captureReviewBaseline(root, baselineIndex);
		for (let index = 0; index < 80; index += 1) {
			writeFileSync(join(root, "src", `f${index}.ts`), `export const n${index} = ${index + 1};\n`);
		}
		const packet = await planReviewPacket({
			root,
			baseline,
			current: await indexWorkspace(root),
			declaredPaths: ["src"],
		});
		expect(packet.changed).toHaveLength(80);
		expect(packet.scope.length).toBeLessThanOrEqual(64);
		expect(packet.unresolved).toContain("coverage_incomplete");
	});

	it("keeps an incomplete baseline visible after later deletions drop below the file cap", async () => {
		const root = workspace();
		writeFileSync(join(root, "selector.ts"), "return blocks.join('')\n");
		for (let index = 0; index < 50_000; index += 1) {
			writeFileSync(join(root, `a-${String(index).padStart(5, "0")}.txt`), "a");
		}
		const baselineIndex = await indexWorkspace(root);
		expect(baselineIndex.incomplete).toContain("file_budget");
		const baseline = await captureReviewBaseline(root, baselineIndex);
		unlinkSync(join(root, "a-49999.txt"));
		const current = await indexWorkspace(root);
		expect(current.incomplete).not.toContain("file_budget");
		const packet = await planReviewPacket({
			root,
			baseline,
			current,
			declaredPaths: ["selector.ts"],
		});
		expect(packet.unresolved).toContain("file_budget");
	}, 120_000);

	it("expands declared globs into snapshot files for a large workspace", async () => {
		const root = workspace();
		mkdirSync(join(root, "src"));
		writeFileSync(join(root, "src", "only.ts"), "export const n = 1;\n");
		for (let index = 0; index < 260; index += 1) {
			writeFileSync(join(root, `bulk-${index}.txt`), "x");
		}
		const packet = await planReviewPacket({
			root,
			current: await indexWorkspace(root),
			declaredPaths: ["src/**"],
		});
		expect(packet.scope).toContain("src/only.ts");
		expect(packet.scope.some((path) => path.startsWith("bulk-"))).toBe(false);
		expect(packet.unresolved).not.toContain("coverage_incomplete");
	});

	it("includes parent-relative imported helpers in the review packet", async () => {
		const root = workspace();
		mkdirSync(join(root, "src"));
		mkdirSync(join(root, "helpers"));
		writeFileSync(
			join(root, "src", "selector.ts"),
			'import { keep } from "../helpers/blocks.ts";\nexport const n = 1;\n',
		);
		writeFileSync(join(root, "helpers", "blocks.ts"), "export const keep = true;\n");
		const baseline = await captureReviewBaseline(root, await indexWorkspace(root));
		writeFileSync(
			join(root, "src", "selector.ts"),
			'import { keep } from "../helpers/blocks.ts";\nexport const n = 2;\n',
		);
		const packet = await planReviewPacket({
			root,
			baseline,
			current: await indexWorkspace(root),
			declaredPaths: ["src/selector.ts"],
		});
		expect(packet.helpers).toContain("helpers/blocks.ts");
		expect(packet.scope).toContain("helpers/blocks.ts");
		expect(packet.hunks.join("\n")).toContain("helpers/blocks.ts");
	});

	it("keeps restricted file contents out of review packets", async () => {
		const root = workspace();
		writeFileSync(join(root, "selector.ts"), "return blocks[0]\n");
		writeFileSync(join(root, ".env"), "KNOLLO_PACKET_SECRET=do-not-leak\n");
		const baseline = await captureReviewBaseline(root, await indexWorkspace(root));
		expect([...baseline.contents.values()].join("\n")).not.toContain("KNOLLO_PACKET_SECRET");
		unlinkSync(join(root, ".env"));
		writeFileSync(join(root, "selector.ts"), "return blocks.join('')\n");
		const packet = await planReviewPacket({
			root,
			baseline,
			current: await indexWorkspace(root),
			declaredPaths: ["selector.ts"],
		});
		expect(packet.hunks.join("\n")).not.toContain("KNOLLO_PACKET_SECRET");
		expect(packet.scope).not.toContain(".env");
	});

	it("indexes a non-git dirty baseline without rewriting files", async () => {
		const root = workspace();
		writeFileSync(join(root, "dirty.ts"), "user edit\n");
		const indexed = await indexWorkspace(root);
		expect(indexed.files.get("dirty.ts")?.kind).toBe("file");
		expect(indexed.generation).toMatch(/^[a-f0-9]{64}$/);
	});
});
