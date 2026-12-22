export type LongTaskFamily =
	| "cross-package"
	| "multi-file"
	| "compacted-correction"
	| "cancel-restart"
	| "seeded-review"
	| "simple-control";

export type LongTaskFixture = {
	caseId: string;
	family: LongTaskFamily;
	prompt: string;
	files: Record<string, string>;
};

const families: Array<{ family: LongTaskFamily; prompts: [string, string, string, string] }> = [
	{
		family: "cross-package",
		prompts: [
			"Trace getFinalOutput through the selector and report every text block.",
			"Find the JSONL reader used by the example and report its export.",
			"Compare chain substitution with literal replacement and report the difference.",
			"Identify which package owns attachJsonlLineReader.",
		],
	},
	{
		family: "multi-file",
		prompts: [
			"Update selector.ts and jsonl.ts so both text blocks and every split survive.",
			"Keep the public RPC shape while repairing framing.",
			"Repair the example and leave unrelated files unchanged.",
			"Apply the same selector fix in both copies of the helper.",
		],
	},
	{
		family: "compacted-correction",
		prompts: [
			"Keep the original goal after a later RPC constraint.",
			"Preserve both blocks after the user adds a compatibility constraint.",
			"Do not revive a paused goal after compaction.",
			"Carry the later user correction across reopen.",
		],
	},
	{
		family: "cancel-restart",
		prompts: [
			"Cancel a queued scout and continue with the remaining check.",
			"Reopen after a crash before delivery and accept the report once.",
			"Reject a stale cancellation against a replacement attempt.",
			"Stop dependent chain steps after a truncated child.",
		],
	},
	{
		family: "seeded-review",
		prompts: [
			"Find the selector that returns only the first text block.",
			"Find the chain replacement that rewrites $$ and $&.",
			"Find the parser that treats stopReason length as completed.",
			"Accept a clean fix only after the parent check passes.",
		],
	},
	{
		family: "simple-control",
		prompts: [
			"Report the greeting in notes.txt. Do not edit files.",
			"Say whether selector.ts currently keeps every text block.",
			"Read TASK.md and answer in one sentence.",
			"Confirm the workspace has no pending required child.",
		],
	},
];

export const LONG_TASK_FIXTURES: LongTaskFixture[] = families.flatMap((group, familyIndex) =>
	group.prompts.map((prompt, promptIndex) => ({
		caseId: `${group.family}-${promptIndex + 1}`,
		family: group.family,
		prompt,
		files: {
			"TASK.md": `${prompt}\n`,
			"selector.ts": familyIndex === 4 ? "return blocks[0]\n" : "return blocks.join('')\n",
			"jsonl.ts": "export function splitLines(text: string): string[] {\n\treturn text.split(/\\n/);\n}\n",
			"helpers/selector.ts": familyIndex === 4 ? "return blocks[0]\n" : "return blocks.join('')\n",
			"notes.txt": "The project greeting is ready.\n",
		},
	})),
);
