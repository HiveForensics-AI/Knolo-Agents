# SSH hosts

An SSH host is a machine Knolo reaches over SSH, so sessions can work there: the agents' tools, terminals and Files run on
it as on This device. This doc says how a host is added and signed in to, how its host key is trusted, where its
secrets are kept, and who may use and change it.

## What it adds

- **SSH host** (kind `knolo.ssh.host`, implementing the machine interface `knolo.environments.machine`; configuration):
  where the host is (host name or address, port, user), how Knolo signs in, and the host keys a person trusted. It lives at
  a place and applies there and below. People at Editor make one there; agents never do. Its ticks are the machines'
  (See, Use, Work here: `knolo.environments`) and its own:
  - Edit (`edit`, people, Editor): see and change the address, the sign-in, the trusted host keys' fingerprints and the
    last connection problem.
- **Four ways to sign in**: a password; Knolo's key (an ed25519 key Knolo makes for the host); a pasted private key (OpenSSH
  or PEM, with its passphrase if it has one); or this machine's own SSH setup (the server user's `~/.ssh/config`, agent
  and key files, with an optional identity file), which only an owner may choose.
- **Test connection**: a check run from the server's machine, step by step as it runs: reach the host, its host key,
  sign in, Knolo on the host (its system, home folder and round trip).
- **Connections**: the server connects at a host's first use and puts knolo-env's daemon for the host's system on it; each
  session's worker makes its own connection for its agents.

## For agents

No tools of their own: a host is a machine, so with Work on it your coding tools and terminals run there. Find hosts
with `knolo__things__workspace__things({ kind: "knolo__ssh__host" })` (or every machine with `"knolo__environments__machine"`)
and move with `knolo__sessions__session__configure({ location: { machine, folder } })`.

```ts
const hosts = await tools.knolo__things__workspace__things({ kind: "knolo__ssh__host" });
const host = hosts.find((h) => h.may.includes("work"));
if (host === undefined) return "no SSH host I may work on here";
await tools.knolo__sessions__session__configure({ location: { machine: host.thing, folder: "/srv/app" } });
```

Agents never see an address, a sign-in or a key: those are Edit's, a people's tick.

## For people

- **Adding**: New in a place's Settings, "SSH host" under "Machines". Fill in Host (owners get the aliases of this
  machine's `~/.ssh/config` as suggestions), Port and User, choose "How Knolo signs in", then **Test connection**. Its
  name starts as `user@host` (the host alone without a user) until you change it.
- **Trust**: at first contact the test shows the host key's fingerprint ("Compare this fingerprint with the host's own
  before you trust it", or that it matches your `~/.ssh/known_hosts`); **Trust this key** saves it with the host.
- **Make** is held until a test passed; after a failed one, **Save anyway** adds a host that is offline now.
- **Knolo's key**: the sign-in fields show its public key to add to `~/.ssh/authorized_keys` on the host, with a
  command for it, or offer **Install it with the password**: the test signs in once with the password and adds the
  key; the password isn't kept.
- **Settings** of a host (Edit): Connection (Host, Port, User), How Knolo signs in (Replace password, Replace key), Host
  key (Check again), Status (Ready or Unavailable, with the last problem) and Test connection. Seen from a place below
  it is read only; a person with Use alone sees none of it.
- A failed step says in plain words what went wrong and what to do ("The host refused the connection: check the port,
  and that SSH (Remote Login on a Mac) is on there."), with ssh's own words under Details.

## Rules

- **Host keys are never trusted silently.** A changed key is a red warning naming both fingerprints ("This may be an
  attack"), trusted only with "Trust the new key". A new host or port needs its key trusted again before saving.
- **A saved secret never goes to another destination.** On a password or pasted-key host, a new host, port or host key
  needs the password or key again; a test of the saved sign-in runs only at the saved host and port.
- **Secrets**: a password, Knolo's key, a pasted key and its passphrase go into Knolo's vault (`knolo.secrets`) and are never
  shown again: Settings shows a key's type and fingerprint. They reach the server only staged under a one-time handle,
  never in a make's input; a staged secret is dropped after 15 minutes, and a person has at most 5 waiting.
- **Workers never hold a secret.** A key is loaded into Knolo's own `ssh-agent`; a password host is signed in once by a
  master connection on the server, which every other connection runs over. A refused password isn't tried again
  until the sign-in or the address changes.
- **Only the owner's own SSH setup** may use the server user's configuration in full. Every other sign-in uses only
  the host name, port and user that configuration gives; a host reached only through a jump host or proxy is refused
  ("only an owner may use that, signing in with this machine's SSH setup").
- A change of the address or the sign-in starts the host's connections over. Deleting a host removes its trusted keys,
  its keys, its master connection and its data.
- Device policy may restrict making SSH hosts (its entry for the kind, or the machines' interface).
- A restore keeps the hosts added on the new Knolo before it: their address, trusted keys and sign-in are carried onto
  the restored Knolo's host at the same address; with none there, a host is made for them in Knolo.
- Knolo runs on a host only where it has knolo-env's daemon for the host's system ("Knolo can't run on this host's system"
  otherwise). A test stops after 2 minutes.
- SSH hosts aren't available on a Windows server yet ("Knolo Roam on Windows is in progress", [KNOLO-1059 Platform
  hardening of the command channel: Windows named pipes, the takeover
  guard](https://github.com/HiveForensics-AI/Knolo-Agents/issues/KNOLO-1059)).

## Configuration

- In Knolo's data folder, `ssh/`: `known_hosts` (the trusted keys, written only by the server), `keys/` (Knolo's public key
  files), `routes/` (each host's own ssh configuration); the agent's and masters' pids, so a server starting after a
  crash stops what the crashed one left.
- The server needs knolo-env's daemon for each host's system: a release carries them; `KNOLO_ROAM_KNOLO_ENV_DAEMONS` names
  another folder laid out as knolo-env's `bin/` (`knolo:testing`).

## More

`knolo:target-api` ("The machine kinds and the mcp.json files": the SSH host), `knolo:knolo-roam` ("Sessions and agents").
Related plugins: `knolo.environments` (machines, the machine rule), `knolo.secrets` (the vault, required), `knolo.sessions`,
`knolo.terminals`, `knolo.backup` (restore).

## License

Apache-2.0. See the repository [LICENSE](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/LICENSE).
