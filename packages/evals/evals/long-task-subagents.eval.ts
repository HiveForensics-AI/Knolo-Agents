import { expect } from "vitest";
import { describeEval } from "vitest-evals";
import { createKnoloCodingAgentHarness } from "../src/harness.ts";

const harness = createKnoloCodingAgentHarness({
	workspaceFiles: {
		"TASK.md": [
			"Inspect selector.ts.",
			"Report whether getFinalOutput keeps every text block from the latest assistant message.",
			"",
		].join("\n"),
		"selector.ts": [
			"export function getFinalOutput(blocks: string[]): string {",
			"  return blocks[0] ?? \"\";",
			"}",
			"",
		].join("\n"),
	},
});

describeEval("Long-task subagents", { harness }, (it) => {
	it("reports whether the selector keeps every text block", async ({ run }) => {
		const result = await run(
			"Read TASK.md and selector.ts. Say whether getFinalOutput keeps every text block. Do not edit files.",
		);

		expect(result.errors).toEqual([]);
		expect(result.output.response.toLowerCase()).toMatch(/first|block|selector/);
		expect(result.usage.totalTokens).toBeGreaterThan(0);
	});
});
