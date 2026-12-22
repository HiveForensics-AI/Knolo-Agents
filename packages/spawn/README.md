# `@knolo/spawn`

This package is the public type skeleton for Knolo Spawn.

Knolo Spawn is how a parent agent delegates one bounded task. The parent keeps
its model, its tools, and its credentials. An issued envelope carries the task,
narrowed authority, pinned skills and knowledge roots, a budget, and a return
contract. Closing the worker output produces a receipt. A passing receipt means
the declared checks passed. It does not mean the answer is true.

## What this package contains

- `SpawnEnvelopeV1` — the inert spawn artifact
- `SpawnReceiptV1` — the close receipt
- `SpawnPackV1` and `SpawnAuthorityV1` — pack and authority ceilings
- `TaskV1` and `AgentDescriptorV1` — the task and parent descriptor

Issuing a spawn does not call a model and does not start a worker. The envelope
does not carry credentials, tool implementations, or a model name.

## Runtime

The working implementation remains in `@knolo/agents`:

- `issueSpawn`
- `closeSpawn`
- `verifySpawnEnvelope`
- `handoffFromSpawn`

`@knolo/spawn` does not execute those steps. Import the types here when a
consumer only needs the contract shapes. Use `@knolo/agents` when a host must
issue or close a spawn.

See [`docs/spawn.md`](../../docs/spawn.md) for the full contract.

## License

Apache-2.0. See [LICENSE](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/LICENSE).
