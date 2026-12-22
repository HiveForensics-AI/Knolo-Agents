// An SSH host's connection options (`ssh-connection.ts`): the target as prepared, and the daemon of the system knolo-env
// detects, as Knolo Roam finds it; a system with none fails the start, naming the system.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import "@knolo/roam/v1";
import type { RemotePlatform, SshConnectOptions } from "@knolo/roam/v1/worker";
import type { SshTarget } from "../own.ts";
import { connectTo } from "../ssh-connection.ts";

const TARGET: SshTarget = {
	host: "box",
	user: "anna",
	port: 2222,
	knownHostsFile: "/k",
	hostKeyAlias: "knolo-roam-ssh-b",
	revision: 1,
};

const LINUX: RemotePlatform = { platform: "linux", arch: "x64", home: "/home/anna", warnings: [] };

/** The options `connectTo` hands knolo-env, with `found` as the daemons Knolo Roam finds. */
function optionsOf(found: string | undefined): SshConnectOptions {
	let given: SshConnectOptions | undefined;
	connectTo(TARGET, {
		sshConnection: (options) => {
			given = options;
			// The stand-in is never started.
			return { connection: undefined as never, remote: () => undefined };
		},
		knoloEnvDaemons: () => ({ local: undefined, for: () => found }),
	});
	return given!;
}

describe("an SSH host's connection", () => {
	it("is made for the prepared target, with the daemon Knolo Roam finds for the detected system", () => {
		const options = optionsOf("/daemons/knolo-env-linux-x64/knolo-env");
		const { revision: _revision, ...address } = TARGET;
		assert.deepEqual({ ...options, binary: undefined }, { ...address, binary: undefined });
		assert.equal(
			typeof options.binary === "function" && options.binary(LINUX),
			"/daemons/knolo-env-linux-x64/knolo-env",
		);
	});

	it("fails its start for a system Knolo Roam has no daemon for, naming it", () => {
		const { binary } = optionsOf(undefined);
		assert.throws(() => typeof binary === "function" && binary(LINUX), /no knolo-env daemon for linux-x64/);
	});
});
