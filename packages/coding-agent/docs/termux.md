# Run Knolo Agent on Android with Termux

Knolo Agent runs on Android through [Termux](https://termux.dev/), a terminal emulator and Linux environment. Text input, file tools, and shell commands are supported. Knolo Agent can copy and paste text through the Android clipboard with Termux:API. Clipboard image paste is not supported.

## Before you begin

Install Termux from [GitHub or F-Droid](https://github.com/termux/termux-app#installation). Do not use the deprecated Google Play build.

[Termux:API](https://github.com/termux/termux-api#installation) is optional. Install it only when you want Knolo Agent to copy or paste Android clipboard text, or when shell commands need Android device APIs.

## Install Knolo Agent

1. Update Termux packages:

   ```bash
   pkg update && pkg upgrade
   ```

2. Install Node.js and Git:

   ```bash
   pkg install nodejs git
   ```

3. Install Knolo Agent:

   ```bash
   npm install -g --ignore-scripts @knolo/agent
   ```

4. Verify the installation:

   ```bash
   knolo-agent --version
   ```

5. Open the folder you want to work in and start Knolo Agent:

   ```bash
   cd /path/to/working-folder
   knolo-agent
   ```

Continue with the main [Quickstart](quickstart.md#3-choose-a-model) to connect a model and run your first task.

## Access Android shared storage

Termux cannot access shared Android storage until you grant permission. Run this once:

```bash
termux-setup-storage
```

After approval, Android shared storage is available under `/storage/emulated/0` and through the links Termux creates under `~/storage/`.

Only grant this permission when Knolo Agent should be able to access those files. Commands and tools running in Termux use the same storage permissions as the Termux process.

## Use clipboard commands

Knolo Agent uses `termux-clipboard-set` to copy text and `termux-clipboard-get` for its clipboard-paste shortcut. Shell commands can use both commands directly. Install the Termux:API app and its command-line package:

```bash
pkg install termux-api
```

Verify the integration:

```bash
printf 'Knolo Agent clipboard test' | termux-clipboard-set
termux-clipboard-get
```

The second command should print `Knolo Agent clipboard test`.

The Termux clipboard API supports text only. Knolo's clipboard-paste shortcut inserts that text into the editor but cannot attach clipboard images.

## Add Termux-specific instructions

Knolo Agent detects that it is running in Termux, but it cannot infer how you want it to interact with Android. Add only the environment details relevant to your work to `~/.knolo-agent/agent/AGENTS.md`:

````markdown
# Termux environment

- Knolo Agent runs in Termux on Android.
- Shared Android storage is under `/storage/emulated/0`.
- Open URLs with `termux-open-url "https://example.com"`.
- Open files with `termux-open <path>`.
- Do not access shared storage unless the task requires it.
````

Run `/reload` after changing the file during an active session.

## Troubleshooting

### Clipboard integration fails

Confirm that you installed both components:

1. The Termux:API Android app from the same source as Termux
2. The `termux-api` command-line package

Then run the clipboard verification commands above outside Knolo Agent. If they fail there, fix the Termux:API installation before retrying Knolo's copy command.

### Shared storage reports permission denied

Run `termux-setup-storage`, approve the Android permission request, and retry the path under `~/storage/` or `/storage/emulated/0`.

### Knolo Agent is not found after installation

Open a new Termux shell and run:

```bash
npm prefix -g
command -v knolo-agent
```

Confirm that the global npm binary directory is on `PATH`, then reinstall Knolo Agent if the package is missing.
