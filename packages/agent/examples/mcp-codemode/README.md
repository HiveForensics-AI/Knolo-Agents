# MCP and codemode example

This example builds an `@knolo/agent-core` session whose tools come from a
stdio MCP server. The model can call those tools directly or batch them in one
`@knolo/codemode` script.

The example needs a provider key and a command that starts an MCP server:

```bash
ANTHROPIC_API_KEY=... node --experimental-strip-types packages/agent/examples/mcp-codemode/main.ts \
  npx -y @modelcontextprotocol/server-filesystem .
```

`main.ts` connects the MCP client, converts the server tools, and adds the
codemode tool. `tools.ts` holds the MCP and codemode adapters.

See [`packages/mcp/README.md`](../../../mcp/README.md) and
[`packages/codemode/README.md`](../../../codemode/README.md).

## License

Apache-2.0. See the repository [LICENSE](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/LICENSE).
