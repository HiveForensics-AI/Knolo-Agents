// What a failed MCP connection says (`problems.ts`), for the failures of a request sent from another machine through
// knolo-env's `http` mode: its error carries Node's code (a name that doesn't resolve, a refused connection, a TLS failure
// or an answer that is no HTTP) and says the address can't be reached; an older daemon's `not_supported` says to update
// Knolo on the machine; a lost program says Knolo couldn't connect, its words in the details; an address's credentials (a
// proxy's) never reach the details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	McpConnectionClosedError,
	McpError,
	McpHttpError,
	McpInitializeRejectedError,
	McpSessionExpiredError,
	McpTimeoutError,
} from "@knolo/roam/v1/worker";
import { problemOf } from "../problems.ts";

const ERRORS = {
	McpConnectionClosedError,
	McpError,
	McpHttpError,
	McpInitializeRejectedError,
	McpSessionExpiredError,
	McpTimeoutError,
};

/** An error as knolo-env's `RemoteError` carries one: its message and its `code`. */
function remote(code: string, message: string): Error {
	return Object.assign(new Error(message), { name: "RemoteError", code });
}

describe("a request sent from another machine", () => {
	it("says the address can't be reached for Node's codes, as knolo-env's http mode answers them", () => {
		for (const code of ["ENOTFOUND", "ECONNREFUSED", "ETIMEDOUT", "EPROTO", "ERR_TLS_CERT_ALTNAME_INVALID"]) {
			const problem = problemOf(remote(code, `${code} at the machine`), "http", "", ERRORS);
			assert.equal(problem.message.key, "unreachable", code);
			assert.match(problem.details, new RegExp(code));
		}
	});

	it("says to update Knolo on the machine when its daemon can't send requests", () => {
		const problem = problemOf(remote("not_supported", "update it"), "http", "", ERRORS);
		assert.equal(problem.message.key, "machineHttpUnsupported");
	});

	it("keeps an address's credentials (a proxy's) out of the details", () => {
		const cause = new Error("tunnel through http://bob:pw@proxy.corp:8080 failed");
		const error = Object.assign(new TypeError("fetch failed"), { cause });
		const problem = problemOf(error, "http", "", ERRORS);
		assert.equal(problem.message.key, "unreachable");
		assert.doesNotMatch(problem.details, /bob|pw@/);
		assert.match(problem.details, /proxy\.corp:8080/);
	});

	it("says Knolo couldn't connect when the program sending them was lost, its words in the details", () => {
		const problem = problemOf(remote("unknown", "knolo-env connection lost"), "http", "", ERRORS);
		assert.equal(problem.message.key, "connectFailed");
		assert.equal(problem.details, "knolo-env connection lost");
	});
});
