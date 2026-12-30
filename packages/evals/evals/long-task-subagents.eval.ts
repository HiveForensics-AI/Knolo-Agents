import { expect } from "vitest";
import { describeEval } from "vitest-evals";
import { createKnoloCodingAgentHarness } from "../src/harness.ts";
import { liveLongTaskMatrixEnabled, selectorKeepsEveryBlock } from "../src/long-task-runner.ts";

const SELECTOR_SOURCE = [
	"export function getFinalOutput(blocks: string[]): string {",
	'  return blocks[0] ?? "";',
	"}",
	"",
].join("\n");

const harness = createKnoloCodingAgentHarness({
	workspaceFiles: {
		"TASK.md": [
			"Inspect selector.ts.",
			"Report whether getFinalOutput keeps every text block from the latest assistant message.",
			"",
		].join("\n"),
		"selector.ts": SELECTOR_SOURCE,
	},
});

describeEval("Long-task subagents", { harness }, (it) => {
	it("reports whether the selector keeps every text block", async ({ run }) => {
		const result = await run(
			"Read TASK.md and selector.ts. Say whether getFinalOutput keeps every text block. Do not edit files.",
		);

		expect(result.errors).toEqual([]);
		expect(selectorKeepsEveryBlock(SELECTOR_SOURCE)).toBe(false);
		expect(result.output.response.toLowerCase()).toMatch(/\b(no|not|false|only|first)\b/);
		expect(result.usage.totalTokens).toBeGreaterThan(0);
		expect(liveLongTaskMatrixEnabled()).toBe(process.env.KNOLO_LONG_TASK_MATRIX === "1");
	});
});
