# Developing Knolo Roam in Knolo Roam

Knolo Roam is built fastest from inside Knolo Roam: a Knolo Agent runs from your checkout, a session of that Knolo Agent works in the same
checkout, and its agent changes the code of the Knolo it runs in. You say what you want; the agent edits; an apply puts a
plugin change live in seconds, a restart puts a base change live; you look at the result on the page and ask for the
next change.

```text
you ──► session (in the dev Knolo Agent, working in ~/knolo) ──► edits apps/roam/plugins/markdown-documents/document-view.tsx
                                                 ──► apply: server, workers and pages reload the markdown-documents plugin
you ◄── the page shows the change (tables kept; the session's run goes on)
```

## Setup, once

Node 26.15.1 or newer, a checkout of the knolo repository, its dependencies and builds (the root build: Durable imports
knolo-ai's built files; the knolo-env daemon: This device's tools and Files run through it, testing.md "Commands"):

```sh
git clone git@github.com:HiveForensics-AI/Knolo-Agents.git ~/knolo && cd ~/knolo
npm ci --ignore-scripts && npm run hydrate:model-data && npm run build
(cd packages/env && npm run build:daemon)     # cargo; or KNOLO_ROAM_KNOLO_ENV_DAEMONS=<a released knolo-env's bin/>
```

Start a Knolo Agent of its own (`--knolo dev`) from the checkout's source, under its supervisor; `knolo-roam-dev paths --knolo dev` says
where its files are (its config in `~/.config/knolo/server/dev`; on macOS its data in
`~/Library/Application Support/Knolo Agent/knolos/dev`, on Linux in `~/.local/share/knolo/knolos/dev`):

```sh
alias knolo-roam-dev='node --conditions=source --disable-warning=ExperimentalWarning ~/knolo/apps/roam/src/bin.ts'
knolo-roam-dev start --knolo dev        # prints its port and an owner link; plain `knolo-roam-dev --knolo dev` is the same
```

`start` runs the server in the background under Knolo Roam's supervisor (`src/supervisor.ts`): the Restart button and the
agent's restart need it. `knolo-roam-dev server --knolo dev` runs it in the foreground instead, where a restart only stops it.
`knolo-roam-dev --knolo dev` again prints a fresh owner link; `knolo-roam-dev status --knolo dev` says what runs; the log is
`knolo-roam-dev paths --knolo dev`'s `log` (`~/Library/Logs/Knolo Agent/knolos/dev/logs/server.log` on macOS,
`~/.local/state/knolo/knolos/dev/logs/server.log` on Linux). Plugins of your own go in `~/.config/knolo/server/dev/plugins/`
(the Knolo's plugin root, one folder or repository each, [plugins.md](plugins.md) §1); those in
`~/.config/knolo/plugins/` every Knolo Agent loads, the Knolo's own winning a name they share (the shared copy is listed shadowed).
A new plugin starts with its `plugin.json` (name, version, title, description) and a `README.md`: a folder without a
manifest, or with a name under `knolo` or `knolo`, is refused, listed on the Plugins page with why and never built
([writing-plugins.md](writing-plugins.md) has the layout).

The config folder is yours: Knolo Roam writes no file there and never changes a mode (a folder home-manager made,
read-only, is fine). The one thing it makes is a missing owner plugin root, 0700, when the folder holding it is yours
and writable; else that root counts as empty. A folder or file there others (or a group other than your private one) may
write to is refused with the `chmod` that fixes it. The port a Knolo Agent picked is in its data folder (`port.json`);
`knolo.json`'s `port` declares one. A device policy that doesn't read refuses the start, and `knolo-roam start` says the file
and why. A plugin that gets in the way turns off without a restart: `knolo-roam plugin off <name>` (`knolo-roam plugin on`
brings it back, `knolo-roam plugin list` shows each one's state); an agent with Work on This device does the same from a
script (`knolo__control__plugins__switch({ plugins: [name], on: false })`, `knolo__control__plugins__list({})`). When the
server won't start because of one, list it in the Knolo's `knolo.json` (`~/.config/knolo/server/<name>/knolo.json`): `{ "plugins": {
"off": ["acme.broken"] } }`, read at the start and live after it (`knolo-roam config` says what each entry did). A plugin
in a repository of its own, outside the checkout, follows [writing-plugins.md](writing-plugins.md): `knolo-roam plugin new`
writes it and adds it as a source of the Knolo Agent, and against a checkout it depends on a local release (`npm run
release:roam:local`, then `--release <release folder>`), never on the checkout's files. After a version bump, a pin change or
an edit of `docs/recipes/rc-counter`, `npm run examples:write` regenerates `examples/hello`, the scaffold's output
(`test/plugin-scaffold.test.ts` fails while it differs).

Open the owner link, then make the place the agent works in: in the coding app, **+ New** → **Project**, its Folder
**This device** and `~/knolo`. Its sessions work in the checkout with the coding tools (read, write, edit, bash), and
the repository's `AGENTS.md` files reach their prompt. Give the project **Instructions** (on its Settings face, **+ New
here** → Instructions) so every session knows the loop, written out in full (the agent's shell has no alias):

```text
You work on Knolo Roam in its checkout ~/knolo; the Knolo you run in is served from it (--knolo dev).
After editing plugin files, apply them from a script: await tools.knolo__control__plugins__apply({})
  (or in your shell: node --conditions=source --disable-warning=ExperimentalWarning apps/roam/src/bin.ts apply --knolo dev).
If the apply says "restart needed", check (cd apps/roam && npm run check), then restart from a script:
  await tools.knolo__control__plugins__restart({}); your run goes on after it. Never knolo-roam restart from your shell.
  A restart is refused while the checkout isn't installed or built (after a pull or checkout): run what it says
  (npm ci --ignore-scripts, npm run build at the repository's root), then restart again.
Commit small, by explicit paths (docs/process.md).
```

## The loop

1. **Ask for a change.** The agent edits files in the checkout. The owner's Plugins chip in the bar says what changed
   since the last apply ("1 plugin changed", "Restart needed").
2. **Apply a plugin change.** One of:
   - the agent runs `knolo-roam apply` in its shell (the command above): it prints a line per step and host, each ending
     `reloaded`, `stopped` or `failed: <plugins>` with the failure's `file:line:column: text` under it, and
     `restart needed: <files>` for base files;
   - the owner's **Apply** on the Plugins page (the chip opens it);
   - the agent's tool `knolo__control__plugins__apply({})`, behind code mode, answering `{ kind: "applied", plugins,
     record }`: the plugins it changed and the same record, its text `knolo-roam apply`'s lines (an error result, the
     record still its value, when something failed); for a session whose agents hold Work on This device, the power
     `knolo-roam apply` has from a shell there. The apply reloads the agent's own worker too; its call goes on. One limit:
     an apply that reloads the control plugin's own server code (`plugins/control/*.ts`) can lose its answer when its
     rollout outlasts the old object's drain (5 s); the tool then answers `{ kind: "replaced" }`, no failure: a rollout
     that already started continues (an apply still queued behind it is cancelled), so check the Plugins page for the
     latest record and pending changes, and apply again if something is still changed.

   The server, every running worker and the pages reload the changed plugins; running calls finish on the old code;
   tables stay. A plugin whose new code fails keeps its old code: the failure shows on the Plugins page and in the
   apply's lines, and nothing else is hurt. Fix and apply again. The apply only publishes the pages' new scripts: the
   pages load them after it answered, so a web facet that builds but throws in the page (`failed to load in a page:
   …`) shows on the Plugins page and in the server's log as soon as the owner's page reports it, and in the next
   apply's `web` line. While a file of the page's base changed (`/v1`, `src/web/`: restart needed), an apply publishes
   no page scripts: its `web` line fails with `base code changed: restart first` and those files, the page plugins stay
   changed, and the first apply after the restart publishes them (scripts built against the new `/v1` would fail on the
   page's old base).
3. **Restart for a base change.** The base is what the server's, the workers' and the page's bases read: `src/` (the
   `/v1*` entry points and the things layer among it) and Chord, never a plugin's file (a built-in's contract is
   bundled into the plugins that import it) ([base.md](base.md), "Apply and restart"). An apply changes none of it and
   says `restart needed`, naming the files; the Plugins page shows Restart needed. First check what a restart will
   run (`cd apps/roam && npm run check`, the base's tests the change touches: a type error or a throw at start is a Knolo Agent
   that doesn't come back).
   Then:
   - the owner's **Restart** on the Plugins page (shown only on a supervised server), or
   - the agent's tool `knolo__control__plugins__restart({})` (Work on This device, as the apply), refused on a server no
     supervisor runs. Its call answers after the restart: once the server took it, the call waits for its worker's
     end (the server's close stops it; at most 2 minutes, else it fails saying the server did not restart), runs again
     on the next worker, sees a newer server and answers `{ restarted: true }` without asking again; the run goes on
     from there.

   Both first check that the server would start on the checkout as it is: its packages installed as
   `package-lock.json` says, no built file its bases load older than its source, its code loading. If not, the
   restart is refused, the server keeps running, and the answer says each problem and what to run (`npm ci
   --ignore-scripts`, `npm run build` at the repository's root); `knolo-roam restart` refuses the same way.

   The server closes and its supervisor starts it again at once on the new base; open pages come back on it (a page
   whose base changed reloads); the session's worker comes back and the agent's run goes on through Durable (a read
   cut off runs again, a write cut off answers `interrupted`).
   Not `knolo-roam restart` from the agent's own shell: it stops the server, and with it the worker running the command, so
   nothing may be left to start the server again. `knolo-roam restart` is for a terminal outside the Knolo Agent.
4. **Check and commit.** `npm run check` in `apps/roam`, the tests of what changed ([testing.md](testing.md)); then a
   small commit (below).

Changing stored data bumps its version ([data.md](data.md)) here too: the dev Knolo's data is the old store the next
apply or restart opens, so it tries the migration on real rows. To start over with no data (its sessions go with it):
`knolo-roam-dev stop --knolo dev`, move its data directory (`knolo-roam-dev paths --knolo dev`'s `data`) aside to `dev.old` beside
it, then `knolo-roam-dev start --knolo dev`.

## Two ways to sit

| | The session lives in | A broken base |
| --- | --- | --- |
| **Inside** (above) | the dev Knolo Agent it changes | takes down the session that would fix it: the way out below |
| **Beside** | a stable Knolo Agent, its session working in `~/knolo` and driving the dev Knolo Agent with the checkout's command (`apply --knolo dev`, `restart --knolo dev`) | leaves the session running: it reads the log and fixes the base |

Inside is the quickest loop for plugin and page work. For work on the base, sit beside: a stable Knolo Agent runs from code the
edits don't touch, a release (`npm run release:roam:local -- --out ~/knolo-roam-stable --force` at the repository root, then
`~/knolo-roam-stable/knolo-roam --knolo stable`) or another worktree at a commit that works, never the dev checkout. From the
stable Knolo's session `knolo-roam-dev restart --knolo dev` is safe: it restarts another Knolo Agent.

## When the base breaks

What the supervisor does (`src/supervisor.ts`) decides what you see:

- **The server fails before it listens** (a syntax error, a throw in a start step) at the supervisor's first start:
  the supervisor gives up and ends. The page says offline (the service worker keeps it) and stays so; `knolo-roam-dev
  status --knolo dev` says nothing runs.
- **It fails before it listens after a restart** (an earlier start served): the supervisor starts it again after 1,
  2, 4, 8 and 16 s (`the server died before it served (exit 1); starting it again in 1000 ms (1 of 5)`), then gives
  up and ends. A start that comes up after such tries says so: `knolo-roam-dev status --knolo dev`'s `failed starts` row, and
  the agent's restart answer.
- **It crashes after it listened:** the supervisor starts it again after 1 s, doubling per crash in a row up to 30 s
  (a minute up resets it). The log shows `the server exited with <code>; starting it again in <ms> ms`.

The way out, from a terminal on the machine, or from a session in a stable Knolo Agent working in `~/knolo`:

```sh
cd ~/knolo
tail -n 50 ~/Library/Logs/Knolo Agent/knolos/dev/logs/server.log   # the error, the supervisor's lines (Linux: ~/.local/state/…)
git status --short && git diff --stat        # which edit broke it
# set the broken edit aside, kept (its files only), or undo the commit that broke it:
git diff -- apps/roam/src/server.ts > /tmp/base-edit.patch && git restore -- apps/roam/src/server.ts
git revert --no-edit <commit>
knolo-roam-dev status --knolo dev
knolo-roam-dev stop --knolo dev                     # ends a crash loop, the supervisor with it
knolo-roam-dev start --knolo dev
```

`git restore` takes back every edit of the files it names, also another session's: look at the diff first, and name
only the files of the broken edit (a person alone in the checkout may `git stash` instead; agents never do, root
`AGENTS.md` "Git"). The command loads the base too, so a base broken at import breaks `knolo-roam-dev` itself until the
edit is set aside; another install's command reaches the same Knolo Agent meanwhile, over its sockets (`~/knolo-roam-stable/knolo-roam
status --knolo dev`). Once the server runs, the session resumes where it was; give its agent the patch back (`git apply
/tmp/base-edit.patch`) with the log's error, and restart again once its check and tests pass.

When the plugin that fills the page's root (the chrome's web facet) fails to build or throws in the browser, the page
shows a notice instead of a blank page: `knolo-roam-dev status --knolo dev` and the server's log say what failed; fix it,
apply, then reload.

## What to commit when

- **A plugin or page change:** once it applies clean, looks right on the page and its tests pass. Commit it then, small
  ([process.md](process.md) "Land"); push once the checks the change needs passed.
- **A base change:** once the dev Knolo Agent restarted on it clean and its tests pass. Never push a base change that hasn't
  run.
- **Never leave a broken change in the checkout over a restart.** Set it aside first (above).
- **Pulling** (`git pull --rebase`) changes the running Knolo Agent too: apply for plugin changes, restart when it says restart
  needed; stored data migrates as each store opens. A pull that changed the lockfile or a package's sources needs `npm
  ci --ignore-scripts` and `npm run build` before the restart, which refuses until then. When the applied control
  plugin needs a newer base than the one running ("the server runs an older base than its control plugin"), it
  refuses its restart: restart once with `knolo-roam-dev restart --knolo dev` from a terminal (it checks first).
- **By explicit paths:** other sessions of the same Knolo Agent may be editing the checkout.

## Several people and agents

- One dev Knolo Agent per checkout. Sessions sharing a checkout stay off each other's files, and each commits only its own.
- Work that would collide gets a worktree of its own with a Knolo Agent of its own: `git worktree add ../knolo-<topic> origin/main`,
  set up as above (`npm ci`, the builds), `start --knolo <topic>` from its `apps/roam/src/bin.ts`; stop the Knolo and remove
  the worktree by its path once the work landed.
