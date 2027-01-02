import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type AssistantMessage, fauxAssistantMessage } from "@knolo/ai";
import lockfile from "proper-lockfile";
import { afterEach, describe, expect, it } from "vitest";
import {
	INTERRUPTED_TOOL_RESULT_TEXT,
	InterruptedTurnError,
	inspectInterruptedTurn,
} from "../src/core/interrupted-turn.ts";
import type { SessionEntry, SessionMessageEntry } from "../src/core/session-manager.ts";
import { SessionManager } from "../src/core/session-manager.ts";
import { isSessionRunLogLink } from "../src/core/session-runlog.ts";
import { builtInExtensions } from "../src/extensions/index.ts";
import { createHarness, type Harness } from "./suite/harness.ts";

function messageEntry(
	id: string,
	parentId: string | null,
	message: SessionMessageEntry["message"],
): SessionMessageEntry {
	return { type: "message", id, parentId, timestamp: "2026-01-01T00:00:00.000Z", message };
}

function assistantToolCall(toolCallId: string, name = "write"): AssistantMessage {
	return {
		role: "assistant",
		content: [{ type: "toolCall", id: toolCallId, name, arguments: {} }],
		api: "openai-responses",
		provider: "openai",
		model: "mock",
		usage: {
			input: 0,
			output: 0,
			cacheRead: 0,
			cacheWrite: 0,
			totalTokens: 0,
			cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
		},
		stopReason: "toolUse",
		timestamp: 1,
	};
}

function toolResult(toolCallId: string, name = "write"): SessionMessageEntry["message"] {
	return {
		role: "toolResult",
		toolCallId,
		toolName: name,
		content: [{ type: "text", text: "ok" }],
		isError: false,
		timestamp: 2,
	};
}

describe("inspectInterruptedTurn", () => {
	it("classifies a missing suffix as incomplete_tail", () => {
		const branch: SessionEntry[] = [
			messageEntry("u1", null, { role: "user", content: "go", timestamp: 1 }),
			messageEntry("a1", "u1", assistantToolCall("c1")),
		];
		expect(inspectInterruptedTurn(branch, "a1")).toMatchObject({
			status: "incomplete_tail",
			assistantEntryId: "a1",
			calls: [{ toolCallId: "c1", toolName: "write", status: "missing" }],
		});
	});

	it("classifies a complete tool group as clean", () => {
		const branch: SessionEntry[] = [
			messageEntry("a1", null, assistantToolCall("c1")),
			messageEntry("r1", "a1", toolResult("c1")),
		];
		expect(inspectInterruptedTurn(branch, "r1").status).toBe("clean");
	});

	it("repairs only the missing suffix of a partial three-result batch", () => {
		const branch: SessionEntry[] = [
			messageEntry("a1", null, {
				...assistantToolCall("c1"),
				content: [
					{ type: "toolCall", id: "c1", name: "write", arguments: {} },
					{ type: "toolCall", id: "c2", name: "write", arguments: {} },
					{ type: "toolCall", id: "c3", name: "write", arguments: {} },
				],
			} as SessionMessageEntry["message"]),
			messageEntry("r1", "a1", toolResult("c1")),
		];
		expect(inspectInterruptedTurn(branch, "r1")).toMatchObject({
			status: "incomplete_tail",
			calls: [
				{ toolCallId: "c1", status: "result_present" },
				{ toolCallId: "c2", status: "missing" },
				{ toolCallId: "c3", status: "missing" },
			],
		});
	});

	it("classifies a gap or late user message as ambiguous", () => {
		const gap: SessionEntry[] = [
			messageEntry("a1", null, {
				...assistantToolCall("c1"),
				content: [
					{ type: "toolCall", id: "c1", name: "write", arguments: {} },
					{ type: "toolCall", id: "c2", name: "write", arguments: {} },
				],
			} as SessionMessageEntry["message"]),
			messageEntry("r2", "a1", toolResult("c2")),
		];
		expect(inspectInterruptedTurn(gap, "r2").status).toBe("ambiguous");

		const lateUser: SessionEntry[] = [
			messageEntry("a1", null, assistantToolCall("c1")),
			messageEntry("u2", "a1", { role: "user", content: "later", timestamp: 3 }),
		];
		expect(inspectInterruptedTurn(lateUser, "u2").status).toBe("ambiguous");
	});
});

describe("AgentSession interrupted-turn recovery", () => {
	const harnesses: Harness[] = [];
	const tempDirs: string[] = [];

	afterEach(() => {
		while (harnesses.length > 0) harnesses.pop()?.cleanup();
		while (tempDirs.length > 0) rmSync(tempDirs.pop()!, { recursive: true, force: true });
	});

	it("marks an in-memory incomplete tail without dispatching or duplicating results", async () => {
		const sessionManager = SessionManager.inMemory();
		sessionManager.appendMessage({ role: "user", content: "go", timestamp: 1 });
		sessionManager.appendMessage(assistantToolCall("c1"));
		const harness = await createHarness({
			sessionManager,
			interruptedTurnRecovery: true,
		});
		harnesses.push(harness);

		const first = harness.session.inspectInterruptedTurn();
		const second = harness.session.inspectInterruptedTurn();
		expect(first).toEqual(second);
		expect(first.status).toBe("incomplete_tail");

		let dispatches = 0;
		harness.setResponses([
			() => {
				dispatches++;
				return { role: "assistant", content: [{ type: "text", text: "nope" }] } as never;
			},
		]);
		await expect(harness.session.prompt("again")).rejects.toBeInstanceOf(InterruptedTurnError);
		await expect(
			harness.session.sendCustomMessage(
				{ customType: "note", content: "again", display: false },
				{ triggerTurn: true },
			),
		).rejects.toBeInstanceOf(InterruptedTurnError);
		expect(dispatches).toBe(0);

		const resolved = await harness.session.resolveInterruptedTurn({
			expectedLeafId: first.leafId,
			assistantEntryId: first.assistantEntryId!,
			action: "mark_interrupted",
		});
		expect(resolved.status).toBe("clean");
		const results = harness.session.messages.filter((message) => message.role === "toolResult");
		expect(results).toHaveLength(1);
		expect(results[0]).toMatchObject({
			toolCallId: "c1",
			isError: true,
			content: [{ type: "text", text: INTERRUPTED_TOOL_RESULT_TEXT }],
		});

		await expect(
			harness.session.resolveInterruptedTurn({
				expectedLeafId: first.leafId,
				assistantEntryId: first.assistantEntryId!,
				action: "mark_interrupted",
			}),
		).rejects.toMatchObject({ code: "stale" });
		expect(harness.session.messages.filter((message) => message.role === "toolResult")).toHaveLength(1);
	});

	it("recovers a file-backed incomplete tail and refuses a second writer", async () => {
		const dir = mkdtempSync(join(tmpdir(), "knolo-interrupted-"));
		tempDirs.push(dir);
		mkdirSync(dir, { recursive: true });
		const sessionFile = join(dir, "session.jsonl");
		const header = {
			type: "session",
			version: 3,
			id: "sess-1",
			timestamp: "2026-01-01T00:00:00.000Z",
			cwd: dir,
		};
		const user = messageEntry("u1", null, { role: "user", content: "go", timestamp: 1 });
		const assistant = messageEntry("a1", "u1", assistantToolCall("c1"));
		writeFileSync(sessionFile, `${JSON.stringify(header)}\n${JSON.stringify(user)}\n${JSON.stringify(assistant)}\n`);

		const sessionManager = SessionManager.open(sessionFile, dir, dir);
		const harness = await createHarness({
			cwd: dir,
			sessionManager,
			interruptedTurnRecovery: true,
		});
		harnesses.push(harness);

		expect(harness.session.inspectInterruptedTurn().status).toBe("incomplete_tail");
		const release = await lockfile.lock(sessionFile, { realpath: false });
		await expect(
			harness.session.resolveInterruptedTurn({
				expectedLeafId: "a1",
				assistantEntryId: "a1",
				action: "mark_interrupted",
			}),
		).rejects.toMatchObject({ code: "busy" });
		await release();

		const resolved = await harness.session.resolveInterruptedTurn({
			expectedLeafId: harness.session.inspectInterruptedTurn().leafId,
			assistantEntryId: "a1",
			action: "mark_interrupted",
		});
		expect(resolved.status).toBe("clean");

		const reopened = SessionManager.open(sessionFile, dir, dir);
		expect(inspectInterruptedTurn(reopened.getBranch(), reopened.getLeafId()).status).toBe("clean");
	});

	it("recovers a recorded file-backed session whose disk tail is a run-log link", async () => {
		const dir = mkdtempSync(join(tmpdir(), "knolo-interrupted-runlog-"));
		tempDirs.push(dir);
		mkdirSync(dir, { recursive: true });
		const runLogs = join(dir, "runlogs");
		const sessionDir = join(dir, "sessions");
		mkdirSync(runLogs, { recursive: true });
		mkdirSync(sessionDir, { recursive: true });
		const sessionManager = SessionManager.create(dir, sessionDir);
		const harness = await createHarness({
			cwd: dir,
			sessionManager,
			interruptedTurnRecovery: true,
			settings: { runLog: { enabled: true, dir: runLogs } },
			extensionFactories: builtInExtensions.filter((item) => typeof item !== "function" && item.name === "runlog"),
		});
		harnesses.push(harness);
		await harness.session.bindExtensions({});
		harness.setResponses([fauxAssistantMessage("ready")]);
		await harness.session.prompt("hello");

		sessionManager.appendMessage({ role: "user", content: "go", timestamp: 1 });
		const assistantId = sessionManager.appendMessage(assistantToolCall("c1"));
		const sessionFile = sessionManager.getSessionFile();
		if (!sessionFile) throw new Error("session file missing");
		expect(sessionManager.getEntries().some((entry) => isSessionRunLogLink(entry))).toBe(true);
		expect(sessionManager.getLeafId()).toBe(assistantId);

		const reopened = SessionManager.open(sessionFile, dir, sessionDir);
		expect(reopened.getLeafId()).toBe(assistantId);
		const recovered = await createHarness({
			cwd: dir,
			sessionManager: reopened,
			interruptedTurnRecovery: true,
			settings: { runLog: { enabled: true, dir: runLogs } },
			extensionFactories: builtInExtensions.filter((item) => typeof item !== "function" && item.name === "runlog"),
		});
		harnesses.push(recovered);
		await recovered.session.bindExtensions({});

		const inspection = recovered.session.inspectInterruptedTurn();
		expect(inspection).toMatchObject({
			status: "incomplete_tail",
			leafId: assistantId,
			assistantEntryId: assistantId,
		});
		const resolved = await recovered.session.resolveInterruptedTurn({
			expectedLeafId: inspection.leafId,
			assistantEntryId: inspection.assistantEntryId!,
			action: "mark_interrupted",
		});
		expect(resolved.status).toBe("clean");
		expect(reopened.getEntries().some((entry) => isSessionRunLogLink(entry))).toBe(true);
	});
});
