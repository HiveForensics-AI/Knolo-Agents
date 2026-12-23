# knolo-agent

Native scheduler, policy enforcement, pack loading, and host-effect boundaries
for Knolo Spawn workers.

This crate is the Rust Spawn runtime. Knolo Agent, the autonomous agent with
coding capabilities, is also invoked as `knolo-agent` and ships as `@knolo/agent`.

The host supplies node execution, event emission, clocks, checkpoint storage,
and tool implementations. Credentials stay on the host. A missing pack grant
denies the effect before it runs.

## Use

From a checkout of this repository:

```bash
cargo test -p knolo-agent
cargo run -p knolo-agent --example pack_e2e
cargo run -p knolo-agent --example complete
```

`pack_e2e` loads a native pack fixture, proves an allowed and denied tool call,
and checks deterministic control-plane replay.

The crate is part of the workspace version `0.3.0` and uses Rust 1.78 or newer.

See the repository docs:

- [Knolo Spawn](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/docs/spawn.md)
- [Policy](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/docs/policy-enforcement.md)
- [Tools](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/docs/tools.md)
- [Checkpoints](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/docs/checkpoints.md)

## License

Apache-2.0. See the repository [LICENSE](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/LICENSE).
