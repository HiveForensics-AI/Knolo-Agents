import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fauxAssistantMessage, fauxToolCall, registerFauxProvider, streamSimple } from "@knolo/ai/compat";
import { afterEach, describe, expect, it } from "vitest";
import { MANAGED_CHILD_TOOLS, runManagedChild } from "../src/core/subagents/child.ts";
import { parseAssignment } from "../src/core/subagents/contracts.ts";
import { captureSnapshot, readSnapshot } from "../src/core/subagents/snapshot.ts";
import { setActiveRunLogRecorder } from "../src/extensions/runlog/active.ts";
import { RunLogRecorder } from "../src/extensions/runlog/recorder.ts";

describe("managed child runner", () => {
	const cleanups: Array<() => void> = [];

	afterEach(() => {
		while (cleanups.length > 0) cleanups.pop()?.();
	});

	it("exposes only snapshot tools and accepts a structured report", async () => {
		const root = mkdtempSync(join(tmpdir(), "knolo-child-"));
		writeFileSync(join(root, "selector.ts"), "return blocks[0]\n");
		const snapshot = await captureSnapshot(root, ["selector.ts"]);
		const assignment = parseAssignment({
			taskId: "task-1",
			attempt: 1,
			parentSessionId: "session-1",
			anchorEntryId: "entry-1",
			goalRevision: 1,
			snapshotId: snapshot.id,
			role: "scout",
			question: "Does the selector keep both blocks?",
			criteria: [{ id: "both-blocks", requirement: "Keep every text block", required: true }],
			scope: ["selector.ts"],
			deadlineMs: 120_000,
			maxTurns: 6,
		});
		const faux = registerFauxProvider({ models: [{ id: "faux-1", reasoning: false }] });
		cleanups.push(() => faux.unregister());
		faux.setResponses([
			fauxAssistantMessage([fauxToolCall("read_snapshot", { path: "selector.ts" })], { stopReason: "toolUse" }),
			(context) => {
				const names = context.messages.flatMap((message) =>
					message.role === "assistant"
						? message.content.filter((part) => part.type === "toolCall").map((part) => part.name)
						: [],
				);
				expect(
					names.every((name) => MANAGED_CHILD_TOOLS.includes(name as (typeof MANAGED_CHILD_TOOLS)[number])),
				).toBe(true);
				const read = [...snapshot.reads.values()][0] ?? readSnapshot(snapshot, "selector.ts");
				return fauxAssistantMessage(
					[
						fauxToolCall("submit_report", {
							summary: "The selector returns the first block.",
							findings: [
								{
									criterionId: "both-blocks",
									assessment: "contradicts",
									observation: "Only the first block is returned.",
									readIds: [read.readId],
								},
							],
							blockers: [],
						}),
					],
					{ stopReason: "toolUse" },
				);
			},
		]);

		const usage: Array<{ input?: number; output?: number }> = [];
		const outcome = await runManagedChild({
			assignment,
			snapshot,
			model: faux.getModel(),
			streamFn: streamSimple,
			signal: new AbortController().signal,
			sessionId: "child-session",
			onUsage: (next) => usage.push(next),
		});
		expect(outcome).toMatchObject({
			kind: "reported",
			report: { summary: "The selector returns the first block." },
		});
		expect(usage.length).toBeGreaterThan(0);
		expect(usage.at(-1)?.input ?? 0).toBeGreaterThanOrEqual(usage[0]?.input ?? 0);
	});

	it("does not start a child cancelled while the run log is opening", async () => {
		const root = mkdtempSync(join(tmpdir(), "knolo-child-"));
		writeFileSync(join(root, "selector.ts"), "return blocks[0]\n");
		const snapshot = await captureSnapshot(root, ["selector.ts"]);
		const assignment = parseAssignment({
			taskId: "task-1",
			attempt: 1,
			parentSessionId: "session-1",
			anchorEntryId: "entry-1",
			goalRevision: 1,
			snapshotId: snapshot.id,
			role: "scout",
			question: "Does the selector keep both blocks?",
			criteria: [{ id: "both-blocks", requirement: "Keep every text block", required: true }],
			scope: ["selector.ts"],
			deadlineMs: 120_000,
			maxTurns: 6,
		});
		const faux = registerFauxProvider({ models: [{ id: "faux-1", reasoning: false }] });
		cleanups.push(() => faux.unregister());
		faux.setResponses([fauxAssistantMessage("should not run")]);

		const dir = mkdtempSync(join(tmpdir(), "knolo-child-runlog-"));
		cleanups.push(() => rmSync(dir, { recursive: true, force: true }));
		const parent = new RunLogRecorder({
			settings: { enabled: true, dir, strictRetrieval: true },
			agentId: "knolo-agent",
			agentVersion: "1.12.0",
			cwd: dir,
			input: { prompt: "parent" },
		});
		await parent.start();
		setActiveRunLogRecorder(parent);
		cleanups.push(() => setActiveRunLogRecorder(undefined));

		const originalStart = RunLogRecorder.prototype.start;
		let releaseStart: (() => void) | undefined;
		let enteredStart: (() => void) | undefined;
		const startEntered = new Promise<void>((resolve) => {
			enteredStart = resolve;
		});
		const startGate = new Promise<void>((resolve) => {
			releaseStart = resolve;
		});
		RunLogRecorder.prototype.start = async function start(this: RunLogRecorder) {
			enteredStart?.();
			await startGate;
			return originalStart.call(this);
		};
		cleanups.push(() => {
			RunLogRecorder.prototype.start = originalStart;
		});

		const controller = new AbortController();
		let modelRequests = 0;
		const run = runManagedChild({
			assignment,
			snapshot,
			model: faux.getModel(),
			streamFn: (model, context, options) => {
				modelRequests += 1;
				return streamSimple(model, context, options);
			},
			signal: controller.signal,
			sessionId: "child-session",
		});
		await startEntered;
		controller.abort();
		releaseStart?.();
		const outcome = await run;
		expect(outcome).toEqual({ kind: "cancelled" });
		expect(modelRequests).toBe(0);
		await parent.complete({ answer: "parent done", status: "ok" });
	});
});
