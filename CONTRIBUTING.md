# Contributing

**By submitting a pull request, patch, or other contribution, you agree to
the [Contributor License Agreement](CLA.md).** Agreement is automatic on
submission. There is no separate signing step. If you contribute as an
individual, the Individual CLA applies. If you contribute on behalf of a
corporation or other legal entity, or if that entity owns rights in your
work, the Corporate CLA applies.

Use a current Rust toolchain, Node 22.19+, and pnpm 9.15. Knolo Roam needs Node
26.15.1+. Run the commands in `AGENTS.md`, including `pnpm run check`,
`pnpm test`, Roam check, and p2 `npm run check`. Add typed, deterministic tests
and update contracts with fixtures. Keep Spawn runtime behavior in Rust and
`@knolo/agents`. Keep the coding-agent CLI in `@knolo/agent`. The private
vendored `@knolo/ui` family ships published `dist/` in this repository. Do not
vendor `@knolo/core`, commit generated harness build output, introduce networked
unit tests, or broaden pack authority. Changes need review from CODEOWNERS;
security reports follow `SECURITY.md`.

## Licensing

Knolo-owned crates, packages, apps, and documentation are Apache-2.0. Font
files in `@knolo/fonts` stay OFL-1.1. Third-party notices keep their own
licenses. Attribution for the project and for bundled third-party code is in
[NOTICE](NOTICE).

Unless you conspicuously mark a submission as "Not a Contribution", a pull
request, patch, or other contribution is submitted under the Apache License
2.0 and under the [Contributor License Agreement](CLA.md). The CLA is a
licence to Hive Forensics AI Inc. and its successors and assigns. It is not
a copyright assignment.

## AI assistance

If you used an AI coding assistant, model, or similar tool to produce any
part of a contribution, say so in the pull request. Name the tool and
describe which parts of the change it produced. You remain responsible for
the contribution, including its licence, originality, and fitness for
review.

## Third-party code

Do not submit code, fonts, binaries, documentation, or other material that
you do not have the right to contribute. If a change includes third-party
material, identify the source, the copyright holder, and the licence, keep
the required notices, and place the material only where its licence allows.
Do not copy third-party code into this repository unless that licence is
compatible with Apache-2.0 and the notices are preserved.
