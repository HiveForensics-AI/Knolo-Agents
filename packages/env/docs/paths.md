# Where Knolo's tools keep their files

Every Knolo tool (Knolo Roam, knolo-env, the Mac app) puts each kind of file where its platform expects it: Apple's folders on
macOS, the XDG base directories on Linux, `%LOCALAPPDATA%` on Windows; on macOS and Windows the config is in
`~/.config/knolo`, the XDG default. Going against a platform's conventions costs in ways the tools can't control (backups of caches and logs,
cleaners and uninstallers that miss the files, logs missing from Console); handling the differences is code the tools
own.

This table is the one statement of the layout. Knolo Roam (`apps/roam/src/files.ts`) and knolo-env (`daemon/src/paths.rs`,
`src/paths.ts`) implement it, and their tests check them against the shared fixture
[`platform-paths.json`](platform-paths.json). Nothing else hardcodes a path: docs,
scripts and agents ask the tool (`knolo-roam paths`, `knolo-env paths`). Three rows are outside the fixture: the agents' files
(Knolo Roam's prompt and mcp plugins, read on the machine the agents work on), the Mac app's own files (the app) and the
command-line install (Knolo Agents's installer, `apps/roam/docs/install.md`). The uploads are in the fixture, computed by
knolo-env's client alone (`src/paths.ts`, for Knolo Roam's machine kinds); the daemon only reports what places them.

## The layout

A Knolo is one person's Knolo Roam server; `<name>` is its name, `default` unless chosen. A folder named after a Knolo uses the
name exactly (Knolo names are lower case). Only the family folders follow the platform's spelling (`Knolo` in Apple's
folders and in `%LOCALAPPDATA%`, `knolo` in the XDG ones and in `~/.config`); every folder the tools name below them is
lower case on every system (`knolos`, `server`, `env`, `tools`, `uploads`, Windows' `logs` and `cache`, the Mac app's
`runtime`), so a name never depends on the platform and code that builds or recognises a path needs no system's case.

| What | macOS | Linux and Android | Windows |
| --- | --- | --- | --- |
| Config any Knolo tool may read, the config family folder (`plugins/` every Knolo loads) | `~/.config/knolo` | `$XDG_CONFIG_HOME/knolo` | `%USERPROFILE%\.config\knolo` |
| The agents' files (`AGENTS.md`, `mcp.json`, `skills/`, `prompts/`), on every machine the agents work on | `~/.config/knolo` | `~/.config/knolo` | `%USERPROFILE%\.config\knolo` |
| A Knolo's own config (`knolo.json`, `mcp.json`, `plugins/`) | `~/.config/knolo/server/<name>` | `$XDG_CONFIG_HOME/knolo/server/<name>` | `%USERPROFILE%\.config\knolo\server\<name>` |
| The machine's device policy (read only by Knolo's tools; each file also from `<stem>.d/*.json`) | `/Library/Application Support/Knolo/<file>`; for `knolo.json` then the managed preferences `com.knolo.agent`, key `Policy` | `/etc/knolo/<file>` | for `knolo.json` only the registry value `HKLM\SOFTWARE\Policies\Knolo\Policy` (a REG_SZ) |
| A Knolo's data (stores, sign-ins, sockets) | `~/Library/Application Support/Knolo/knolos/<name>` | `$XDG_DATA_HOME/knolo/knolos/<name>` | `%LOCALAPPDATA%\Knolo\knolos\<name>` |
| A Knolo's state (its log, `logs/server.log`) | `~/Library/Logs/Knolo/knolos/<name>` | `$XDG_STATE_HOME/knolo/knolos/<name>` | `%LOCALAPPDATA%\Knolo\logs\knolos\<name>` |
| A Knolo's cache (Node's compile cache) | `~/Library/Caches/Knolo/knolos/<name>` | `$XDG_CACHE_HOME/knolo/knolos/<name>` | `%LOCALAPPDATA%\Knolo\cache\knolos\<name>` |
| knolo-env's data (enrollment, credentials, installed binary) | `~/Library/Application Support/Knolo/env` | `~/.local/share/knolo/env` | `%LOCALAPPDATA%\Knolo\env` |
| knolo-env's state (`agent.log`, `status.json`) | `~/Library/Logs/Knolo/env` | `~/.local/state/knolo/env` | `%LOCALAPPDATA%\Knolo\logs\env` |
| The knolo-env binary deployed over SSH | `~/Library/Application Support/Knolo/tools` | `~/.local/share/knolo/tools` | `%LOCALAPPDATA%\Knolo\tools` |
| The uploads (files the composer attaches, images the agents make), one folder per session, on every machine the agents work on | `~/Library/Application Support/Knolo/uploads/<session>` | `~/.local/share/knolo/uploads/<session>` | `%LOCALAPPDATA%\Knolo\uploads\<session>` |
| The Mac app's own files | `~/Library/Application Support/Knolo/runtime`, `…/backups` | no app | no app yet |
| The command-line install (Node, knolo-env, Knolo Roam's builds) | `~/Library/Application Support/Knolo/install` | `$XDG_DATA_HOME/knolo/install` (none on Android) | none yet |

- **The variables.** On Linux and Android each `XDG_*_HOME` that is an absolute path moves its kind; unset, empty or
  relative, its default is used (`~/.config`, `~/.local/share`, `~/.local/state`, `~/.cache`). On Windows the same
  holds for `LOCALAPPDATA` (default `<home>\AppData\Local`); the config is `.config\knolo` in the home, one tree with
  macOS's and Linux's default, made with its parents in one make. macOS reads no variable: an app started from Finder does not see a shell's
  variables, and the Mac app and `knolo-roam` in Terminal must find one Knolo in one place. Every other POSIX system follows
  Linux.
- **knolo-env reads no `XDG_*` variable.** Its folders are the Linux defaults, whatever the variables say: its commands
  run from login shells, plain `ssh host command`s, cron and service managers, which set the variables differently or
  not at all, and each must find the one enrollment (one shell's install would otherwise enroll the machine again,
  another's uninstall remove nothing). A variable that would move them is named in a warning
  ([agent.md](agent.md)). `%LOCALAPPDATA%` is the same in every process of a Windows user, so it counts.
- **The device policy** is the machine admin's: no variable moves it (a person sets their own variables), and every
  file, link and folder on the way must be root's (macOS: also the `admin` group's) and writable by nobody else. Each
  config file is read from the device policy before the Knolo's own (`knolo.json`, `mcp.json`, `models.json`,
  `keybindings.json`; drop-ins by name after the file). Knolo's tools never write there or into a Knolo's config.
- **The home** is the user's home folder (`HOME`; on Windows the profile folder), and every path derives from it: a
  test that sets `HOME` moves them all.
- **One folder.** `knolo-roam --dir <path>` keeps all of a Knolo's kinds in that folder (its log in `logs/`, its cache in
  `cache/`), `knolo-env --state <dir>` all of knolo-env's.
- **A Knolo's plugin sources** live in its data: `plugin-sources/` (one link per source, a plugin root) and
  `plugin-copies/` (the fetched copies, outside every root), both private; `knolo-roam paths` names them `sources` and
  `copies`.
- **Config folders by reach.** What a person writes lives in the config family folder. What every Knolo reads is at
  its top (`plugins/`); the agents' files are in `~/.config/knolo`, the family folder's default place (below); what one
  tool reads alone is in that tool's folder: a Knolo's own in `server/<name>`, knolo-env's in `env` (planned: it reads no
  config). `server` holds the Knolos' folders alone. A Knolo reads its own folder, then the family folder. Folders of entries
  combine, an entry of one name taken from the most specific folder that has it, as a whole file is: every Knolo loads
  the plugins of both plugin roots, of two with one name its own (the other is shadowed: listed apart, no problem;
  Chord's roots in a stack). `knolo.json` is read from the Knolo's own folder only (and the device policy's, above); a key at
  several levels would take the most specific `knolo.json`, whole (planned, with the first such key). `--dir` reads no
  shared folder. The config holds no data and no secret: it is the part a person may keep in a dotfiles repository.
- **The agents' files** are read through the environment of the machine the agents work on (on another machine,
  knolo-env's daemon there), always in `~/.config/knolo` in its home (`%USERPROFILE%\.config\knolo` on Windows): the home is
  what every login shell, `ssh` command and service manager agrees on, as for knolo-env's own folders. Where
  `XDG_CONFIG_HOME` names another folder than `~/.config`, a Linux machine's Knolo reads its own config and its plugins
  there and its agents' files in `~/.config/knolo`.
- **The Knolos of a machine** are the folders with a Knolo's name in the Knolos' data folder (`…/Knolo/knolos`, `…/knolo/knolos`). The
  vault's key folders (`.<name>.secrets-key-*`) lie beside a Knolo's data folder there.
- **The `knolos`, `server` and `env` levels** keep each tool's folders apart under the family folder: a Knolo may be named
  `env` or `tools`.
- **knolo-env deployed over SSH** to another machine goes where that machine's system puts it: knolo-env's probe reports
  the remote system, its home and (Windows) `LOCALAPPDATA`, and the column of that system applies. The binary is `knolo-env-<content hash>` (`.exe` on Windows) in the Tools folder.
- **The uploads** are written by Knolo Roam through the environment of the machine the agents work on, so they follow
  knolo-env's rule: no `XDG_*` variable moves them, and on Windows `LOCALAPPDATA` comes from that machine (its daemon's
  `hello`, [protocol.md](protocol.md)). They belong to no one Knolo: a session's id names its folder (a start screen's
  files, its workspace's id), and every Knolo working on the machine shares the uploads folder.
- **The console host** a Windows daemon runs terminals with (`conpty.dll` and `OpenConsole.exe`, embedded in the
  daemon) is written on first use to `conpty-<content hash>` in the Tools folder, the daemon's own or a deployed one's.
- **Not in the layout yet:** the coding agent's `~/.knolo-agent/agent`.
- On macOS everything but the settings, logs and caches is one tree, `~/Library/Application Support/Knolo/`. Time
  Machine skips `~/Library/Logs` and `~/Library/Caches`.

## Short links for long socket paths

A Knolo's server and its supervisor are reached through socket files in its data folder (`server.sock`,
`supervisor.sock`). A socket's path may be at most 103 bytes on macOS and 108 on Linux, and Application Support paths
are long. When a socket path is longer, Knolo Roam binds and connects through a short link: a symbolic link to the data
folder, named by the first 16 hex digits of the SHA-256 of the data folder's real path, in a folder `knolo` of

- macOS: the per-user temporary folder (`getconf DARWIN_USER_TEMP_DIR`, private to the user, emptied at boot, its
  daily cleanup never removes links);
- Linux and Android: `$XDG_RUNTIME_DIR` when it is an absolute path; without it a too long path is refused.

The socket file stays in the data folder and stays the lock; the link holds no state, and any process of the user
remakes it. A program that can bind or connect with a longer address (the Mac app's `CommandChannel`) uses the socket
path itself.

## Moving from the old layout

The old places were `~/.knolo/p4/<name>` (a Knolo, every kind in one folder), `~/.knolo/env` (knolo-env) and `~/.knolo/p4/uploads` (the
uploads, not moved: a transcript's mention of an older upload names its old path, which stays readable there). A Knolo of
the old layout is moved by hand (Knolo Roam's README). A machine enrolled with knolo-env in `~/.knolo/env` keeps it
([agent.md](agent.md)). The knolo-env binaries under `~/.knolo/mobile/tools` on remote machines are left; a deploy puts the
next one in the Tools folder. The agents' files in `~/.knolo/p4` (`AGENTS.md`, `mcp.json`, `skills/`, `prompts/`) move by
hand to `~/.config/knolo` on each machine, and a Knolo's config on Windows from `%APPDATA%\Knolo` to `%USERPROFILE%\.config\knolo`,
every Knolo stopped.

The names below the family folders were Title Case on macOS and Windows before (`Knolos`, `Env`, `Tools`, `Runtime`, and on
Windows `Knolo\Logs` and `Knolo\Cache`); they are lower case now on every system. macOS's and Windows' file systems ignore
case by default, so the existing folders are found under their new names and nothing moves; their names on disk keep the
old case until removed. Only a case-sensitive volume (APFS or a Windows folder made so) needs them renamed by hand,
every Knolo stopped.
