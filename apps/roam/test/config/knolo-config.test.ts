// `knolo.json`'s own rules (`src/config/knolo-config.ts`): each reporter's part (one owner per pointer, judged on the entry's
// own layer and pointer, children owned with their parent), and the base's report of the port against the one the
// server listens on.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ConfigEntryReport } from "../../src/config/config-file.ts";
import { knoloConfigReport, reporterOwns } from "../../src/config/knolo-config.ts";

const entry = (at: string, layer?: ConfigEntryReport["layer"]): ConfigEntryReport => ({
	at,
	...(layer === undefined ? {} : { layer }),
	status: "applied",
	text: "t",
});

describe("knolo.json's reporters", () => {
	it("each own their part: the device policy's plugins section, the Knolo's switches and sources, the kinds' fields", () => {
		assert.equal(reporterOwns("knolo.plugin-policy", entry("/plugins/deny/3", "admin")), true, "children owned");
		assert.equal(reporterOwns("knolo.plugin-policy", entry("/plugins/deny", "knolo")), false, "another layer's");
		assert.equal(reporterOwns("knolo.plugin-state", entry("/plugins/off", "knolo")), true);
		assert.equal(reporterOwns("knolo.plugin-sources", entry("/plugins/sources", "knolo")), true);
		assert.equal(reporterOwns("knolo.plugin-policy", entry("/plugins/sources", "knolo")), false);
		assert.equal(reporterOwns("knolo.things.policy-values", entry("/kinds/x.y")), true, "a waiting kind's row");
		assert.equal(reporterOwns("knolo.things.policy", entry("/kinds/x.y")), false);
		assert.equal(reporterOwns("knolo.things.policy", entry("/kinds/x.y/allow/0")), true);
		assert.equal(reporterOwns("knolo.things.policy-values", entry("/kinds/x.y/value/machineFile")), true);
	});

	it("leave the port, a Radius pin and every dropped key to the base, and nothing else", () => {
		assert.equal(reporterOwns("knolo.config", entry("/port", "knolo")), true);
		assert.equal(reporterOwns("knolo.config", entry("/colour", "knolo")), true);
		assert.equal(reporterOwns("knolo.config", entry("/plugins/off", "knolo")), false);
		assert.equal(reporterOwns("acme.other", entry("/port")), false);
	});
});

describe("the base's report of knolo.json", () => {
	const state = (port?: number) => ({
		name: "knolo.json",
		generation: 1,
		layers: {
			admin: { kind: "absent" } as const,
			knolo: { kind: "read", value: port === undefined ? {} : { port }, sources: [] } as const,
		},
		problems: [],
	});

	it("applies the port it listens on, says another applies at the next start, and reports dropped keys", () => {
		assert.deepEqual(knoloConfigReport(state(9000), [], 9000), [
			{ at: "/port", layer: "knolo", status: "applied", effective: 9000, text: "the port" },
		]);
		assert.deepEqual(knoloConfigReport(state(9001), [{ at: "/x", text: "unknown key, ignored" }], 9000), [
			{ at: "/x", layer: "knolo", status: "not-applied", text: "unknown key, ignored" },
			{
				at: "/port",
				layer: "knolo",
				status: "next-start",
				effective: 9001,
				running: 9000,
				text: "the port, at the next start",
			},
		]);
		assert.deepEqual(knoloConfigReport(state(), [], 8799), []);
	});
});
