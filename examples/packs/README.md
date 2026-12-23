# Scenario packs

These packs are reviewable authority for one small scenario each. A pack is not
executable code. Compilation intersects pack grants with host policy. Missing
grants deny by default. Credentials and implementation details never belong in a
pack.

See [Packs](../../docs/packs.md) for the declaration format and load path.

| File | Pack id | Grant |
| --- | --- | --- |
| [`basic.knolo`](basic.knolo) | `examples.basic` | `state.read`, `state.write` |
| [`retrieval.knolo`](retrieval.knolo) | `examples.retrieval` | `retrieval.query` |
| [`tools.knolo`](tools.knolo) | `examples.tools` | `tools.invoke` |
| [`wasm.knolo`](wasm.knolo) | `examples.wasm` | `wasm.execute` |
| [`cortex.knolo`](cortex.knolo) | `examples.cortex` | `cortex.context` |
| [`claims.knolo`](claims.knolo) | `examples.claims` | `claims.commit` |
| [`hitl.knolo`](hitl.knolo) | `examples.hitl` | `hitl.resume` |
| [`checkpoint.knolo`](checkpoint.knolo) | `examples.checkpoint` | `checkpoint.write` |
| [`replay.knolo`](replay.knolo) | `examples.replay` | `replay.mocked` |
| [`handoff.knolo`](handoff.knolo) | `examples.handoff` | `handoff.delegate` |
| [`agent-e2e.knolo.json`](agent-e2e.knolo.json) | `examples.agent-e2e` | JSON companion manifest for the research-agent fixture |

The native `.knolo` files share the same budget shape: 4 steps, 1 call, 10 units,
1000 ms, and 100 cost micros.

Run the real-pack proof with:

```bash
cargo run -p knolo-agent --example pack_e2e
```

## License

Apache-2.0. See the repository [LICENSE](../../LICENSE).
