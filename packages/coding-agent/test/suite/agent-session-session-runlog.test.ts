import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { fauxAssistantMessage } from "@knolo/ai";
import { afterEach, describe, expect, it } from "vitest";
import type { ExtensionAPI } from "../../src/core/extensions/index.ts";
import { SessionManager } from "../../src/core/session-manager.ts";
import { isSessionRunLogLink, verifySessionRunLog } from "../../src/core/session-runlog.ts";
import { builtInExtensions } from "../../src/extensions/index.ts";
import { createHarness, type Harness } from "./harness.ts";

const cliPath = resolve(__dirname, "../../src/cli.ts");
const sourceResolverUrl = pathToFileURL(resolve(__dirname, "../../src/experimental/source-resolver.ts")).href;

describe("session run-log links", () => {
	const harnesses: Harness[] = [];
	const tempDirs: string[] = [];

	afterEach(() => {
		while (harnesses.length > 0) harnesses.pop()?.cleanup();
		while (tempDirs.length > 0) {
			const dir = tempDirs.pop();
			if (dir) rmSync(dir, { recursive: true, force: true });
		}
	});

	function tempDir(prefix: string): string {
		const dir = join(tmpdir(), `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`);
		mkdirSync(dir, { recursive: true });
		tempDirs.push(dir);
		return dir;
	}

	async function recordedSession(options: { compact?: boolean } = {}) {
		const cwd = tempDir("knolo-session-runlog");
		const runLogs = join(cwd, "runlogs");
		const sessionDir = join(cwd, "sessions");
		mkdirSync(runLogs, { recursive: true });
		mkdirSync(sessionDir, { recursive: true });
		const sessionManager = SessionManager.create(cwd, sessionDir);
		const harness = await createHarness({
			cwd,
			sessionManager,
			settings: {
				runLog: { enabled: true, dir: runLogs },
				...(options.compact ? { compaction: { keepRecentTokens: 1 } } : {}),
			},
			extensionFactories: [
				...builtInExtensions.filter((item) => typeof item !== "function" && item.name === "runlog"),
				...(options.compact
					? [
							(knolo: ExtensionAPI) => {
								knolo.on("session_before_compact", async (event) => ({
									compaction: {
										summary: "compacted",
										firstKeptEntryId: event.preparation.firstKeptEntryId,
										tokensBefore: event.preparation.tokensBefore,
									},
								}));
							},
						]
					: []),
			],
		});
		harnesses.push(harness);
		await harness.session.bindExtensions({});
		return { harness, cwd, runLogs, sessionManager };
	}

	async function recordTurn(harness: Harness, prompt: string, answer: string): Promise<void> {
		harness.setResponses([fauxAssistantMessage(answer)]);
		await harness.session.prompt(prompt);
	}

	function sessionFileOf(sessionManager: SessionManager): string {
		const file = sessionManager.getSessionFile();
		if (!file) throw new Error("session file missing");
		return file;
	}

	it("verifies an unchanged recorded session offline", async () => {
		const { harness, runLogs, sessionManager } = await recordedSession();
		await recordTurn(harness, "hello", "world");
		const result = await verifySessionRunLog({
			sessionFile: sessionFileOf(sessionManager),
			runLogs: [runLogs],
		});
		expect(result).toMatchObject({ ok: true, status: "verified", errors: [] });
		expect(sessionManager.getEntries().some((entry) => isSessionRunLogLink(entry))).toBe(true);
	});

	it("fails verification when a recorded session entry is edited, deleted, or reordered", async () => {
		const { harness, runLogs, sessionManager } = await recordedSession();
		await recordTurn(harness, "hello", "world");
		const sessionFile = sessionFileOf(sessionManager);
		const original = readFileSync(sessionFile, "utf8");
		const lines = original.split("\n").filter((line) => line.trim().length > 0);

		const edited = lines.map((line) => line.replace("world", "changed"));
		writeFileSync(sessionFile, `${edited.join("\n")}\n`);
		expect((await verifySessionRunLog({ sessionFile, runLogs: [runLogs] })).status).toBe("failed");

		writeFileSync(sessionFile, original);
		const contentIndexes = lines
			.map((line, index) => ({ line, index }))
			.filter(({ line }) => {
				const entry = JSON.parse(line) as { type?: string; customType?: string };
				return entry.type !== "session" && entry.customType !== "knolo.runlog.v1";
			});
		const deleted = lines.filter((_, index) => index !== contentIndexes[0]?.index);
		writeFileSync(sessionFile, `${deleted.join("\n")}\n`);
		expect((await verifySessionRunLog({ sessionFile, runLogs: [runLogs] })).status).toBe("failed");

		writeFileSync(sessionFile, original);
		const first = contentIndexes[0]!.index;
		const second = contentIndexes[1]!.index;
		const reordered = [...lines];
		[reordered[first], reordered[second]] = [reordered[second]!, reordered[first]!];
		writeFileSync(sessionFile, `${reordered.join("\n")}\n`);
		expect((await verifySessionRunLog({ sessionFile, runLogs: [runLogs] })).status).toBe("failed");
	});

	it("verifies branched, compacted, and forked sessions when unchanged", async () => {
		const { harness, cwd, runLogs, sessionManager } = await recordedSession();
		await recordTurn(harness, "first", "one");
		const userEntry = sessionManager
			.getEntries()
			.find((entry) => entry.type === "message" && entry.message.role === "user");
		if (!userEntry) throw new Error("missing user entry");
		sessionManager.branch(userEntry.id);
		await recordTurn(harness, "branch", "two");
		expect(
			(
				await verifySessionRunLog({
					sessionFile: sessionFileOf(sessionManager),
					runLogs: [runLogs],
				})
			).status,
		).toBe("verified");

		const forked = SessionManager.forkFrom(sessionFileOf(sessionManager), cwd, join(cwd, "forks"));
		expect(
			(
				await verifySessionRunLog({
					sessionFile: forked.getSessionFile()!,
					runLogs: [runLogs],
				})
			).status,
		).toBe("verified");
		expect(
			forked.getEntries().some((entry) => {
				if (!isSessionRunLogLink(entry) || entry.type !== "custom") return false;
				const data = entry.data as { parentSession?: string };
				return typeof data.parentSession === "string";
			}),
		).toBe(true);

		const branchedPath = sessionManager.createBranchedSession(sessionManager.getLeafId()!);
		if (!branchedPath) throw new Error("branched session missing");
		expect((await verifySessionRunLog({ sessionFile: branchedPath, runLogs: [runLogs] })).status).toBe("verified");

		const compacted = await recordedSession({ compact: true });
		await recordTurn(compacted.harness, "one", "first");
		await recordTurn(compacted.harness, "two", "second");
		await compacted.harness.session.compact();
		expect(compacted.sessionManager.getEntries().some((entry) => entry.type === "compaction")).toBe(true);
		expect(
			(
				await verifySessionRunLog({
					sessionFile: sessionFileOf(compacted.sessionManager),
					runLogs: [compacted.runLogs],
				})
			).status,
		).toBe("verified");
	});

	it("loads legacy sessions as unverified", async () => {
		const cwd = tempDir("knolo-session-legacy");
		const sessionFile = join(cwd, "legacy.jsonl");
		writeFileSync(
			sessionFile,
			`${JSON.stringify({
				type: "session",
				version: 3,
				id: "legacy1",
				timestamp: "2026-01-01T00:00:00.000Z",
				cwd,
			})}\n${JSON.stringify({
				type: "message",
				id: "abcd1234",
				parentId: null,
				timestamp: "2026-01-01T00:00:01.000Z",
				message: { role: "user", content: "hello", timestamp: 1 },
			})}\n`,
		);
		const opened = SessionManager.open(sessionFile, cwd);
		expect(opened.getEntries()).toHaveLength(1);
		expect(await verifySessionRunLog({ sessionFile })).toMatchObject({
			ok: true,
			status: "unverified",
			errors: [],
		});
	});

	it("keeps run-log link entries out of model context", async () => {
		const { harness, sessionManager } = await recordedSession();
		await recordTurn(harness, "hello", "world");
		const context = JSON.stringify(sessionManager.buildSessionContext());
		expect(context).not.toContain("knolo.runlog.v1");
		expect(sessionManager.buildSessionContext().messages.some((message) => message.role === "user")).toBe(true);
	});

	it("verifies a recorded session through the CLI", async () => {
		const { harness, cwd, runLogs, sessionManager } = await recordedSession();
		await recordTurn(harness, "hello", "world");
		const sessionFile = sessionFileOf(sessionManager);
		const verified = await runCli(["session", "verify", sessionFile, "--run-log", runLogs], cwd);
		expect(verified.code).toBe(0);
		expect(JSON.parse(verified.stdout).status).toBe("verified");

		const lines = readFileSync(sessionFile, "utf8")
			.split("\n")
			.filter((line) => line.trim().length > 0)
			.map((line) => line.replace("world", "changed"));
		writeFileSync(sessionFile, `${lines.join("\n")}\n`);
		const failed = await runCli(["session", "verify", sessionFile, "--run-log", runLogs], cwd);
		expect(failed.code).toBe(1);
		expect(JSON.parse(failed.stdout).status).toBe("failed");
	});
});

async function runCli(args: string[], cwd: string): Promise<{ code: number | null; stdout: string; stderr: string }> {
	let stdout = "";
	let stderr = "";
	const code = await new Promise<number | null>((resolvePromise, reject) => {
		const child = spawn(process.execPath, ["--import", sourceResolverUrl, cliPath, ...args], {
			cwd,
			env: { ...process.env, KNOLO_OFFLINE: "1" },
			stdio: ["ignore", "pipe", "pipe"],
		});
		child.stdout.on("data", (chunk) => {
			stdout += chunk.toString();
		});
		child.stderr.on("data", (chunk) => {
			stderr += chunk.toString();
		});
		child.on("error", reject);
		child.on("close", resolvePromise);
	});
	return { code, stdout, stderr };
}
