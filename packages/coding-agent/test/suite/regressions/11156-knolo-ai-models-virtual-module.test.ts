import { describe, expect, it } from "vitest";
import { VIRTUAL_MODULES } from "../../../src/core/extensions/virtual-modules.ts";

// Regression test for #11156: extensions importing @knolo/ai/models
// (e.g. for clampThinkingLevel) failed with "Cannot find module" in embedded
// runtimes because the subpath was missing from the virtual module map.
describe("knolo-ai/models virtual module", () => {
	it("exposes the knolo-ai /models entrypoint to extensions", () => {
		const models = VIRTUAL_MODULES["@knolo/ai/models"] as { clampThinkingLevel?: unknown } | undefined;
		expect(models).toBeDefined();
		expect(typeof models?.clampThinkingLevel).toBe("function");
	});

	it("exposes the same module under the compat models entrypoint", () => {
		expect(VIRTUAL_MODULES["@knolo/ai/models"]).toBeDefined();
	});
});
