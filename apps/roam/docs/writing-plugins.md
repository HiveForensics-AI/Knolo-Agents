# Writing a plugin in its own repository

A plugin is a folder with a `plugin.json`, a `plugin.ts` and its facets, in a repository of its own that you install
into a Knolo Agent and may publish on npm. This guide is the path from nothing to a shared plugin; each step names the tool or
command and the doc to read next. A doc is named by its id for the agents' docs tool and by its file in Knolo Roam's
folder: `knolo:plugins` (`docs/plugins.md`), so every pointer works with the docs plugin off. Parts marked "planned" are
designed and not built yet.

## 1. Make it

An agent with Work on This device: `knolo__control__plugins__new({ folder, name, description })`. From a terminal:
`knolo-roam plugin new <folder> --name <name> --description <text> [--title <text>]`. Both write the repository into a new
folder (an existing one is refused, as is one inside a plugin root, step 9) and add it to the running Knolo Agent as a plugin
source; with no Knolo Agent running the command makes it and says to `knolo-roam plugin install <folder>` after a start:

```text
reading-list/
  package.json      type module; @knolo/roam as peer (^ the running version) and dev dependency; the scripts
  plugin.json       name, version 0.1.0, title, description: the manifest (knolo:plugins §1 "The manifest")
  plugin.ts         export const readingListPlugin = plugin("acme.reading-list"): the maker of every name
  messages.ts       the texts people read, in English and German
  contract.ts       the starter kind: a counter (acme.reading-list.counter), its method and two ticks
  server.ts         the counter's server: a value per counter, no store
  web.tsx           its view: the count and a +1
  test/server.test.ts  test/counter-view.test.tsx    a server test (kindServer) and a page test (stand-ins)
  README.md  CHANGELOG.md  tsconfig.json  biome.json  .gitignore
```

The starter is the recipe "I want the smallest plugin: a counter" (`knolo:recipes`, `docs/recipes/rc-counter/`) renamed
for your plugin: rename the kind and grow it from there. It has no agent tool, no Settings part and no worker facet
(step 4).

**Names** (`knolo:names`, `docs/names.md`): dot-separated kebab-case parts starting with a letter (`acme.reading-list`),
yours to make unique; `knolo.` and `knolo.` are Knolo's own and refused. Every name the plugin declares is
`<name>.<short>`. An agent sees a kind's tools as `<kind with . as __ and - as _>__<verb>`: `acme.reading-list.counter`'s
`increment` is `acme__reading_list__counter__increment`. A dash reads as `_` there, so prefer one-word parts; `api()` in
a script lists the real names.

## 2. Install, format, check, test

In the repository's folder:

```sh
npm install --ignore-scripts
npm run format        # Biome writes Knolo Roam's formatting (a long name reflows plugin.ts)
npm run check         # tsc, Biome, knolo-roam plugin check
npm test              # the server tests: node --import @knolo/roam/v1/testing/register --test "test/*.test.ts"
npm run test:page     # the page tests (*.test.tsx) on page stand-ins
```

`tsconfig.json` extends `@knolo/roam/tsconfig.plugin.json` and `biome.json` `@knolo/roam/biome.plugin.json`:
Knolo Roam's own compiler options and rules. Keep them: TypeScript checks another plugin's contract with your options.
Tests resolve Knolo Roam from `node_modules` as anyone who installs it does, without `--conditions=source`.
`--import @knolo/roam/v1/testing/register` strips the types of another plugin's contract installed from npm
(plugins ship as source, and Node strips no file under `node_modules`); ESM only, so the package is `"type":
"module"` (`knolo:testing` "Commands", `docs/testing.md`). `knolo-roam plugin check` reads the files only and says what
breaks the rules of steps 1 and 8, each finding with its fix.

## 3. Change it

Edit, then apply: `knolo__control__plugins__apply({})`, or **Apply** on the Plugins page. A folder source is watched; an
edit is pending until applied. Its dependencies are yours to install: Knolo Roam never runs npm in your folder. After a
change to `package.json` the row says to run `npm install` there, then restart the Knolo Agent. Find the recipe for what you want by its heading in `knolo:recipes` (`docs/recipes.md`),
the shape and its rules in `knolo:plugins` §1, names in `knolo:names`. A whole plugin to compare against: `examples/hello` in
Knolo Roam's folder, the scaffold's output, checked and tested on every change of Knolo Roam.

## 4. Grow it

- An agent tool for your kind: recipe "I want an agent tool for my kind"; `knolo:harness` (`docs/harness.md`).
- A view, its address, the phone and the desktop: recipe "I want a view for my kind, and its piece of the address";
  `knolo:page` (`docs/page.md`).
- An app: recipe "I want an app"; `knolo:apps` (`docs/apps.md`).
- Another look for a part of Knolo Roam's pages (the title bar, the coding rail, a session's tabs) or a part of your own in
  them: `knolo:ui-extension-points` (`docs/ui-extension-points.md`), every token, registry and hook with its import.
- A setting on a thing: recipe "I want a setting on a thing"; on a place's Settings face: "I want my plugin's settings on
  a place's Settings face".
- A workspace kind: recipe "I want a workspace kind".
- One thing of your kind in the Knolo Agent: recipe "I want one thing of my kind in Knolo Agent".

## 5. Configuration and policy in your plugin

The rules in order; the first that fits wins. Every hook below is in a server facet, from `/v1/server`:

```ts
import { ConfigFiles, configFile, defineConfigFile, keepThingsFrom, thingServer } from "@knolo/roam/v1/server";
```

`thingServer`'s `policy.value` ([KNOLO-1844 Policy: values and locks](https://github.com/HiveForensics-AI/Knolo-Agents/issues/KNOLO-1844)),
`defineConfigFile` with `ConfigFiles` and `configFile` ([KNOLO-1840 Config
files](https://github.com/HiveForensics-AI/Knolo-Agents/issues/KNOLO-1840)), `keepThingsFrom` ([KNOLO-1841 Things kept from
files](https://github.com/HiveForensics-AI/Knolo-Agents/issues/KNOLO-1841)) and `thingServer`'s `policy.restrict` ([KNOLO-1845 Policy:
restrictions](https://github.com/HiveForensics-AI/Knolo-Agents/issues/KNOLO-1845); the recipe "I want my kind to be restrictable by an
admin" shows it whole).

| When | Do | Example |
| --- | --- | --- |
| **Default** | Settings live in the app: your kind's own fields, edited on its Settings face. Add nothing. | a poll's question and options: state and methods of `acme.polls.poll` |
| **A seeded switch or default kind** (one per Knolo Agent, `seed`) | Declare the value hook in `thingServer`'s `policy: { value: { fields, file, convert, read, apply } }`, so `knolo.json`'s `kinds.<kind>.value` sets it and an admin's `lock` fixes it; add `lock: { withholds: ["edit"] }` where Edit holds only setters (a lock then withholds Edit). | a Knolo Agent-wide "post to the team channel" switch: `kinds["acme.notify.settings"].value: { "channel": "ops" }` in `knolo.json` |
| **Things people want to declare in a file** (Nix, dotfiles, an admin provisioning machines, a team sharing setup in git) | Your own file through `defineConfigFile` and `configFile(self, file)`: named `<plugin>.json` (`acme.dashboards.json`), every generation reported (`file.report(...)`), parts you don't check shown by presence only; and the `keepThingsFrom(self, file, spec)` keeper, one kept thing per entry, as `mcp.json` and `machines.json` ([KNOLO-1848](https://github.com/HiveForensics-AI/Knolo-Agents/issues/KNOLO-1848)) do. A secret only as a reference, `"$NAME"` or `"!command"`, never its value. | `acme.dashboards.json`: `{ "dashboards": { "ops": { "url": "https://grafana.acme/ops", "token": "!cat /run/agenix/grafana" } } }`, each entry a kept `acme.dashboards.dashboard` thing |
| **A kind that connects somewhere or runs a program** (an admin may want to restrict it) | Declare `policy: { restrict: { runs: { prepared, prepare, runsOf, recover } } }`, so the admin's `allow` / `deny` and `make` bind your kind; a kind implementing a restricted interface (a model provider, a machine) is bound anyway. | a webhook kind: `runsOf` answers `{ kind: "url", url: thing.url }`, so `"acme.hooks.webhook": { "allow": [{ "url": "https://hooks.acme.internal/" }] }` limits where it posts |
| **Keep in the app, never a file or policy** | personal preferences, interactive sign-ins (OAuth, device codes), secrets' values, and data people make | a person's dashboard order; a Grafana OAuth sign-in |

## 6. Tests

What a third party's test may use and which tier proves what: `knolo:testing` "What runs where: the tiers"
(`docs/testing.md`). A kind's server: `kindServer` from `/v1/testing` (the starter's `test/server.test.ts`); its view:
page stand-ins from `/v1/testing/page` (`test/counter-view.test.tsx`); an agent tool: `testHarness`; end to end:
`testServer`. Chord directly and Knolo Roam's shared `test/` helpers are the built-ins' only.

## 7. Data changes after shipping

Once a version ran somewhere, its stored data changes only by a version and a migration, with a test that opens the old
store: `knolo:data` (`docs/data.md`) and the recipe "I want to change a kind after it shipped".

## 8. Share it

- Publish the repository on npm as source: no build, `"type": "module"`, `exports` naming your contracts only
  (`"./contract": "./contract.ts"`), never an `own*.ts` (`knolo:plugins` §1 "Your plugin's API is its contract files").
- `@knolo/roam` stays a peer (`^` the version you tested) and a dev dependency, never in `dependencies`, nor
  React, React DOM, Knolo UI or the other host packages: the running Knolo's are the ones your plugin gets.
- The manifest's `version` equals `package.json`'s; `CHANGELOG.md` gets a `## [<version>]` heading per release (the
  Plugins page shows the newer entries as "What's new").
- Change the npm `name` (a scope, `@acme/reading-list`) before the first publish: it plays no role in Knolo Roam.
- Elsewhere: `knolo-roam plugin install npm:<name>`, or **Add plugin** on the Plugins page. A pinned source
  (`npm:<name>@1.2.0`, a git tag or commit) pins your package only: its dependencies install by their ranges at each
  install (no lockfile goes with it), so pin those exactly where a newer one must not come in.

## 9. Where it lives

`new` makes a source of this Knolo Agent in a folder of its own, outside the plugin roots. A folder you put by hand into
the Knolo's own root `~/.config/knolo/server/<name>/plugins/` or the family root `~/.config/knolo/plugins/` (every Knolo Agent of the
machine loads it; the Knolo's own copy of a name wins) is loaded by Apply, which delivers every pending edit, not only
yours.

## 10. Before Knolo Roam is on npm, and against a checkout

Until `@knolo/roam` is published, `npm install` can't resolve it. Make a local release from a checkout and
scaffold with it; the release's own command writes its version and tarballs:

```sh
# once, in the checkout: every system's knolo-env daemon in packages/env/bin/, from the published knolo-env at the version
# Knolo Roam pins (apps/roam/package.json's "@knolo/env"), which the release refuses to build without
pin=$(node -p 'require("./apps/roam/package.json").dependencies["@knolo/env"]')
(cd /tmp && npm pack "@knolo/env@$pin" && tar -xzf "knolo-env-$pin.tgz")
cp -a /tmp/package/bin/. packages/env/bin/
npm run release:roam:local -- --out ~/knolo-roam-release --skip-test
~/knolo-roam-release/knolo-roam plugin new ~/code/reading-list --name acme.reading-list --description "…" --release ~/knolo-roam-release
```

`--release <release folder>` writes the release's tarballs as the dev dependency and its workspace packages as `overrides`,
so the plugin installs, checks and tests as after a publish. Never link `node_modules` to a checkout or extend a
checkout's `tsconfig.json` by an absolute path: that works on one machine only and tests against sources nobody else
has.

## 11. Where Knolo Roam's code is

The docs say how; the code shows it. Knolo Roam's package folder on the machine (a checkout's `apps/roam`, or
`node_modules/@knolo/roam` in an install) holds the built-in plugins as source in `plugins/` (the model kind is
`plugins/markdown-documents/`) and the API plugins import (`@knolo/roam/v1*`) as source in `src/api/` and
`src/web/`. Chord, Durable and knolo-ai are its dependencies, found from that folder as Node finds them (beside it in an
install's `node_modules`, the workspace's `packages/` in a checkout): their type declarations are each package's
`dist/` (`.d.ts`), and Chord's docs its `docs/` (`plugin-authoring.md`, `design.md`).

You need not look for them: an agent whose session holds Work on This device is told the folders in its prompt, and
the docs tool's list answers them as `root` (`knolo__docs__tools__list({})`: `{ root, plugins, api, web, chord,
chordDocs, durable, ai }`, each a full path).

## 12. Pitfalls

- An owner's sign-in link is single use: open a new one for each browser.
- `knolo.` and `knolo.` names are refused outside Knolo Roam's shipped plugins: a copied built-in needs a name of your own.
- A dashed part reads `_` in tool names (step 1).
- A long name: run `npm run format` before the first `npm run check`.
