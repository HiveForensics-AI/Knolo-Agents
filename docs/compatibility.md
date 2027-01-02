# Compatibility

Contracts are versioned independently from packages. Version 1 readers reject
unknown major versions and resume/replay require exact artifact hashes. Rust crates
support Rust 1.78+; the TypeScript packages support Node 22.19+ and `@knolo/core`
`^6.2.8`. Knolo Roam needs Node 26.15.1+. TypeScript and WASM exchange only
documented JSON contracts. The release matrix records each independently
versioned artifact and compatible contract.

## Run-log recording

Knolo Agent records runs with staging `@knolo/runlog@0.1.0` from knolo-core
`e8eefcfa` until that package is published. Workspace installs prepare that
package with `node scripts/prepare-staging-runlog.mjs`. Packed `@knolo/agent`
artifacts omit the unpublished dependency and ship the built writer with the
SDK. The bundled CLI also inlines the writer.
Harness receipts may carry `runLog: { runId, runRoot }`. Recording is off unless
`runLog.enabled` is true. A provider setup failure that never emits a payload is
still sealed as a failed run. Recorded model calls name the routed physical
model. Retrieval receipts nested in MCP `structuredContent` are linked. Child
run logs use the session workspace when `runLog.dir` is unset. Overlapping SDK
sessions keep separate run-log recorders. Recorded sessions also write
`knolo.runlog.v1` custom entries with a session-side hash chain. Verify a
session offline with `knolo-agent session verify <session>`. Sessions without
those links still load and report `unverified`.

## `@knolo/agents` 0.4.0 to 0.5.0

This tree prepares `@knolo/agents` 0.5.0. The optional `@knolo/core` peer is
`^6.2.8`. New harness runs emit `HarnessRunReceiptV2` with structured tool
receipts. Existing `HarnessRunReceiptV1` receipts and Spawn JSON roots stay
readable. Recovery keeps tool receipts from every attempt, with sequence
numbers across the run. Concurrent tool rejection waits for in-flight
handlers before those receipts are closed. Bigint tool results are digested
as decimal strings. Tool timeouts still return when a handler never
settles, including returned timeout results. Non-finite tool results are
digested as strings. Cyclic tool results are digested with circular
markers. Callable tool result properties are digested as function
markers. Ordinary concurrent tool rejection still returns when a sibling
handler never settles. Sparse array tool results are digested with holes
normalized to null. Successful race-based invocations still return when a
losing handler never settles. In-flight drain removes abort listeners
after tools settle.

## Harness 1.11.1 to 1.12.0

npm currently serves the harness lockstep set at 1.11.1. This tree is
**1.12.0**. The 1.12.0 migration adds `session.getVerificationStatus()` and RPC
`get_verification_status`. Existing JSON and RPC event shapes stay compatible.
Managed verification rebinds trusted checks on reopen and does not execute
persisted command strings. Incremental reuse stays behind
`subagents.verification: "incremental"`. Session files stay version 3. Spawn
and crates stay unchanged. The `moonshotai` default is `kimi-k3.1-pro`
because the published catalog no longer lists international Kimi K2 models.

## Harness 1.11.0 to 1.11.1

npm currently serves the harness lockstep set at 1.11.1. The 1.11.1 release
moved catalog and version checks to `https://www.knolo.dev`. Session files stay
version 3. Spawn and crates stay unchanged: `@knolo/agents` stays 0.4.0,
`@knolo/spawn` stays 0.1.0, and the crates stay 0.3.0.

## Harness 1.10.0 to 1.11.0

Existing 1.10.0 programs upgrade by bumping `@knolo/ai`, `@knolo/agent-core`,
`@knolo/agent`, and the other lockstep libraries together. Session files stay
version 3. New run limits, interrupted-turn recovery writes, and managed
subagents stay off unless a host or global setting enables them.

Always-on caveats: `EventStream.result()` rejects an incomplete `end()` that
never received a result, and `Agent.prompt()` / `continue()` reject when a
subscriber throws. `@knolo/agents` stays 0.4.0, `@knolo/spawn` stays 0.1.0, and
the crates stay 0.3.0.

## License

Apache-2.0. See the repository [LICENSE](../LICENSE).
