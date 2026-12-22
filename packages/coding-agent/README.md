<p align="center">
  <a href="https://discord.com/invite/3cU7Bz4UPx"><img alt="Discord" src="https://img.shields.io/badge/discord-community-5865F2?style=flat-square&logo=discord&logoColor=white" /></a>
  <a href="https://www.npmjs.com/package/@knolo/agent"><img alt="npm" src="https://img.shields.io/npm/v/@knolo/agent?style=flat-square&logo=npm&logoColor=white" /></a>
</p>

> New issues and PRs from new contributors are closed automatically. Maintainers review closed submissions daily. See [CONTRIBUTING.md](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/CONTRIBUTING.md).

# Knolo Agent

Knolo Agent is a minimal, extensible agent harness that you can make your own.

Adapt Knolo Agent to your workflows, not the other way around. Customize Knolo Agent with [extensions](docs/extensions.md), [skills](docs/skills.md), [prompt templates](docs/prompt-templates.md), and [themes](docs/themes.md). Bundle them as [Knolo Agent packages](docs/packages.md) and share via npm or git.

Knolo Agent ships with powerful defaults but skips features like sub-agents and plan mode. Ask Knolo Agent to build what you want, or install a package that does it your way.

Use Knolo Agent [interactively](docs/usage.md), automate it in [print or JSON mode](docs/cli.md), control it over [RPC](docs/rpc.md), or build apps with the [Knolo Agent TypeScript SDK](docs/sdk.md). The [OpenClaw adapter](../../examples/adapters/openclaw/README.md) is one parent that calls Knolo Spawn.

## Getting started

Install the command-line interface with npm. This requires Node.js 22.19 or newer and does not pin transitive dependencies:

```bash
npm install -g --ignore-scripts @knolo/agent
```

Knolo Agent does not require dependency lifecycle scripts for a normal npm installation.

On macOS and Linux, Nix users can install the `knolo` package from this repository's flake:

```bash
nix profile add github:HiveForensics-AI/Knolo-Agents
```

See the [quickstart](docs/quickstart.md#1-install-knolo-agent) for updating a Nix install.

Start Knolo Agent in the directory where you want it to work:

```bash
cd /path/to/project
knolo
```

For a built-in AI provider, run `/login` inside Knolo Agent to connect a subscription or API key. Then give Knolo Agent a task.

See the [documentation](docs/index.md) for full setup and usage instructions.

## Share your OSS coding agent sessions

If you use Knolo Agent for open source work, please share your coding agent sessions.

Public OSS session data helps improve models, prompts, tools, and evaluations using real development workflows.

## Development

Clone the repository, install its dependencies, and run Knolo Agent from source:

```bash
git clone https://github.com/HiveForensics-AI/Knolo-Agents
cd Knolo-Agents
pnpm install --frozen-lockfile
```

This workspace uses pnpm 9.15.0. `knolo-test.sh` at the repository root can be called from any directory and preserves the caller's working directory.

Before submitting changes, from the repository root, run:

```bash
pnpm run check
pnpm test
```

Read [CONTRIBUTING.md](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/CONTRIBUTING.md) before opening an issue or pull request. It defines the contribution gate, issue quality bar, and required checks. Read [AGENTS.md](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/AGENTS.md) for repository-specific implementation, testing, dependency, and release rules.

## License

Apache-2.0

### Google AI Ultra plan sign-in

Google AI Ultra plan sign-in stays disabled until a Knolo-owned Google OAuth client exists. Set `KNOLO_GOOGLE_AI_ULTRA_CLIENT_ID` and `KNOLO_GOOGLE_AI_ULTRA_CLIENT_SECRET` to enable it. `@knolo/ai` ships no client; see [OAuth Providers](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/packages/ai/README.md#oauth-providers) in its README.
