import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { assembleChildPrompt, historyAllowance } from "../src/core/subagents/context.ts";
import { type Assignment, parseAssignment, parseSubmission } from "../src/core/subagents/contracts.ts";
import { acceptSubmission } from "../src/core/subagents/report.ts";
import {
	captureSnapshot,
	digestSnapshot,
	digestWorkspace,
	listSnapshot,
	readSnapshot,
	searchSnapshot,
} from "../src/core/subagents/snapshot.ts";

function assignment(overrides: Partial<Assignment> = {}): Assignment {
	return parseAssignment({
		taskId: "task-1",
		attempt: 1,
		parentSessionId: "session-1",
		anchorEntryId: "entry-1",
		goalRevision: 1,
		snapshotId: "snap-1",
		role: "scout",
		question: "Does the selector keep both blocks?",
		criteria: [{ id: "both-blocks", requirement: "Keep every text block", required: true }],
		scope: ["selector.ts"],
		deadlineMs: 120_000,
		maxTurns: 6,
		...overrides,
	});
}

describe("subagent protocol", () => {
	it("rejects unknown submission properties and empty summaries", () => {
		expect(() => parseSubmission({ summary: "", findings: [], blockers: [] })).toThrow();
		expect(() => parseSubmission({ summary: "ok", findings: [], blockers: [], extra: true })).toThrow();
	});

	it("captures scoped files and rejects traversal, secrets, and symlinks", async () => {
		const root = mkdtempSync(join(tmpdir(), "knolo-snapshot-"));
		writeFileSync(join(root, "selector.ts"), "export const keep = true;\n");
		writeFileSync(join(root, ".env"), "SECRET=1\n");
		mkdirSync(join(root, "nested"));
		writeFileSync(join(root, "nested", "note.txt"), "hello\n");
		symlinkSync(join(root, "selector.ts"), join(root, "link.ts"));

		await expect(captureSnapshot(root, ["../outside"])).rejects.toThrow(/escape|relative/);
		await expect(captureSnapshot(root, [])).rejects.toThrow(/scope/);
		const whole = await captureSnapshot(root, ["*"]);
		expect(listSnapshot(whole)).toEqual(["nested/note.txt", "selector.ts"]);
		expect(await digestWorkspace(root)).toMatch(/^[a-f0-9]{64}$/);
		expect(digestSnapshot(whole)).toMatch(/^[a-f0-9]{64}$/);
		await expect(captureSnapshot(root, [".env"])).rejects.toThrow(/secret/);
		writeFileSync(join(root, "id_ed25519"), "secret\n");
		await expect(captureSnapshot(root, ["id_ed25519"])).rejects.toThrow(/secret/);
		await expect(captureSnapshot(root, ["link.ts"])).rejects.toThrow(/symlink/);

		const snapshot = await captureSnapshot(root, ["selector.ts", "nested"]);
		expect(listSnapshot(snapshot)).toEqual(["nested/note.txt", "selector.ts"]);
		const read = readSnapshot(snapshot, "selector.ts");
		expect(read.text).toContain("keep = true");
		const match = searchSnapshot(snapshot, "hello")[0];
		expect(match?.path).toBe("nested/note.txt");
		expect(match?.readId).toMatch(/^read_/);
		expect(snapshot.reads.get(match!.readId)?.text).toContain("hello");
		expect(() => readSnapshot(snapshot, "nested/../selector.ts")).toThrow();
	});

	it("accepts a complete report and rejects mixed batches or foreign reads", async () => {
		const root = mkdtempSync(join(tmpdir(), "knolo-report-"));
		writeFileSync(join(root, "selector.ts"), "return blocks[0]\n");
		const snapshot = await captureSnapshot(root, ["selector.ts"]);
		const read = readSnapshot(snapshot, "selector.ts");
		const assigned = assignment({ snapshotId: snapshot.id });
		const report = {
			summary: "The selector returns the first block.",
			findings: [
				{
					criterionId: "both-blocks",
					assessment: "contradicts" as const,
					observation: "Only the first block is returned.",
					readIds: [read.readId],
				},
			],
			blockers: [],
		};

		expect(acceptSubmission(assigned, snapshot, [{ name: "submit_report" }], report, false).ok).toBe(true);
		expect(
			acceptSubmission(assigned, snapshot, [{ name: "read_snapshot" }, { name: "submit_report" }], report, false).ok,
		).toBe(false);
		expect(
			acceptSubmission(
				assigned,
				snapshot,
				[{ name: "submit_report" }],
				{ ...report, findings: [{ ...report.findings[0], readIds: ["read_missing"] }] },
				false,
			).ok,
		).toBe(false);
	});

	it("sizes brief context without inherited history", () => {
		expect(historyAllowance(32000, 4000, 4000, 3000)).toBe(21000);
		const prompt = assembleChildPrompt(assignment(), { snapshotPaths: ["selector.ts"] });
		expect(prompt).toContain("Role: scout");
		expect(prompt).not.toContain("Selected history");
	});
});
