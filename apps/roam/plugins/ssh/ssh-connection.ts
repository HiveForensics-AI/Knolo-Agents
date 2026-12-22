// An SSH host's knolo-env connection over what the server prepared (`SshTarget`), on the server and a worker alike.
// Both facets import it, so it imports neither API's values, only types (which load nothing): each passes its own
// `sshConnection` and `knoloEnvDaemons`.

import type { KnoloEnvDaemons, RemotePlatform, SshConnectOptions, sshConnection } from "@knolo/roam/v1/worker";
import type { SshHostId } from "./contract.ts";
import type { SshTarget } from "./own.ts";

/** What the connection is made with: the facet's own knolo-env `sshConnection` and `knoloEnvDaemons`. */
export type SshConnecting = {
	readonly sshConnection: typeof sshConnection;
	readonly knoloEnvDaemons: () => KnoloEnvDaemons;
};

/** A new connection to the host `target` describes; it starts at its first request. */
export function connectTo(target: SshTarget, connecting: SshConnecting): ReturnType<typeof sshConnection> {
	// The revision tells connections apart; ssh doesn't take it.
	const { revision: _revision, ...address } = target;
	const options: SshConnectOptions = {
		...address,
		binary: (remote) => daemonOf(remote, connecting.knoloEnvDaemons()),
	};
	return connecting.sshConnection(options);
}

/** The file namespace of SSH host `machine`'s environments (`FileSystem.id`): the same on the server and workers. */
export function filesOf(machine: SshHostId): string {
	return `knolo.ssh:${machine}`;
}

/** The daemon for `remote` among `daemons`; none fails the connection's start, saying which system lacks one. */
function daemonOf(remote: RemotePlatform, daemons: KnoloEnvDaemons): string {
	const daemon = daemons.for(remote);
	if (daemon === undefined) throw new Error(`ssh: no knolo-env daemon for ${remote.platform}-${remote.arch} here`);
	return daemon;
}
