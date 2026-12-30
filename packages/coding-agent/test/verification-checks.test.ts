import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { runTrustedCheck } from "../src/core/verification/checks.ts";

describe("trusted checks", () => {
	it("publishes a pass only when inputs stay stable", async () => {
		const cwd = mkdtempSync(join(tmpdir(), "knolo-trusted-check-"));
		writeFileSync(join(cwd, "selector.ts"), "return blocks.join('')\n");
		const passed = await runTrustedCheck({
			id: "both-blocks",
			version: "1",
			paths: ["selector.ts"],
			environmentId: "test",
			reviewRequired: false,
			command: "grep -q 'blocks.join' selector.ts",
			cwd,
		});
		expect(passed.verdict).toBe("pass");
		expect(passed.stable).toBe(true);
	});

	it("rejects a result when inputs change during the command", async () => {
		const cwd = mkdtempSync(join(tmpdir(), "knolo-trusted-drift-"));
		writeFileSync(join(cwd, "selector.ts"), "return blocks.join('')\n");
		const drifted = await runTrustedCheck({
			id: "both-blocks",
			version: "1",
			paths: ["selector.ts"],
			environmentId: "test",
			reviewRequired: false,
			command: "printf 'return blocks[0]\\n' > selector.ts",
			cwd,
		});
		expect(drifted.stable).toBe(false);
		expect(drifted.verdict).toBe("unknown");
		expect(drifted.outputRef).toBe("input-drift");
	});

	it("cancels a running trusted check when the caller aborts", async () => {
		const cwd = mkdtempSync(join(tmpdir(), "knolo-trusted-abort-"));
		writeFileSync(join(cwd, "selector.ts"), "return blocks.join('')\n");
		const controller = new AbortController();
		const started = Date.now();
		const running = runTrustedCheck(
			{
				id: "both-blocks",
				version: "1",
				paths: ["selector.ts"],
				environmentId: "test",
				reviewRequired: false,
				command: "sleep 4",
				cwd,
			},
			{ signal: controller.signal },
		);
		await new Promise((resolve) => setTimeout(resolve, 150));
		controller.abort();
		const cancelled = await running;
		expect(cancelled.verdict).toBe("unknown");
		expect(Date.now() - started).toBeLessThan(2000);
	});

	it("indexes declared directory membership even when it is outside the file paths", async () => {
		const cwd = mkdtempSync(join(tmpdir(), "knolo-trusted-membership-"));
		mkdirSync(join(cwd, "src"));
		mkdirSync(join(cwd, "plugins"));
		writeFileSync(join(cwd, "src", "main.ts"), "export {}\n");
		writeFileSync(join(cwd, "plugins", "one.ts"), "export {}\n");
		const passed = await runTrustedCheck({
			id: "plugins-check",
			version: "1",
			paths: ["src/main.ts"],
			directoryMembership: ["plugins"],
			environmentId: "test",
			reviewRequired: false,
			command: "test -f src/main.ts",
			cwd,
		});
		expect(passed.coverage).toBe("declared");
		expect(passed.verdict).toBe("pass");
		expect(passed.stable).toBe(true);
	});
});
