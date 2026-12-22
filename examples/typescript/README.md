# TypeScript Spawn walkthrough

[`complete.ts`](complete.ts) shows the optional deterministic worker APIs in
`@knolo/agents`: a typed graph, a policy-gated tool boundary, retrieval
evidence, injected Cortex context, an approved ClaimGraph proposal, a narrowed
multi-agent handoff, HITL validation, checkpoint and resume concepts, and
deterministic replay.

This file is a walkthrough of those interfaces. The TypeScript engine currently
rejects graph capabilities such as `retrieval.query`, so the snippet is not a
one-command checkout demo. Use the recorded Spawn parent fixtures in
[`../adapters/`](../adapters/) and the runnable Rust examples:

```bash
cargo run -p knolo-agent --example pack_e2e
cargo run -p knolo-agent --example complete
```

Select the WASM engine explicitly, as documented in [`docs/wasm.md`](../../docs/wasm.md).
It never falls back to TypeScript.

## License

Apache-2.0. See the repository [LICENSE](../../LICENSE).
