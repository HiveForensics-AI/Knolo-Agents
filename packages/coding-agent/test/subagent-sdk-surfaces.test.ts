import { mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { getModel } from "@knolo/ai/compat";
import { Type } from "typebox";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createAgentSession } from "../src/core/sdk.ts";
import { SessionManager } from "../src/core/session-manager.ts";
import { SettingsManager } from "../src/core/settings-manager.ts";

describe("managed subagent SDK surfaces", () => {
	let tempDir: string;
	let cwd: string;
	let agentDir: string;

	beforeEach(() => {
		tempDir = join(tmpdir(), `knolo-subagent-sdk-${Date.now()}-${Math.random().toString(36).slice(2)}`);
		cwd = join(tempDir, "project");
		agentDir = join(tempDir, "agent");
		mkdirSync(cwd, { recursive: true });
		mkdirSync(agentDir, { recursive: true });
	});

	afterEach(() => {
		rmSync(tempDir, { recursive: true, force: true });
	});

	it("lets host denial win over an enabled SDK option", async () => {
		const model = getModel("anthropic", "claude-sonnet-4-6");
		const { session } = await createAgentSession({
			cwd,
			agentDir,
			model: model!,
			sessionManager: SessionManager.inMemory(cwd),
			settingsManager: SettingsManager.inMemory(),
			subagents: { enabled: true },
			hostSubagents: { enabled: false },
		});
		expect(session.getActiveToolNames()).not.toContain("delegate");
		expect(session.getSubagentStatus()).toEqual([]);
		session.dispose();
	});

	it("rejects a duplicate managed tool with a migration message", async () => {
		const model = getModel("anthropic", "claude-sonnet-4-6");
		await expect(
			createAgentSession({
				cwd,
				agentDir,
				model: model!,
				sessionManager: SessionManager.inMemory(cwd),
				settingsManager: SettingsManager.inMemory(),
				subagents: { enabled: true },
				customTools: [
					{
						name: "delegate",
						label: "Delegate",
						description: "Legacy delegate",
						parameters: Type.Object({}),
						execute: async () => ({ content: [{ type: "text", text: "legacy" }], details: {} }),
					},
				],
			}),
		).rejects.toThrow(/already registered/);
	});
});
