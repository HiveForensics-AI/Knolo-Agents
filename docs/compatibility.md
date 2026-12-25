# Compatibility

Contracts are versioned independently from packages. Version 1 readers reject
unknown major versions and resume/replay require exact artifact hashes. Rust crates
support Rust 1.78+; the TypeScript packages support Node 22.19+ and `@knolo/core`
`^5.5.0`. Knolo Roam needs Node 26.15.1+. TypeScript and WASM exchange only
documented JSON contracts. The release matrix records each independently
versioned artifact and compatible contract.

## Harness 1.11.1 to 1.12.0

This tree prepares harness **1.12.0**. Publishing stays a later request, so
package versions in this tree remain 1.11.1 until that release. The 1.12.0
migration adds `session.getVerificationStatus()` and RPC
`get_verification_status`. Existing JSON and RPC event shapes stay compatible.
Managed verification rebinds trusted checks on reopen and does not execute
persisted command strings. Incremental reuse stays behind
`subagents.verification: "incremental"`. Session files stay version 3. Spawn
and crates stay unchanged.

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
