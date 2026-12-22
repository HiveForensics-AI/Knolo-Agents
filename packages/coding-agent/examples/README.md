# Examples

Example code for the Knolo Agent SDK, process integration, and extensions.

## CLI integration

[`rpc-client.ts`](rpc-client.ts) uses the typed `RpcClient` to run Knolo Agent in a child process, stream events, and wait for the run to settle.

[`rpc-extension-ui.ts`](rpc-extension-ui.ts) is a small terminal client that handles RPC extension dialogs. Pair it with [`extensions/rpc-demo.ts`](extensions/rpc-demo.ts).

Build the coding-agent package before running these from a repository checkout:

```bash
node --experimental-strip-types examples/rpc-client.ts "Explain this repository"
node --experimental-strip-types examples/rpc-extension-ui.ts
```

## Directories

### [sdk/](sdk/)
Programmatic usage via `createAgentSession()`. Shows how to customize models, prompts, tools, extensions, session management, run limits, interrupted-turn recovery, and managed subagents.

### [extensions/](extensions/)
Example extensions demonstrating:
- Lifecycle event handlers (tool interception, safety gates, context modifications)
- Custom tools (todo lists, questions, subagents, output truncation)
- Commands and keyboard shortcuts
- Custom UI (footers, headers, editors, overlays)
- Git integration (checkpoints, auto-commit)
- System prompt modifications and custom compaction
- External integrations (SSH, file watchers, system theme sync)
- Custom providers (Anthropic with custom streaming, GitLab Duo)

## Documentation

- [SDK Examples](sdk/README.md)
- [CLI Integration](../docs/cli-integration.md)
- [Extensions Documentation](../docs/extensions.md)
- [Skills Documentation](../docs/skills.md)

## License

Apache-2.0. See the repository [LICENSE](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/LICENSE).
