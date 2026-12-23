# knolo-agent-wasm

WASM-safe JSON protocol adapter for Knolo Spawn contracts.

This crate is a thin embeddable adapter. It is not a full host: filesystem,
network, clocks, tools, and durable stores stay with the caller. Selecting the
WASM engine without an adapter is an error. Engines never fall back to another
engine.

This crate is workspace-only and is not published.

## Build

```bash
cargo check -p knolo-agent-wasm --target wasm32-unknown-unknown
```

See [WASM notes](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/docs/wasm.md).

## License

Apache-2.0. See the repository [LICENSE](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/LICENSE).
