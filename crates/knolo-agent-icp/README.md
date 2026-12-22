# knolo-agent-icp

Internet Computer canister host for the Knolo Spawn control plane.

This crate embeds the native scheduler and ICP host effects. It is a different
`wasm32-unknown-unknown` product from `knolo-agent-wasm`, which is only the
browser JSON protocol adapter.

The canister is workspace-only (`publish = false`).

## Build

```bash
cargo build -p knolo-agent-icp --target wasm32-unknown-unknown --release
# or
bash scripts/icp/build.sh
```

The local dfx example is
[examples/icp-agent-canister](https://github.com/HiveForensics-AI/Knolo-Agents/tree/main/examples/icp-agent-canister).

See:

- [ADR-001](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/docs/architecture/adr-001-icp-agent-runtime.md)
- [Constraints matrix](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/docs/architecture/icp-constraints-matrix.md)
- [Security checklist](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/docs/architecture/icp-security-checklist.md)

## License

Apache-2.0. See the repository [LICENSE](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/LICENSE).
