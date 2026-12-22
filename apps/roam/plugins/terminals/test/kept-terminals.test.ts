// Final teardown closes detached and ended terminals even after a failed close, leaving another Knolo's alone.

import assert from "node:assert/strict";
import { tmpdir } from "node:os";
import { it } from "node:test";
import { uuidv7 } from "@knolo/roam/v1";
import { closeTerminal, listTerminals, openTerminal } from "@knolo/roam/v1/server";
import { ids } from "@knolo/roam/v1/testing";
import { daemonConnection } from "../../../test/kept-terminals.ts";
import { closeTerminalTest, keptOf, scopeOf } from "./kept-terminals.ts";

it("closes only this Knolo's terminals and reports a failed close after running the others", async (test) => {
	const knolo = ids.workspace(uuidv7());
	const other = ids.workspace(uuidv7());
	for (const scope of [scopeOf(knolo), scopeOf(other)]) {
		test.after(() =>
			daemonConnection(async (connection) => {
				for (const { id } of await listTerminals(connection, scope)) await closeTerminal(connection, scope, id);
			}),
		);
	}
	await daemonConnection(async (connection) => {
		const open = (scope: string, argv: string[]) =>
			openTerminal(connection, { cwd: tmpdir(), argv, cols: 80, rows: 24, keep: { scope }, onData: () => {} });
		(await open(scopeOf(knolo), ["/bin/sh"])).detach();
		assert.equal(await (await open(scopeOf(knolo), ["/bin/sh", "-c", "exit 7"])).exited, 7);
		(await open(scopeOf(other), ["/bin/sh"])).detach();
	});
	assert.equal((await keptOf(knolo)).length, 2);
	const failure = new Error("browser close failed");
	let stopped = false;
	await assert.rejects(
		closeTerminalTest(
			knolo,
			{
				close: async () => {
					throw failure;
				},
			},
			{
				close: async () => {
					stopped = true;
				},
			},
		),
		{ name: "AggregateError", errors: [failure] },
	);
	assert.ok(stopped);
	assert.deepEqual(await keptOf(knolo), []);
	assert.equal((await keptOf(other)).length, 1);
});
