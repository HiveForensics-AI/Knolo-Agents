// `knolo-roam plugin install|remove|update|retry|check-updates|sources` (`src/source-command.ts`) over a stand-in Knolo
// socket: an install asks with its preview first and installs the looked-up ticket on a yes; `--yes` installs the
// source at once, a relative folder from the working folder; without a terminal and without `--yes` it is refused; a
// stopped Knolo says how else to add a source; a change exits 1 when its answer failed; the rows print the answer's lines,
// or its rows as JSON.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { JsonValue } from "@knolo/roam/v1";
import type { Reply, ServerAnswer, ServerRequest } from "../src/local-socket.ts";
import { changeCommand, installCommand, rowsCommand, type SourceKnolo } from "../src/source-command.ts";

/** A stand-in Knolo answering each command by name; every request asked, and every question put. */
function standIn(answers: Readonly<Record<string, JsonValue>>, fields: Partial<SourceKnolo> = {}) {
	const asked: ServerRequest[] = [];
	const questions: string[] = [];
	const knolo: SourceKnolo = {
		dataDir: "/data",
		ask: async (_dataDir, request): Promise<Reply<ServerAnswer>> => {
			asked.push(request);
			const name = request.kind === "command" ? request.name : "";
			const value = answers[name];
			return {
				kind: "answered",
				answer: value === undefined ? { kind: "unknown", name } : { kind: "answer", value },
			};
		},
		interactive: true,
		confirm: async (question) => {
			questions.push(question);
			return true;
		},
		cwd: "/home/ana/code",
		...fields,
	};
	return { knolo, asked, questions };
}

const PREVIEW = {
	kind: "ready",
	ticket: "t1",
	source: "npm:@acme/polls",
	label: "npm:@acme/polls",
	artifact: { kind: "npm", name: "@acme/polls", version: "1.2.0" },
	pinned: false,
	plugins: [
		{
			name: "acme.polls",
			title: "Polls",
			description: "Collaborative polls.",
			version: "1.2.0",
			requires: [{ name: "knolo.files", state: "on" }],
		},
	],
	offered: [],
	warnings: [],
};

const INSTALLED = { kind: "installed", lines: ["installed npm:@acme/polls 1.2.0"], failed: false };

describe("knolo-roam plugin install", () => {
	it("asks with the preview, then installs the looked-up ticket", async () => {
		const { knolo, asked, questions } = standIn({ "plugin-look-up": PREVIEW, "plugin-install": INSTALLED });
		const run = await installCommand("npm:@acme/polls", false, knolo);
		assert.deepEqual(run, { output: "installed npm:@acme/polls 1.2.0\n", code: 0 });
		assert.deepEqual(questions, ["Install? [y/N] "]);
		assert.deepEqual(
			asked.map((request) => (request.kind === "command" ? [request.name, request.args] : [])),
			[
				["plugin-look-up", { source: "npm:@acme/polls", base: "/home/ana/code" }],
				["plugin-install", { kind: "ticket", ticket: "t1", turnOn: [] }],
			],
		);
	});

	it("installs nothing on a no, exiting 1, and drops the looked-up ticket", async () => {
		const { knolo, asked } = standIn(
			{ "plugin-look-up": PREVIEW, "plugin-cancel": {} },
			{ confirm: async () => false },
		);
		assert.deepEqual(await installCommand("npm:@acme/polls", false, knolo), { output: "not installed\n", code: 1 });
		assert.deepEqual(
			asked.map((request) => (request.kind === "command" ? request.name : request.kind)),
			["plugin-look-up", "plugin-cancel"],
		);
	});

	it("installs at once with --yes, a relative folder from the working folder", async () => {
		const { knolo, asked, questions } = standIn({ "plugin-install": INSTALLED });
		assert.equal((await installCommand("./mine", true, knolo)).code, 0);
		assert.deepEqual(questions, []);
		assert.deepEqual(asked, [
			{
				kind: "command",
				name: "plugin-install",
				args: { kind: "source", source: "./mine", base: "/home/ana/code", turnOn: [] },
			},
		]);
	});

	it("is refused without a terminal and without --yes, and on a stopped Knolo", async () => {
		const quiet = standIn({}, { interactive: false });
		assert.deepEqual(await installCommand("npm:@acme/polls", false, quiet.knolo), {
			output: "knolo-roam: not interactive: add --yes\n",
			code: 1,
		});
		assert.deepEqual(quiet.asked, []);
		const stopped = standIn({}, { dataDir: undefined });
		assert.deepEqual(await installCommand("npm:@acme/polls", true, stopped.knolo), {
			output: "knolo-roam: not running: start it, or list the source in knolo.json's plugins.sources\n",
			code: 1,
		});
	});
});

describe("knolo-roam plugin remove, update, retry", () => {
	it("prints the change's lines and exits 1 when it failed; the source sent as written, with the working folder", async () => {
		const failedChange = { kind: "changed", lines: ["pending npm:@acme/polls: restart"], failed: true };
		const { knolo, asked } = standIn({
			"plugin-remove": failedChange,
			"plugin-update": { lines: [], failed: false },
		});
		assert.deepEqual(await changeCommand("plugin-remove", "npm:@acme/polls", knolo), {
			output: "pending npm:@acme/polls: restart\n",
			code: 1,
		});
		assert.deepEqual(await changeCommand("plugin-update", undefined, knolo), { output: "", code: 0 });
		assert.deepEqual(
			asked.map((request) => (request.kind === "command" ? request.args : undefined)),
			[{ source: "npm:@acme/polls", base: "/home/ana/code" }, {}],
		);
	});
});

describe("knolo-roam plugin check-updates and sources", () => {
	it("prints the answer's lines; the rows with --json", async () => {
		const sources = [{ source: "npm:@acme/polls" }];
		const answer = { v: 1, sources, lines: ["npm:@acme/polls  1.2.0  update available: 1.3.0"] };
		const { knolo, asked } = standIn({ "plugin-check-updates": answer, "plugin-sources": answer });
		assert.deepEqual(await rowsCommand(true, false, knolo), {
			output: "npm:@acme/polls  1.2.0  update available: 1.3.0\n",
			code: 0,
		});
		assert.deepEqual(JSON.parse((await rowsCommand(false, true, knolo)).output), { v: 1, sources });
		assert.deepEqual(
			asked.map((request) => (request.kind === "command" ? request.name : "")),
			["plugin-check-updates", "plugin-sources"],
		);
	});
});
