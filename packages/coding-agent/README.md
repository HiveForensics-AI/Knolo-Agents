<p align="center">
  <a href="https://www.npmjs.com/package/@knolo/agent"><img alt="npm" src="https://img.shields.io/npm/v/@knolo/agent?style=flat-square&logo=npm&logoColor=white" /></a>
</p>

> New issues and PRs from new contributors are closed automatically. Maintainers review closed submissions daily. See [CONTRIBUTING.md](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/CONTRIBUTING.md).

# Knolo Agent

Knolo Agent is an autonomous agent invoked as `knolo-agent`. It takes a goal,
uses tools, and works through multi-step tasks. Coding is one capability: it
can inspect files, run commands, and edit content from a working folder.
Configuration lives in `.knolo-agent`. The package is `@knolo/agent`, built on
the `@knolo/agent-core` harness. `@knolo/agents` is the Spawn runtime, not this
CLI.

Adapt Knolo Agent to your workflows with [extensions](docs/extensions.md),
[skills](docs/skills.md), [prompt templates](docs/prompt-templates.md), and
[themes](docs/themes.md). Bundle them as [Knolo Agent packages](docs/packages.md)
and share them through npm or git.

The default session is a single agent. Optional [plan mode](examples/extensions/plan-mode/)
and the [legacy subagent example](examples/extensions/subagent/) stay available
as extensions. Opt-in managed read-only scouts and reviewers stay off unless
`--subagents` or a global setting enables them. A project file cannot enable
managed work, and `--no-subagents` denies it even when a global setting is on.
See [CLI](docs/cli.md), [settings](docs/settings.md), and [SDK](docs/sdk.md).

Use Knolo Agent [interactively](docs/usage.md), automate it in
[print or JSON mode](docs/cli.md), control it over [RPC](docs/rpc.md), or build
apps with the [Knolo Agent TypeScript SDK](docs/sdk.md). Optional
[run limits](docs/settings.md#sessions-and-context) stay unrestricted unless
configured. Interrupted-turn recovery writes stay off unless a global setting
or the host enables them.

## Getting started

Install the command-line interface with npm. This requires Node.js 22.19 or newer and does not pin transitive dependencies:

```bash
npm install -g --ignore-scripts @knolo/agent
```

Knolo Agent does not require dependency lifecycle scripts for a normal npm installation.

On macOS and Linux, Nix users can install the `knolo-agent` package from this repository's flake:

```bash
nix profile add github:HiveForensics-AI/Knolo-Agents
```

See the [quickstart](docs/quickstart.md#1-install-knolo-agent) for updating a Nix install.

Start Knolo Agent in the directory where you want it to work:

```bash
cd /path/to/project
knolo-agent
```

For a built-in AI provider, run `/login` inside Knolo Agent to connect a subscription or API key. Then give Knolo Agent a task.

See the [documentation](docs/index.md) for full setup and usage instructions.

## Documentation

Full setup and usage live in [docs/index.md](docs/index.md). Project-local
settings, extensions, skills, and packages load after
[project trust](docs/security.md#understand-project-trust) is granted. Review
[Security](docs/security.md) before using untrusted files, repositories, or
unattended automation. Session files and resume behavior are in
[sessions](docs/sessions.md). Runnable SDK, RPC, and extension examples are in
[examples/](examples/).

## Development

Clone the repository, install its dependencies, and run Knolo Agent from source:

```bash
git clone https://github.com/HiveForensics-AI/Knolo-Agents
cd Knolo-Agents
node scripts/prepare-staging-runlog.mjs
pnpm install --frozen-lockfile
```

This workspace uses pnpm 9.15.0. `knolo-test.sh` at the repository root can be called from any directory and preserves the caller's working directory.

Before submitting changes, from the repository root, run:

```bash
pnpm run check
pnpm test
```

Read [CONTRIBUTING.md](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/CONTRIBUTING.md) before opening an issue or pull request. It defines the contribution gate, issue quality bar, and required checks. Read [AGENTS.md](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/AGENTS.md) for repository-specific implementation, testing, dependency, and release rules.

### Google AI Ultra plan sign-in

Google AI Ultra plan sign-in stays disabled until a Knolo-owned Google OAuth client exists. Set `KNOLO_GOOGLE_AI_ULTRA_CLIENT_ID` and `KNOLO_GOOGLE_AI_ULTRA_CLIENT_SECRET` to enable it. `@knolo/ai` ships no client; see [OAuth Providers](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/packages/ai/README.md#oauth-providers) in its README.

## License

Apache-2.0. See [LICENSE](LICENSE).
