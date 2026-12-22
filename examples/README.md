# Examples

Knolo Agent examples live with the coding-agent package:
[`packages/coding-agent/examples/`](../packages/coding-agent/examples/).
Start with the [Knolo Agent quickstart](../packages/coding-agent/docs/quickstart.md).

## Knolo Agent

Build the coding-agent package before running TypeScript examples from a
checkout:

```bash
pnpm --filter @knolo/agent build
cd packages/coding-agent
node --experimental-strip-types examples/rpc-client.ts "Explain this repository"
node --experimental-strip-types examples/sdk/01-minimal.ts
node --experimental-strip-types examples/sdk/15-run-limits.ts
node --experimental-strip-types examples/sdk/16-interrupted-turn.ts
node --experimental-strip-types examples/sdk/17-managed-subagents.ts
```

| Path | What it shows |
| --- | --- |
| [`packages/coding-agent/examples/sdk/`](../packages/coding-agent/examples/sdk/) | In-process SDK sessions, including run limits, interrupted-turn recovery, and managed subagents |
| [`packages/coding-agent/examples/rpc-client.ts`](../packages/coding-agent/examples/rpc-client.ts) | Drive Knolo Agent over RPC from a child process |
| [`packages/coding-agent/examples/rpc-extension-ui.ts`](../packages/coding-agent/examples/rpc-extension-ui.ts) | Custom terminal client for RPC extension dialogs |
| [`packages/coding-agent/examples/extensions/`](../packages/coding-agent/examples/extensions/) | Extensions, including plan mode and the legacy subagent example |
| [`packages/agent/examples/mcp-codemode/`](../packages/agent/examples/mcp-codemode/) | `@knolo/agent-core` with MCP tools and a codemode script |

## Knolo Spawn

`adapters/` holds Spawn parent fixtures. A host issues an envelope, answers from
the brief, and closes a receipt. The recorded fixtures do not call the network.

```bash
pnpm --filter @knolo/agents build
node examples/adapters/grok-build/run.mjs
node examples/adapters/grok/run.mjs
node examples/adapters/openclaw/run.mjs
node examples/adapters/icp/run.mjs
```

[`typescript/complete.ts`](typescript/complete.ts) is a walkthrough of an optional
deterministic worker: a typed graph, a policy-gated tool boundary, native
retrieval evidence, injected Cortex context, an approved ClaimGraph proposal, a
narrowed multi-agent handoff, HITL validation, checkpoint/event resume concepts,
and deterministic replay. See [`typescript/README.md`](typescript/README.md).
The runnable Rust examples live in `crates/knolo-agent/examples/`. Select the
WASM engine explicitly as documented in `docs/wasm.md`; it never falls back to
TypeScript. Every `.knolo` pack grants only the capability, namespace, call
count, and budget used by its named scenario. See [`packs/README.md`](packs/README.md).
For the complete real-pack path, run `cargo run -p knolo-agent --example pack_e2e`;
it loads the packaged native fixture, proves an allowed and denied tool call, and
compares deterministic control-plane replay.

```bash
cargo run -p knolo-agent --example pack_e2e
cargo run -p knolo-agent --example complete
```

## License

Apache-2.0. See the repository [LICENSE](../LICENSE).
