# Quickstart

Knolo Agent runs in your terminal and works with files on your machine. To use it, you need access to a model through a supported provider. This can be a subscription, an API key, or a local model.

For native Windows setup, read [Windows Setup](windows.md). For Android, read [Termux Setup](termux.md).

## 1. Install Knolo Agent

Install Knolo Agent from npm. This requires Node.js 22.19 or newer and does not pin transitive dependencies:

```bash
npm install -g --ignore-scripts @knolo/agent
```

Knolo Agent does not require dependency lifecycle scripts for a normal npm installation.

With Nix on macOS or Linux, install the `knolo-agent` package from this repository's flake. Nix builds Knolo Agent from source:

```bash
nix profile add github:HiveForensics-AI/Knolo-Agents
```

Older Nix versions use `nix profile install` instead. Update with `nix profile upgrade knolo-agent`. To pin a release, use a tag such as `github:HiveForensics-AI/Knolo-Agents/v1.0.0` when that tag exists.

Verify the installation:

```bash
knolo-agent --version
```

## 2. Start Knolo Agent

Change to the folder you want Knolo Agent to work with, then start it:

```bash
cd /path/to/folder
knolo-agent
```

The working folder helps Knolo Agent discover relevant files, instructions, and configuration. Knolo Agent also uses it to group saved sessions.

<p align="center"><img src="images/interactive-mode.png" alt="Knolo Agent running in a terminal with a conversation, input editor, and status footer" width="750"></p>

The interface shows your conversation, an editor for prompts and commands, and a footer with the current folder, model, and session status. See [Use Knolo Agent in the terminal](usage.md) to learn how to add files, run commands, direct ongoing work, and manage results.

## 3. Choose a model

A **model** generates Knolo's responses. A **provider** is the service or account Knolo Agent uses to access that model.

In Knolo Agent, run:

```text
/login
```

Choose a provider, then follow the prompts to use a subscription or store an API key. Run `/model` afterward if you want to select a different available model.

See [Choose a model and provider](models.md) for supported providers, environment-variable authentication, local models, and custom endpoints.

## 4. Give Knolo Agent a task

Knolo Agent shows each file read, search, command, and edit it performs. It does not ask before every tool call.

Enter a task that matches your work, for example:

```text
Summarize @meeting-notes.md and save the action items to action-items.md.
```

```text
Explain how this repository is structured and how to run its checks.
```

```text
Compare @previous.csv with @current.csv and summarize the important changes.
```

Type `@` in the editor to search for a file instead of entering its full path. When Knolo Agent finishes, review its response and any changed files. Use version control or backups for important work. For untrusted or unattended work, use a container or another sandbox. See [Security](security.md).

## Continue later

Knolo Agent saves sessions automatically. Exit Knolo Agent, then resume the most recent session for the same working folder with:

```bash
knolo-agent --continue
```

Use `/resume` to choose another saved session. See [Continue or branch a session](sessions.md) for session naming, branching, compaction, export, and sharing.

## Next steps

- [Use Knolo Agent interactively](usage.md) to learn input, commands, shortcuts, and queued messages.
- [Add instructions](configuration.md#context-files) that Knolo Agent should follow whenever it works in a folder.
- [Choose a model and provider](models.md).

### Choose how to customize Knolo Agent

Start with the least powerful mechanism that meets your need:

| Need | Start with |
|---|---|
| Give Knolo Agent persistent instructions for a folder | [`AGENTS.md`](configuration.md#context-files) |
| Reuse a prompt from the `/` menu | [Prompt template](prompt-templates.md) |
| Add task-specific instructions and supporting files | [Skill](skills.md) |
| Add executable tools, commands, or event handlers | [Extension](extensions.md) |
| Build a custom terminal component | [Terminal UI](tui.md) |
| Connect an unsupported model service | [Custom provider](custom-provider.md) |
| Install or distribute several resources | [Knolo Agent package](packages.md) |

## Uninstall Knolo Agent

If you installed Knolo Agent with npm, run:

```bash
npm uninstall -g @knolo/agent
```

If you installed Knolo Agent with Nix, run:

```bash
nix profile remove knolo-agent
```

None of these methods removes configuration, credentials, sessions, or installed Knolo Agent packages from `~/.knolo-agent/agent/`.
