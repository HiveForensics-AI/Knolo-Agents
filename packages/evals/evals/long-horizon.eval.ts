import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect } from "vitest";
import { describeEval } from "vitest-evals";
import { createKnoloCodingAgentHarness } from "../src/harness.ts";

const harness = createKnoloCodingAgentHarness({
	workspaceFiles: {
		"TASK.md": [
			"Change the greeting in notes.txt from hello to ready.",
			"Then run a command that prints notes.txt.",
			"Keep the original goal if the session is compacted or resumed.",
			"",
		].join("\n"),
		"notes.txt": "The project greeting is hello.\n",
	},
	output: async ({ response, session }) => ({
		response,
		notes: await readFile(join(session.sessionManager.getCwd(), "notes.txt"), "utf8"),
	}),
});

describeEval("Complete a multi-step coding task", { harness }, (it) => {
	it("updates the workspace across later turns", async ({ run }) => {
		const result = await run([
			{
				type: "prompt",
				content:
					"Read TASK.md and notes.txt. Change the greeting in notes.txt from hello to ready. Do not change any other file.",
			},
			{
				type: "prompt",
				content:
					"Run a command that prints notes.txt. Then reply with only the final greeting word from that file.",
			},
		]);

		expect(result.errors).toEqual([]);
		expect(result.output.notes).toContain("ready");
		expect(result.output.notes).not.toContain("hello");
		expect(result.output.response.trim().toLowerCase()).toContain("ready");
		expect(result.usage).toMatchObject({
			provider: process.env.KNOLO_PROVIDER,
			model: process.env.KNOLO_MODEL,
		});
		expect(result.usage.totalTokens).toBeGreaterThan(0);
		expect(result.usage.toolCalls).toBeGreaterThan(0);
	});
});
