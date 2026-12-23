# knolo-agent-core

Portable, provider-neutral contracts and validation for Knolo Spawn and the
optional deterministic workers that can execute an envelope.

This crate owns the versioned types for graphs, state, nodes, events, packs,
policy, tools, retrieval, checkpoints, replay, HITL, handoffs, redaction, and
the WASM protocol. It does not call a model, open a network connection, or
store credentials.

Knolo Agent, the autonomous agent with coding capabilities, lives in
`@knolo/agent` and is invoked as `knolo-agent`. This crate is the Rust contract
layer for Spawn and the optional deterministic workers.

## Use

From a checkout of this repository:

```bash
cargo test -p knolo-agent-core
```

The crate is part of the workspace version `0.3.0` and uses Rust 1.78 or newer.

See the repository docs:

- [Knolo Spawn](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/docs/spawn.md)
- [Architecture](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/docs/architecture/README.md)
- [Packs](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/docs/packs.md)

## License

Apache-2.0. See the repository [LICENSE](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/LICENSE).
