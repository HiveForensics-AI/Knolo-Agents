# Contributing

Use a current Rust toolchain, Node 22.19+, and pnpm 9.15. Knolo Roam needs Node
26.15.1+. Run the commands in `AGENTS.md`, including `pnpm run check`,
`pnpm test`, Roam check, and p2 `npm run check`. Add typed, deterministic tests
and update contracts with fixtures. Keep Spawn runtime behavior in Rust and
`@knolo/agents`. Keep the coding-agent CLI in `@knolo/agent`. The private
vendored `@knolo/ui` family ships published `dist/` in this repository. Do not
vendor `@knolo/core`, commit generated harness build output, introduce networked
unit tests, or broaden pack authority. Changes need review from CODEOWNERS;
security reports follow `SECURITY.md`. Knolo-owned crates, packages, apps, and
documentation are Apache-2.0. Font files in `@knolo/fonts` stay OFL-1.1.
Third-party notices keep their own licenses.
