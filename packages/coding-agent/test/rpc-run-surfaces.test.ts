import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, test, vi } from "vitest";
import type { AgentSessionRuntime } from "../src/core/agent-session-runtime.ts";
import type { ChildRunner } from "../src/core/subagents/child.ts";
import { runRpcMode } from "../src/modes/rpc/rpc-mode.ts";
import { createHarness, type Harness } from "./suite/harness.ts";

const rpcIo = vi.hoisted(() => ({
	outputLines: [] as string[],
	lineHandler: undefined as ((line: string) => void) | undefined,
}));

vi.mock("../src/core/output-guard.js", () => ({
	flushRawStdout: vi.fn(async () => {}),
	takeOverStdout: vi.fn(),
	waitForRawStdoutBackpressure: vi.fn(async () => {}),
	writeRawStdout: (line: string) => {
		rpcIo.outputLines.push(line);
	},
}));

vi.mock("../src/modes/interactive/theme/theme.js", () => ({ theme: {} }));

vi.mock("../src/modes/rpc/jsonl.js", () => ({
	attachJsonlLineReader: vi.fn((_stream: NodeJS.ReadableStream, onLine: (line: string) => void) => {
		rpcIo.lineHandler = onLine;
		return () => {
			rpcIo.lineHandler = undefined;
		};
	}),
	serializeJsonLine: (value: unknown) => `${JSON.stringify(value)}\n`,
}));

function parseOutputLines(): Array<Record<string, unknown>> {
	return rpcIo.outputLines
		.flatMap((line) => line.split("\n"))
		.filter((line) => line.trim().length > 0)
		.map((line) => JSON.parse(line) as Record<string, unknown>);
}

function createRuntimeHost(harness: Harness): AgentSessionRuntime {
	return {
		session: harness.session,
		newSession: vi.fn(async () => ({ cancelled: true })),
		switchSession: vi.fn(async () => ({ cancelled: true })),
		fork: vi.fn(async () => ({ cancelled: true, selectedText: "" })),
		dispose: vi.fn(async () => {}),
		setRebindSession: vi.fn(),
		takeUnreportedDiagnostics: vi.fn(() => []),
	} as unknown as AgentSessionRuntime;
}

describe("RPC run and interrupted-turn commands", () => {
	afterEach(() => {
		rpcIo.outputLines = [];
		rpcIo.lineHandler = undefined;
	});

	test("returns run status, inspection, and typed recovery errors", async () => {
		const harness = await createHarness();
		try {
			void runRpcMode(createRuntimeHost(harness));
			await vi.waitFor(() => expect(rpcIo.lineHandler).toBeDefined());

			rpcIo.lineHandler?.(JSON.stringify({ id: "state", type: "get_state" }));
			rpcIo.lineHandler?.(JSON.stringify({ id: "run", type: "get_run_status" }));
			rpcIo.lineHandler?.(JSON.stringify({ id: "inspect", type: "inspect_interrupted_turn" }));
			rpcIo.lineHandler?.(
				JSON.stringify({
					id: "resolve",
					type: "resolve_interrupted_turn",
					expectedLeafId: null,
					assistantEntryId: "missing",
					action: "mark_interrupted",
				}),
			);

			await vi.waitFor(() => {
				const lines = parseOutputLines();
				expect(lines).toContainEqual(expect.objectContaining({ id: "state", command: "get_state", success: true }));
				expect(lines).toContainEqual({
					id: "run",
					type: "response",
					command: "get_run_status",
					success: true,
					data: { run: null },
				});
				expect(lines).toContainEqual(
					expect.objectContaining({
						id: "inspect",
						command: "inspect_interrupted_turn",
						success: true,
					}),
				);
				expect(lines).toContainEqual({
					id: "resolve",
					type: "response",
					command: "resolve_interrupted_turn",
					success: false,
					error: "Interrupted-turn recovery is disabled",
					code: "disabled",
				});
			});
		} finally {
			harness.cleanup();
		}
	});

	test("returns empty subagent status and a disabled cancel error by default", async () => {
		const harness = await createHarness();
		try {
			void runRpcMode(createRuntimeHost(harness));
			await vi.waitFor(() => expect(rpcIo.lineHandler).toBeDefined());

			rpcIo.lineHandler?.(JSON.stringify({ id: "state", type: "get_state" }));
			rpcIo.lineHandler?.(JSON.stringify({ id: "status", type: "get_subagent_status" }));
			rpcIo.lineHandler?.(JSON.stringify({ id: "verification", type: "get_verification_status" }));
			rpcIo.lineHandler?.(
				JSON.stringify({ id: "cancel-disabled", type: "cancel_subagent", taskId: "missing", attempt: 1 }),
			);

			await vi.waitFor(() => {
				const lines = parseOutputLines();
				expect(lines).toContainEqual(expect.objectContaining({ id: "state", command: "get_state", success: true }));
				expect(lines).toContainEqual({
					id: "status",
					type: "response",
					command: "get_subagent_status",
					success: true,
					data: { tasks: [] },
				});
				expect(lines).toContainEqual(
					expect.objectContaining({
						id: "verification",
						command: "get_verification_status",
						success: true,
						data: expect.objectContaining({ canClose: true, criteria: [] }),
					}),
				);
				expect(lines).toContainEqual({
					id: "cancel-disabled",
					type: "response",
					command: "cancel_subagent",
					success: false,
					error: "Managed subagents are disabled",
					code: "disabled",
				});
			});
		} finally {
			harness.cleanup();
		}
	});

	test("returns typed unknown and stale cancel errors for managed subagents", async () => {
		const cwd = mkdtempSync(join(tmpdir(), "knolo-rpc-subagent-"));
		writeFileSync(join(cwd, "selector.ts"), "return blocks[0]\n");
		const runner: ChildRunner = async (request) => ({
			kind: "reported",
			report: {
				summary: `Inspected ${request.assignment.question}`,
				findings: request.assignment.criteria.map((criterion) => ({
					criterionId: criterion.id,
					assessment: "unknown" as const,
					observation: "Parent still needs to verify.",
					readIds: [],
				})),
				blockers: [],
			},
		});
		const harness = await createHarness({
			cwd,
			subagents: { enabled: true },
			subagentRunner: runner,
		});
		try {
			const handle = await harness.session.delegateSubagent({
				callId: "rpc-delegate",
				role: "scout",
				question: "Inspect selector",
				criteria: [{ id: "both-blocks", requirement: "Keep both blocks", required: true }],
				scope: ["selector.ts"],
			});

			void runRpcMode(createRuntimeHost(harness));
			await vi.waitFor(() => expect(rpcIo.lineHandler).toBeDefined());

			rpcIo.lineHandler?.(JSON.stringify({ id: "enabled-status", type: "get_subagent_status" }));
			rpcIo.lineHandler?.(
				JSON.stringify({ id: "cancel-unknown", type: "cancel_subagent", taskId: "missing", attempt: 1 }),
			);
			rpcIo.lineHandler?.(
				JSON.stringify({
					id: "cancel-stale",
					type: "cancel_subagent",
					taskId: handle.taskId,
					attempt: handle.attempt + 1,
				}),
			);

			await vi.waitFor(() => {
				const lines = parseOutputLines();
				expect(lines).toContainEqual(
					expect.objectContaining({
						id: "enabled-status",
						command: "get_subagent_status",
						success: true,
						data: {
							tasks: [expect.objectContaining({ taskId: handle.taskId, attempt: handle.attempt })],
						},
					}),
				);
				expect(lines).toContainEqual({
					id: "cancel-unknown",
					type: "response",
					command: "cancel_subagent",
					success: false,
					error: "Unknown subagent task",
					code: "unknown",
				});
				expect(lines).toContainEqual({
					id: "cancel-stale",
					type: "response",
					command: "cancel_subagent",
					success: false,
					error: "Stale subagent attempt",
					code: "stale",
				});
			});
		} finally {
			harness.cleanup();
			rmSync(cwd, { recursive: true, force: true });
		}
	});
});
