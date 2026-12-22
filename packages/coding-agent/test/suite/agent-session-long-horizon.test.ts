import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fauxAssistantMessage, fauxToolCall } from "@knolo/ai";
import { afterEach, describe, expect, it } from "vitest";
import { SessionManager } from "../../src/core/session-manager.ts";
import { createHarness, getUserTexts, type Harness } from "./harness.ts";

const ORIGINAL_GOAL =
	"GOAL-HORIZON-7f3a: inspect notes.txt, change the greeting from hello to ready, then confirm the file with a command.";

function restoreSessionMessages(harness: Harness): void {
	harness.session.agent.state.messages = harness.sessionManager.buildSessionContext().messages;
}

describe("AgentSession long-horizon coding task", () => {
	const harnesses: Harness[] = [];
	const roots: string[] = [];

	afterEach(() => {
		while (harnesses.length > 0) {
			harnesses.pop()?.cleanup();
		}
		while (roots.length > 0) {
			const root = roots.pop();
			if (root) rmSync(root, { recursive: true, force: true });
		}
	});

	it("inspects, edits, runs a command, compacts, persists, and resumes the original goal", async () => {
		const root = mkdtempSync(join(tmpdir(), "knolo-horizon-"));
		roots.push(root);
		const workspace = join(root, "workspace");
		const sessionDir = join(root, "sessions");
		mkdirSync(workspace, { recursive: true });
		writeFileSync(join(workspace, "notes.txt"), "hello\n");

		const sessionManager = SessionManager.create(workspace, sessionDir);
		const first = await createHarness({
			cwd: workspace,
			sessionManager,
			settings: { compaction: { keepRecentTokens: 1 } },
			extensionFactories: [
				(knolo) => {
					knolo.on("session_before_compact", async (event) => ({
						compaction: {
							summary: `${ORIGINAL_GOAL} notes.txt now contains ready.`,
							firstKeptEntryId: event.preparation.firstKeptEntryId,
							tokensBefore: event.preparation.tokensBefore,
							details: { source: "long-horizon" },
						},
					}));
				},
			],
		});
		harnesses.push(first);

		first.setResponses([
			fauxAssistantMessage(fauxToolCall("read", { path: "notes.txt" }), { stopReason: "toolUse" }),
			fauxAssistantMessage(
				fauxToolCall("edit", {
					path: "notes.txt",
					edits: [{ oldText: "hello", newText: "ready" }],
				}),
				{ stopReason: "toolUse" },
			),
			fauxAssistantMessage(fauxToolCall("bash", { command: "cat notes.txt" }), { stopReason: "toolUse" }),
			fauxAssistantMessage("notes.txt now contains ready."),
		]);

		await first.session.prompt(ORIGINAL_GOAL);

		expect(readFileSync(join(workspace, "notes.txt"), "utf8")).toBe("ready\n");
		expect(first.session.getLastAssistantText()).toBe("notes.txt now contains ready.");
		expect(getUserTexts(first)).toContain(ORIGINAL_GOAL);
		expect(
			first.session.messages.some((message) => message.role === "toolResult" && message.toolName === "read"),
		).toBe(true);
		expect(
			first.session.messages.some((message) => message.role === "toolResult" && message.toolName === "edit"),
		).toBe(true);
		expect(
			first.session.messages.some((message) => message.role === "toolResult" && message.toolName === "bash"),
		).toBe(true);

		const compactResult = await first.session.compact();
		expect(compactResult.summary).toContain(ORIGINAL_GOAL);
		expect(first.sessionManager.getEntries().some((entry) => entry.type === "compaction")).toBe(true);
		expect(first.session.messages.some((message) => message.role === "compactionSummary")).toBe(true);

		const sessionFile = first.sessionManager.getSessionFile();
		expect(sessionFile).toBeDefined();
		expect(existsSync(sessionFile!)).toBe(true);
		expect(readFileSync(sessionFile!, "utf8")).toContain("GOAL-HORIZON-7f3a");

		first.cleanup();
		harnesses.pop();

		const resumedManager = SessionManager.open(sessionFile!, sessionDir);
		const resumed = await createHarness({
			cwd: workspace,
			sessionManager: resumedManager,
			settings: { compaction: { keepRecentTokens: 1 } },
		});
		harnesses.push(resumed);
		restoreSessionMessages(resumed);

		expect(resumed.sessionManager.getCwd()).toBe(workspace);
		expect(resumed.session.messages.some((message) => message.role === "compactionSummary")).toBe(true);
		expect(JSON.stringify(resumed.session.messages)).toContain(ORIGINAL_GOAL);

		let resumedContext = "";
		resumed.setResponses([
			fauxAssistantMessage(fauxToolCall("read", { path: "notes.txt" }), { stopReason: "toolUse" }),
			(context) => {
				resumedContext = JSON.stringify(context.messages);
				return fauxAssistantMessage("The original goal is complete: notes.txt contains ready.");
			},
		]);

		await resumed.session.prompt("Continue the original goal and report whether notes.txt is ready.");

		expect(resumedContext).toContain(ORIGINAL_GOAL);
		expect(readFileSync(join(workspace, "notes.txt"), "utf8")).toBe("ready\n");
		expect(resumed.session.getLastAssistantText()).toBe("The original goal is complete: notes.txt contains ready.");
		expect(getUserTexts(resumed).some((text) => text.includes("Continue the original goal"))).toBe(true);
		const compactionSummary = resumed.session.messages.find((message) => message.role === "compactionSummary");
		expect(compactionSummary?.role === "compactionSummary" ? compactionSummary.summary : "").toContain(ORIGINAL_GOAL);
	});
});
