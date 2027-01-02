# The `@knolo/core` boundary

Knolo Agents depends on, but is separate from, `@knolo/core`. The optional peer
is `@knolo/core` `^6.2.8`. Knolo Agent records runs with unpublished
`@knolo/runlog@0.1.0` built from knolo-core staging
`e8eefcfacabadbc831226b7ed7f9139a5d1486f9`. That package is prepared locally; its
source is not copied into this repository. Packed `@knolo/agent` artifacts omit
the unpublished dependency and ship the built writer with the SDK. That peer may provide Cortex query/context, ClaimGraph
read/commit, Knowledge Image mount/query, and VQF-1 reconstruction. Agents accept
those capabilities through narrow interfaces and read compressed images only by
calling Core `mount` / `verify`; this repository does not encode VQF. It does not
contain Core source, storage, credentials, transitive runtime, or release process.
Consumers install a compatible core version themselves; Rust hosts implement the
corresponding traits without pretending the external package is bundled.

Knolo Core's published CLI is `@knolo/cli`, command `knolo`, with project files
such as `knolo.config.json` and Core code-image files under `.knolo`. Knolo Agent
is invoked as `knolo-agent` and stores user configuration in `.knolo-agent`.
The two products do not share a command name or a project config directory.
