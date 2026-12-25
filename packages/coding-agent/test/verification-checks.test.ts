import { mkdtempSync, writeFileSync } from "node:fs";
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
});
