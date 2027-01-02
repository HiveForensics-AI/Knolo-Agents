# Knolo Agents contributor guide

Knolo Agents is a Rust and TypeScript workspace. Runtime contracts for Spawn
belong in Rust and `@knolo/agents`. The autonomous agent harness and its libraries
live in the `@knolo/*` harness packages. Knolo Roam lives in `apps/roam`, and
p2 lives in `apps/p2`. Keep the repository explicit and independently usable.

## Workspace conventions

- Rust crates live under `crates/` and are members of the root Cargo workspace.
- TypeScript packages live under `packages/` and `apps/`, managed with pnpm.
- Shared schemas and deterministic examples belong in `contracts/` and
  `examples/`; architecture decisions belong in `docs/architecture/`.
- Treat `@knolo/core` as a dependency boundary. Do not copy or vendor its
  implementation into this repository.
- `@knolo/agents` remains the Spawn runtime. `@knolo/spawn` is the type
  skeleton only.
- Private vendored packages `@knolo/ui`, `@knolo/icons`, `@knolo/markdown`,
  `@knolo/fonts`, `@knolo/code-themes`, `@knolo/design-tokens`, `@knolo/images`,
  and `@knolo/sandbox` ship published `dist/` in this repository. Guest images
  are release assets, not git files. Do not recover or rewrite their TypeScript
  sources here.
- Prefer explicit configuration and validation over hidden behavior.
- The coding-agent CLI is `knolo-agent`. User config lives in `.knolo-agent`.

## Development commands

Use the committed pnpm lockfile and the package manager declared in the root
`package.json`. Node 22.19+ is required; Knolo Roam needs Node 26.15.1+.

```bash
cargo fmt --all --check
cargo check --workspace
cargo test --workspace
node scripts/prepare-staging-runlog.mjs
pnpm install --frozen-lockfile
pnpm run check
pnpm test
pnpm --filter @knolo/agents check
pnpm --filter @knolo/agents test
pnpm --filter @knolo/spawn check
pnpm --filter @knolo/agent build
pnpm --filter @knolo/roam check
npm --prefix apps/p2 run check
```

p2 keeps TypeScript 5.9.3 for `npm run check`. The p2 sandbox launcher tarball
is generated from `@knolo/sandbox` with `npm --prefix apps/p2 run pack:sandbox`.

All Rust functions and public TypeScript APIs should have clear types. Add
focused tests for behavior changes, keep fixtures deterministic, and avoid
network access in unit tests.

## Change discipline

Preserve public API compatibility unless a change is intentional and documented.
Keep generated output, local secrets, editor state, and build artifacts
untracked. Update schemas and fixtures together when a contract changes.
