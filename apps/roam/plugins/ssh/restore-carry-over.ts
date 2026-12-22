// The ssh plugin's part of a restore's carry-over (`RestoreCarryOvers`, stage `machines`): the SSH hosts the new Knolo's
// owner added in Knolo before restoring. A restore replaces the server store, so their things, their address and trusted
// keys (the hosts' documents) and their sign-in's tokens go; their secrets (a password, Knolo's key made for the host, a
// pasted key and its passphrase) were in the vault's table, which the restore replaces too. Knolo's key is one per host,
// in the vault, never a file of the data directory: it is carried like any other secret. Exported: each host's name,
// address, trusted keys and sign-in with its secrets read from the vault (the record is sealed). Applied on the
// restored Knolo: the host in Knolo at the same address (host, port and user, an omitted port only the same as an omitted
// one: ssh's configuration gives it) gets the carried keys and sign-in (`SshAccess.adopt`), so its sessions keep their
// machine; with none, a host is made in Knolo under the carried host's id as its key (made once, even when the apply runs
// again after a crash) with the carried sign-in, staged for the owner's make (`SshAccess.stageCarried`): never
// published with another. Applied again, a host that holds what was carried changes nothing (its revision, its
// connections). The server's connection of a host is dropped (`reconnectMachine`) while it was prepared at an older
// revision than the host's (`SshAccess.stale`), so a drop that failed after the host changed is retried by the next
// pass, and a connection already made at the host's revision stays. The carried secrets are decoded once, into
// buffers cleared once the host has them.

import {
	arr,
	type Ctx,
	callerKeyOf,
	contribute,
	type FacetHost,
	idOf,
	type KnoloRoamPrincipal,
	lit,
	obj,
	opt,
	type Reference,
	type Static,
	str,
	type ThingId,
	union,
} from "@knolo/roam/v1";
import { Gives, makeThing, Things } from "@knolo/roam/v1/server";
import { RestoreCarryOvers, restoreCarryOver } from "@knolo/roam/v1/server/backup";
import { reconnectMachine } from "@knolo/roam/v1/server/environments";
import { Secrets, valueUnavailable, withSecret } from "@knolo/roam/v1/server/secrets";
import { CARRIED_KEY_BYTES, CARRIED_PHRASE_BYTES, type CarriedSignIn, SshAccess, sameAddress } from "./access.ts";
import { SshAddress, SshHost, SshHostId, SshHostKeys } from "./contract.ts";
import { sshPlugin } from "./plugin.ts";
import { SshStore, type StoredSignIn } from "./store.ts";

/** `bytes` bytes' length in base64. */
function base64Length(bytes: number): number {
	return 4 * Math.ceil(bytes / 3);
}

/** A carried password or passphrase in base64, within `CarriedSignIn`'s bound. */
const RecordPhrase = str({ max: base64Length(CARRIED_PHRASE_BYTES) });

/** A carried private key in base64, within `CarriedSignIn`'s bound. */
const RecordKey = str({ max: base64Length(CARRIED_KEY_BYTES) });

/**
 * A carried sign-in as the record holds it: secrets in base64 (the record is JSON), bounded as `CarriedSignIn`
 * bounds their bytes, so a record that passes here is one `SshAccess.adopt` and the make take.
 */
const RecordSignIn = union([
	obj({ kind: lit("password"), password: RecordPhrase }),
	obj({ kind: lit("managed"), privateKey: RecordKey, publicKey: str() }),
	obj({ kind: lit("pasted"), privateKey: RecordKey, publicKey: str(), passphrase: opt(RecordPhrase) }),
	obj({ kind: lit("system"), identityFile: opt(str()) }),
]);

/** One carried host: its id on the new Knolo (the key a host made for it is kept under), name, address, keys, sign-in. */
const RecordHost = obj({
	thing: SshHostId,
	name: str({ min: 1, max: 200 }),
	address: SshAddress,
	hostKeys: SshHostKeys,
	signIn: RecordSignIn,
});

/** The ssh plugin's carried record: the hosts in Knolo. */
const CarriedHosts = obj({ hosts: arr(RecordHost) });

/** Contributes the SSH hosts' carry-over on `host`. */
export function contributeCarryOver(host: FacetHost<KnoloRoamPrincipal>): void {
	contribute(host, sshPlugin.id("carry-over"), (self) => {
		const uses = {
			things: self.get(Things, {}),
			store: self.get(SshStore, {}),
			access: self.get(SshAccess, {}),
			secrets: self.get(Secrets, {}),
		};
		self.contribute(RestoreCarryOvers, [hostsCarryOver({ ...uses, reconnect: reconnectMachine })]);
	});
}

/** The SSH hosts' carry-over on what it uses: the hosts' contracts, and `reconnect`, the keeper's drop of a machine. */
export function hostsCarryOver({
	things,
	store,
	access,
	secrets,
	reconnect,
}: {
	readonly things: Reference<typeof Things>;
	readonly store: Reference<typeof SshStore>;
	readonly access: Reference<typeof SshAccess>;
	readonly secrets: Reference<typeof Secrets>;
	readonly reconnect: (machine: SshHostId, ctx: Ctx<KnoloRoamPrincipal>) => Promise<void>;
}) {
	return restoreCarryOver(CarriedHosts, {
		name: sshPlugin.id("hosts"),
		stage: "machines",
		exported: async (ctx) => {
			const hosts: Static<typeof RecordHost>[] = [];
			for (const { thing, name } of await hostsInKnolo(things, ctx)) {
				const stored = await store.hosts.get(thing, ctx);
				if (stored === undefined) continue;
				const signIn = await exportedSignIn(secrets, thing, stored.signIn, ctx).catch(unreadable);
				// A host whose secret can't be read here is left: it asks for its sign-in again as it is.
				if (signIn === undefined) continue;
				hosts.push({ thing, name, address: stored.address, hostKeys: stored.hostKeys, signIn });
			}
			return hosts.length === 0 ? null : { hosts };
		},
		apply: async (record, ctx) => {
			const knolo = await things.knolo({}, ctx);
			const person = await things.owner({}, ctx);
			// Read once; each host in Knolo takes one carried host at most.
			const inKnolo = await addressesInKnolo(things, store, ctx);
			for (const carried of record.hosts) {
				const { address, hostKeys } = carried;
				const at = inKnolo.findIndex((host) => sameAddress(host.address, address));
				const found = at === -1 ? undefined : inKnolo.splice(at, 1)[0]?.thing;
				const machine = await withCarried(carried.signIn, async (signIn) => {
					let machine = found;
					if (machine === undefined) {
						const choice = await access.stageCarried({ person, signIn }, ctx);
						const handle = choice.kind === "system" ? undefined : choice.handle;
						let left = false;
						try {
							const input = { address, hostKeys, signIn: choice };
							const by = { kind: "person", person } as const;
							const args = { workspace: knolo, name: carried.name, input, by, key: carried.thing };
							machine = (await makeThing(things, SshHost, args, ctx)).thing;
						} finally {
							if (handle !== undefined) left = await access.dropStaged({ person, handle }, ctx);
						}
						// The make took the carried sign-in: the host has it all. Still staged (a host made under the
						// key before answered) or the machine's own setup: adopted as any host.
						if (handle !== undefined && !left) return machine;
					}
					await access.adopt({ machine, address, hostKeys, signIn }, ctx);
					return machine;
				});
				// Its own step, retried by each pass until the server's connection is the host's revision's.
				if (await access.stale({ machine }, ctx)) await reconnect(machine, ctx);
			}
		},
	});
}

/** `undefined` for a secret not to be had here (`valueUnavailable`); any other failure (a vault failing) passes on. */
function unreadable(error: unknown): undefined {
	if (valueUnavailable(error)) return undefined;
	throw error;
}

/** The SSH hosts in Knolo with their names, as the machine's owner is let in on them there. */
async function hostsInKnolo(
	things: Reference<typeof Things>,
	ctx: Ctx<KnoloRoamPrincipal>,
): Promise<{ readonly thing: SshHostId; readonly name: string }[]> {
	const knolo = await things.knolo({}, ctx);
	const owner = callerKeyOf({ kind: "person", person: await things.owner({}, ctx) });
	const answers = (await ctx.get(Gives, { workspace: knolo, callerKey: owner })).answers.value;
	return Object.entries(answers).flatMap(([thing, answer]) => {
		// The answers are keyed by thing id: an SSH host's when its kind is.
		const host = answer.depth === 0 ? idOf(SshHost, { thing: thing as ThingId, kind: answer.kind }) : undefined;
		return host === undefined ? [] : [{ thing: host, name: answer.name }];
	});
}

/** The SSH hosts in Knolo with their addresses. */
async function addressesInKnolo(
	things: Reference<typeof Things>,
	store: Reference<typeof SshStore>,
	ctx: Ctx<KnoloRoamPrincipal>,
): Promise<{ readonly thing: SshHostId; readonly address: SshAddress }[]> {
	const found: { readonly thing: SshHostId; readonly address: SshAddress }[] = [];
	for (const { thing } of await hostsInKnolo(things, ctx)) {
		const address = (await store.hosts.get(thing, ctx))?.address;
		if (address !== undefined) found.push({ thing, address });
	}
	return found;
}

/** Host `machine`'s stored sign-in with its secrets read from the vault, in base64. */
async function exportedSignIn(
	secrets: Reference<typeof Secrets>,
	machine: SshHostId,
	signIn: StoredSignIn,
	ctx: Ctx<KnoloRoamPrincipal>,
): Promise<Static<typeof RecordSignIn>> {
	// Encoded from a view: no copy of the secret is left behind.
	const read = (token: string) =>
		withSecret(
			secrets,
			{ thing: machine, token },
			(bytes) => Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString("base64"),
			ctx,
		);
	switch (signIn.kind) {
		case "system":
			return signIn;
		case "password":
			return { kind: "password", password: await read(signIn.token) };
		case "managed":
			return { kind: "managed", privateKey: await read(signIn.token), publicKey: signIn.publicKey };
		case "pasted":
			return {
				kind: "pasted",
				privateKey: await read(signIn.token),
				publicKey: signIn.publicKey,
				...(signIn.passphrase === "" ? {} : { passphrase: await read(signIn.passphrase) }),
			};
	}
}

/**
 * Runs `use` with a record's sign-in as the hosts' writer takes it, its secrets decoded once into buffers of its own,
 * cleared once `use` settles (it succeeded or failed).
 */
export async function withCarried<T>(
	signIn: Static<typeof RecordSignIn>,
	use: (signIn: CarriedSignIn) => Promise<T>,
): Promise<T> {
	const decoded: Buffer[] = [];
	const bytes = (text: string) => {
		const owned = Buffer.from(text, "base64");
		decoded.push(owned);
		return owned;
	};
	try {
		return await use(carriedOf(signIn, bytes));
	} finally {
		for (const owned of decoded) owned.fill(0);
	}
}

/** A record's sign-in with its secrets as `bytes` decodes them. */
function carriedOf(signIn: Static<typeof RecordSignIn>, bytes: (text: string) => Uint8Array): CarriedSignIn {
	switch (signIn.kind) {
		case "system":
			return signIn;
		case "password":
			return { kind: "password", password: bytes(signIn.password) };
		case "managed":
			return { kind: "managed", privateKey: bytes(signIn.privateKey), publicKey: signIn.publicKey };
		case "pasted":
			return {
				kind: "pasted",
				privateKey: bytes(signIn.privateKey),
				publicKey: signIn.publicKey,
				...(signIn.passphrase === undefined ? {} : { passphrase: bytes(signIn.passphrase) }),
			};
	}
}
