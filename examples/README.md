# Examples

Knolo Agent examples live with the coding-agent package:
[`packages/coding-agent/examples/`](../packages/coding-agent/examples/).
Start with the [Knolo Agent quickstart](../packages/coding-agent/docs/quickstart.md).

`adapters/` holds Spawn parent fixtures. A host issues an envelope, answers from
the brief, and closes a receipt. The recorded fixtures do not call the network.

`typescript/complete.ts` demonstrates an optional deterministic worker: a typed graph, a policy-gated tool boundary,
native retrieval evidence, injected Cortex context, an approved ClaimGraph proposal,
a narrowed multi-agent handoff, HITL validation, checkpoint/event resume concepts,
and deterministic replay. The runnable Rust examples live in
`crates/knolo-agent/examples/`. Select the WASM engine explicitly as documented in
`docs/wasm.md`; it never falls back to TypeScript. Every `.knolo` pack grants only
the capability, namespace, call count, and budget used by its named scenario.
For the complete real-pack path, run `cargo run -p knolo-agent --example pack_e2e`;
it loads the packaged native fixture, proves an allowed and denied tool call, and
compares deterministic control-plane replay.
