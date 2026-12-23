# Knolo Agents

Knolo Agents is an autonomous agent harness. An agent takes a goal, uses tools,
keeps state, and works through multi-step tasks. Coding is one capability of
that agent: it can inspect files, run commands, and edit content from a working
folder. The same harness also covers research, writing, data work, and other
tool-using tasks.

`@knolo/agent-core` is the reusable harness: the loop, tools, events, and state.
`@knolo/agent` is Knolo Agent, the autonomous agent built on that harness. It
adds sessions, working-folder tools, the SDK, and the `knolo-agent` CLI.
`@knolo/ai` supplies the model providers. Knolo Roam hosts one Knolo Agent per
person. Knolo Spawn is the contract a parent agent uses to delegate one bounded
task.

Configuration lives in `.knolo-agent`. The default session is a single agent.
Managed read-only subagents stay off unless `--subagents` or a global setting
enables them.

Knolo Roam needs Node.js 26.15.1 or newer.

Knolo Spawn is how a parent agent delegates one bounded task. The parent keeps
its model, its tools, and its credentials. Knolo issues an inert envelope —
task, narrowed authority, pinned skills and knowledge, budget, return contract —
and closes the worker's output into a receipt. A passing receipt means the
declared checks passed. It does not mean the answer is true.

The Spawn runtime lives in `@knolo/agents`. `@knolo/spawn` publishes the
envelope, receipt, and pack types. Graphs, the native scheduler, WASM, and the
ICP canister remain optional workers that can execute an envelope. Provider
SDKs, storage backends, and `@knolo/core` implementations stay outside this
workspace.

| Artifact | Role | Published |
| --- | --- | --- |
| `@knolo/agent-core` | Autonomous agent harness: loop, tools, events, and state | npm (`1.10.0`); this tree `1.11.0` |
| `@knolo/agent` / `knolo-agent` | Knolo Agent: sessions, tools, SDK, and CLI, with coding capabilities | npm (`1.10.0`); this tree `1.11.0` |
| `@knolo/ai` | Model providers for the harness and Knolo Agent | npm (`1.10.0`); this tree `1.11.0` |
| `@knolo/roam` | Knolo Roam server, command `knolo-roam` | npm (`1.10.0`); this tree `1.11.0` |
| `@knolo/spawn` | Spawn envelope, receipt, and pack types | npm (`0.1.0`) |
| `@knolo/agents` | Spawn TypeScript builders, engines, ICP client | npm (`0.4.0`) |
| `knolo-agent-core` | Spawn portable contracts and validation | crates.io (`0.3.0`) |
| `knolo-agent` | Native scheduler, policy, packs, host effects | crates.io (`0.3.0`) |
| `knolo-agent-wasm` | Browser/JSON WASM protocol adapter | workspace-only |
| `knolo-agent-icp` | Internet Computer canister host | workspace-only |
| `@knolo/ui`, `@knolo/icons`, `@knolo/markdown`, `@knolo/fonts`, `@knolo/code-themes`, `@knolo/design-tokens`, `@knolo/images` | Interface packages for Knolo Roam and Knolo p2 | npm |
| `@knolo/sandbox` | Micro-VM sandbox | npm |

npm currently serves harness **1.10.0**. This tree prepares **1.11.0**.
`@knolo/agent` is the Knolo Agent CLI. `@knolo/agents` is the Spawn runtime.
They are different packages. The npm harness is `@knolo/agent-core`. The crate
`knolo-agent-core` is the Spawn contract library. APIs may evolve before 1.0.
Artifacts version independently. `knolo-agent-wasm` and `knolo-agent-icp` stay
unpublished.

---

## Table of contents

1. [How the packages fit](#how-the-packages-fit)
2. [Upgrade from 1.10.0](#upgrade-from-1100)
3. [Knolo Agent](#knolo-agent)
4. [Quickstart](#quickstart)
5. [Knolo Roam](#knolo-roam)
6. [Knolo Spawn](#knolo-spawn)
7. [Why it is different](#why-it-is-different)
8. [Architecture](#architecture)
9. [Core concepts](#core-concepts)
10. [Agents in depth](#agents-in-depth)
11. [Packs and least authority](#packs-and-least-authority)
12. [Policy, tools, and host effects](#policy-tools-and-host-effects)
13. [Checkpoints, resume, and HITL](#checkpoints-resume-and-hitl)
14. [Replay](#replay)
15. [Retrieval, Cortex, and ClaimGraph](#retrieval-cortex-and-claimgraph)
16. [Multi-agent handoffs](#multi-agent-handoffs)
17. [TypeScript SDK (`@knolo/agents`)](#typescript-sdk-knoloagents)
18. [Rust crates](#rust-crates)
19. [WASM and ICP](#wasm-and-icp)
20. [Examples](#examples)
21. [Repository layout](#repository-layout)
22. [Development](#development)
23. [Security and compatibility](#security-and-compatibility)
24. [Documentation index](#documentation-index)
25. [Status and limitations](#status-and-limitations)
26. [License](#license)

---

## How the packages fit

```
@knolo/ai                 model providers
        │
        ▼
@knolo/agent-core         autonomous agent harness: loop, tools, events, state
        │
        ▼
@knolo/agent              Knolo Agent: sessions, tools, SDK, and CLI
                          coding is one capability of that agent
        │
        ▼
@knolo/roam               one Knolo Agent per person
```

`@knolo/agent` depends on `@knolo/agent-core` and builds its session with
`new Agent()` from that harness. Managed child agents do the same. Programs
that already import `@knolo/agent-core` keep using the harness directly.
Programs that embed Knolo Agent keep using `createAgentSession()` from
`@knolo/agent`.

`@knolo/agents` and crate `knolo-agent-core` are the Spawn stack. They do not
replace the agent harness.

## Upgrade from 1.10.0

Existing 1.10.0 programs can move to 1.11.0 after that version is published.
Bump the lockstep harness packages together: `@knolo/ai`, `@knolo/agent-core`,
`@knolo/agent`, and the other 1.10.0 libraries they already use. Session files
stay version 3. New run limits, interrupted-turn recovery writes, and managed
subagents stay off unless a host or global setting enables them.

Always-on behavior that can affect an existing program:

- `EventStream.result()` rejects with `EventStreamMissingResultError` when a
  stream ends with no result, instead of hanging.
- `Agent.prompt()` and `Agent.continue()` reject when a subscriber throws.
- Request `User-Agent` values now end in `knolo-agent-core` or `knolo-agent`.

`session.completeGoal()` and `session.canCompleteManagedWork()` are async.
Those methods belong to opt-in managed mode. `@knolo/agents` stays `0.4.0`,
`@knolo/spawn` stays `0.1.0`, and the crates stay `0.3.0`.

Until 1.11.0 is on npm, keep installing the current 1.10.0 packages. See
[packages/coding-agent/docs/sdk.md](packages/coding-agent/docs/sdk.md) and
[docs/compatibility.md](docs/compatibility.md).

---

## Knolo Agent

Install the CLI, change to the folder you want it to work in, and start a
session:

```bash
npm install -g --ignore-scripts @knolo/agent
cd /path/to/project
knolo-agent
```

Knolo Agent needs Node.js 22.19 or newer. User configuration lives in `.knolo-agent`.
The package is `@knolo/agent`. That package is Knolo Agent on top of the
`@knolo/agent-core` harness. Coding is one capability: files, commands, and
edits from the working folder. `@knolo/agents` is the Spawn runtime, not the
CLI.

Use Knolo Agent interactively, in print or JSON mode, over RPC, or through the
TypeScript SDK. Sessions persist, compact when context grows, and resume later.
Optional run limits stay unrestricted unless configured. Interrupted-turn
recovery writes stay off unless a global setting or the host enables them.
See the [Knolo Agent docs](packages/coding-agent/docs/index.md) and
[quickstart](packages/coding-agent/docs/quickstart.md).

## Quickstart

### Knolo Agent

```bash
npm install -g --ignore-scripts @knolo/agent
knolo-agent --version
```

From a checkout of this repository:

```bash
pnpm install --frozen-lockfile
pnpm run check
pnpm test
```

Nix users can install with `nix profile add github:HiveForensics-AI/Knolo-Agents`.

### Prerequisites for Spawn and the Rust crates

- **Rust** 1.78 or newer
- **Node** 22.19 or newer
- **pnpm** 9.15 (via Corepack)
- Optional ICP: `wasm32-unknown-unknown` target, dfx 0.20.x

### Rust

```bash
cargo test --workspace
cargo run -p knolo-agent --example pack_e2e
cargo run -p knolo-agent --example complete
```

`pack_e2e` loads a native pack fixture, proves an allowed and denied tool call,
and checks deterministic control-plane replay.

### Spawn

```bash
corepack enable
pnpm install --frozen-lockfile
pnpm --filter @knolo/agents build
pnpm --filter @knolo/agents test
```

The Spawn tests issue an envelope, answer from a recorded parent turn, and close
the receipt. They do not call the network.

### TypeScript

```bash
pnpm --filter @knolo/agents check
pnpm --filter @knolo/agents test
```

### ICP (local)

```bash
rustup target add wasm32-unknown-unknown
bash scripts/icp/build.sh
bash scripts/icp/deploy-local.sh
bash scripts/icp/load-definition.sh
# handoff smoke:
cd examples/icp-agent-canister && bash scripts/run-handoff.sh
```

---

## Knolo Roam

Knolo Roam is one Knolo Agent per person: a server on your machine, a worker per
session, and the command `knolo-roam`. It needs Node.js 26.15.1 or newer.

```bash
knolo-roam
```

The server starts in the background and prints its port. `knolo-roam paths`
shows where that Knolo keeps config, data, state, and cache. See
[apps/roam/README.md](apps/roam/README.md).

---

## Knolo Spawn

```ts
import { closeSpawn, issueSpawn } from "@knolo/agents";

const issued = await issueSpawn({
  parent: { version: 1, id: "parent", level: "L1" },
  task,
  authority, // parent ceiling: capabilities, tools, namespaces, maxSteps, maxCostMicros
  pack,      // pack ceiling; the issued authority is the intersection
  evidence,
  skills,
});

// The parent, or any worker it chooses, runs issued.context.
// Knolo does not call the model.
const receipt = await closeSpawn(issued.envelope, workerOutput, { toolCalls });
```

The same two steps are MCP tools on `knoloMcpBridge()`: `knolo.spawn` and
`knolo.close`. Parent adapters under [`examples/adapters/`](examples/adapters/)
show a host issuing a spawn and closing the receipt.

Claim limits, the envelope fields, and the receipt rule are in
[docs/spawn.md](docs/spawn.md).

## Why it is different

Knolo Agents is an autonomous agent harness. `@knolo/agent-core` owns the agent
loop. `@knolo/agent` owns the session, tools, and CLI, and it can use any
configured model provider. Coding is one capability of that agent. Knolo Roam
hosts that agent as a per-person server. Knolo Spawn is the separate
parent-delegation contract. Compared with LangChain-style frameworks, more of
the Spawn execution contract lives in **explicit data structures** and less in
dynamically assembled application code:

- Knolo Agent keeps sessions and tools on top of the `@knolo/agent-core`
  harness.
- Graph transitions, state schemas, budgets, and effect boundaries are
  **validated before run**.
- `.knolo` packs are **least-authority policy inputs**, not executable code.
- Tools, retrieval, Cortex, ClaimGraph, clocks, and storage are **injected by
  the host**, not discovered implicitly.
- Rust owns the **authoritative Spawn runtime** and deterministic event model.
- TypeScript provides ergonomic graph construction and a **deliberately limited**
  portable engine, with **no silent fallback** between engines.

This fits autonomous multi-step work, including coding, governed workflows,
durable automation, replayable control planes, and applications that must
inspect or constrain agent authority. Knolo Agent uses a model provider and
leaves vector stores, job queues, and application data layers to the host.

---

## Architecture

```
┌──────────────────────────────────────────────────────────────────┐
│  @knolo/agent-core                                               │
│  harness: loop · tools · events · state                          │
└────────────────────────────┬─────────────────────────────────────┘
                             │ Knolo Agent
┌────────────────────────────▼─────────────────────────────────────┐
│  Knolo Agent (`@knolo/agent`, `knolo-agent`)                     │
│  session · tools · coding capabilities · model provider          │
└────────────────────────────┬─────────────────────────────────────┘
                             │ optional parent delegation
┌────────────────────────────▼─────────────────────────────────────┐
│  Knolo Spawn                                                     │
│  envelope · narrowed authority · context hash · receipt          │
└───────────────┬──────────────────────────────┬───────────────────┘
                │ optional worker              │ knowledge
┌───────────────▼──────────────┐  ┌────────────▼───────────────────┐
│  graph · Rust scheduler      │  │  host effects · @knolo/core    │
│  WASM · ICP canister         │  │  credentials stay on the host  │
└──────────────────────────────┘  └────────────────────────────────┘
```

| Layer | Responsibility |
| --- | --- |
| `@knolo/agent-core` | Autonomous agent harness: loop, tools, events, state, optional run limits. |
| `@knolo/ai` | Model providers used by the harness and Knolo Agent. |
| `knolo-agent` / `@knolo/agent` | Knolo Agent and CLI: session, tools, coding capabilities, compaction, and resume. |
| `knolo-agent-core` | Spawn portable contracts, including spawn envelopes and receipts, graph/state validation, policy types, events, replay, checkpoints, pack declarations, handoffs, HITL. |
| `knolo-agent` crate | Native Rust scheduler, host effect boundaries, policy enforcement, pack loading, Cortex/ClaimGraph injection, durable runtime integrations. |
| `knolo-agent-wasm` | Small versioned JSON/WASM protocol adapter for embedding portable contracts. Not a full host. |
| `knolo-agent-icp` | ICP canister host for the control plane (Phases 0–4: deterministic runtime, host effects, stable structures, handoff, DX). |
| `@knolo/agents` | `issueSpawn` / `closeSpawn`, MCP `knolo.spawn` and `knolo.close`, typed builders, deterministic state/routing/suspension engine, explicit WASM integration, ICP client. |
| `@knolo/core` | Separate peer dependency owned by the consumer; can provide Cortex and ClaimGraph implementations. **Never vendored here.** |

The repository does not vendor `@knolo/core`, credentials, retrieval storage, or
provider SDKs. See [docs/architecture/README.md](docs/architecture/README.md) and
[docs/core-boundary.md](docs/core-boundary.md).

### Trust boundaries

1. **Untrusted** — graph definitions and pack bytes supplied by authors.
2. **Trusted compiler** — pack → immutable `CompiledPolicyV1`.
3. **Host-owned effects** — tool implementations, network, LLM, storage.
4. **External core** — `@knolo/core` (Cortex / ClaimGraph), if injected.
5. **Durable stores** — checkpoints and event logs (must write atomically).

---

## Core concepts

These Spawn concepts describe optional workers. The agent harness uses a
different vocabulary: `@knolo/agent-core` runs the agent loop, and
`@knolo/agent` owns the Knolo Agent session.

| Concept | What it is |
| --- | --- |
| **Harness** | `@knolo/agent-core`: the reusable autonomous agent loop, tools, events, and state. |
| **Knolo Agent** | `@knolo/agent`: sessions, tools, SDK, and the `knolo-agent` CLI. Coding is one capability. |
| **Spawn agent** | A compiled graph + state schema + (optional) pack authority, bound to an engine or host runtime. |
| **Graph** | Versioned nodes, transitions, entry, cycles, and execution limits. |
| **Node** | A unit of work with declared reads/writes and an outcome (`continue`, `route`, `suspend`, `terminate`, `fail`). |
| **State schema** | Typed JSON paths (`String`, `Number`, `Bool`, `Array`, `Object`, `Null`) validated on every snapshot. |
| **State transaction** | A node reads an immutable snapshot and returns a patch against its revision; failures do not partially commit. |
| **Pack (`.knolo`)** | Reviewable authority: capabilities, namespaces, tools, budgets. Not executable code. |
| **Policy** | Compiled grants + budget ledger; every effect is checked before execution. |
| **Event** | Ordered, versioned control-plane record (start, route, suspend, tool call, terminate, …). |
| **Checkpoint** | Durable snapshot bound to graph/pack/policy/implementation/contract hashes. |
| **Handoff** | Multi-agent envelope that projects state and **narrows** authority to a child graph. |
| **HITL** | Human-in-the-loop suspension with expiry, resume schema, and opaque token. |

---

## Agents in depth

A Spawn worker is a **validated control-plane program**:

1. **Define** a state schema and nodes (handlers or host-side executors).
2. **Wire** transitions (routes) from non-terminal nodes to successors.
3. **Declare** an entry node and at least one terminal node.
4. **Optionally bind** a pack that must grant every capability the graph needs.
5. **Compile** → content hash used for resume and replay compatibility.
6. **Load** into an engine (`typescript` | `wasm`) or native/ICP host.
7. **Run** from initial state; the scheduler steps nodes, applies patches, emits
   events, and checkpoints before external suspension.

### Node outcomes

Every node returns one of:

| Outcome | Meaning |
| --- | --- |
| `continue` | Apply optional patch; follow the default / continue edge. |
| `route` | Apply optional patch; follow a named transition route. |
| `suspend` | Pause for HITL, host effect, or step-slice; checkpoint first. |
| `terminate` | End the run with a result (and optional final patch). |
| `fail` | Error; may be marked retryable under runtime policy. |

### State transactions

A node sees a **read-only snapshot** at a known revision. It may only write paths
declared on the node. The runtime rejects:

- stale base revisions
- undeclared read/write paths
- type mismatches against the schema
- partial commits when an effect fails

Successful reduction increments the revision once and records provenance
(execution id, node id, event sequence). See
[docs/architecture/state-transactions.md](docs/architecture/state-transactions.md).

### Graph validation

Compilation rejects (among other issues):

- unsupported contract versions
- duplicate or malformed identifiers
- missing entry or terminal nodes
- unreachable nodes
- unknown transition endpoints / duplicate routes
- invalid read/write paths
- non-positive limits

See [docs/architecture/graph-validation.md](docs/architecture/graph-validation.md).

### Execution limits

Graphs carry `ExecutionLimitsV1`:

- `max_steps`
- `max_tokens`
- `max_cost_micros`
- `timeout_ms`

Native packs may also declare `budget.max_steps` / `budget.max_cost_micros`.
Those fields are validated today; full shared ownership with pack policy is
still evolving (see [FUTURE.md](FUTURE.md)). Tool-level resource budgets are
enforced separately via the pack budget ledger.

### What each engine can do

| Capability | TypeScript engine | WASM adapter | Native `knolo-agent` | ICP canister |
| --- | --- | --- | --- | --- |
| State + routing | yes | via host | yes | yes |
| Suspension | yes | via host | yes | yes |
| Tool calls / budgets | host / Rust | host | yes | pack-gated |
| Retrieval | host inject | host | host inject | knowledge or mock |
| LLM | no (host) | host | host | ic-llm |
| Durable checkpoints | host | host | filesystem / inject | stable structures |
| Multi-agent handoff | helpers | — | types + policy | accept/forward |
| Deterministic event replay | control-plane | — | full modes | event log |

Selecting `engine: "wasm"` without an adapter is an error. Engines **never**
silently fall back to another engine.

---

## Packs and least authority

A pack is an **authority declaration**. It grants capabilities, namespaces,
tools (with argument constraints), bindings, and hard resource budgets. The
runtime compiles grants into immutable policy and **denies unauthorized effects
before execution**. Missing grants deny by default.

Example native pack (`examples/packs/basic.knolo`):

```yaml
version: 1
id: examples.basic
authority:
  capabilities: [state.read, state.write]
  namespaces: [examples.basic]
budget:
  max_steps: 4
  max_calls: 1
  max_units: 10
  max_duration_ms: 1000
  max_cost_micros: 100
```

### Loading packs (Rust)

| API | Purpose |
| --- | --- |
| `load_native_pack` / `load_native_pack_file` | Load native `.knolo` authority from bytes or path. |
| `load_agent_native` / `load_agent_native_file` | Bind pack authority to an explicit agent reference (graph/definition overlay). |
| `load_agent` / `load_agent_file` | JSON companion manifest (`.knolo.json`) for development/compatibility. |

Graph and definition references are an **explicit overlay**: pack files own
authority; agent graphs belong to the surrounding core/runtime. Loading fails
before execution when an agent requests a capability or namespace absent from
native authority. Credentials and implementation details never belong in a pack.

Scenario packs under `examples/packs/` intentionally grant only what each demo
needs (`basic`, `tools`, `retrieval`, `checkpoint`, `hitl`, `handoff`,
`replay`, `claims`, `cortex`, `wasm`, …).

Full write-up: [docs/packs.md](docs/packs.md).

---

## Policy, tools, and host effects

### Policy enforcement

Before every effect the runtime validates:

- versioned call contract
- tool allowlist
- namespace and capability binding
- argument contract
- pack constraints
- remaining budget

Usage is charged after execution. Denials are structured (`PolicyDenialV1`) and
auditable. Resume and live replay require fresh explicit authorization. Host
credentials are never serialized into events or checkpoints.

See [docs/policy-enforcement.md](docs/policy-enforcement.md).

### Tools

Tools pair a **serializable definition** with a **host-owned implementation**:

- stable tool id, capability, namespace
- JSON argument/result contracts
- side-effect metadata
- resource usage (`calls`, `units`, `duration_ms`)

Implementations remain outside checkpoints. Unit tests should use deterministic
local fakes and must not access the network.

See [docs/tools.md](docs/tools.md).

### Host injection (Rust)

The native runtime expects the host to supply:

- `NodeExecutor` — per-node logic
- `EventSink` — ordered event emission
- `Clock` — timestamps (injectable; fixed clocks in tests)
- `CheckpointStore` — durable atomic writes
- `ToolRegistry` / tool implementations
- optional Cortex / ClaimGraph / retrieval adapters

---

## Checkpoints, resume, and HITL

### Checkpoints

A checkpoint contains:

- state snapshot (schema id, revision, value, provenance)
- pending node
- event cursor
- accumulated steps / tokens / cost
- artifact hashes: graph, pack, policy, node implementation, contract

Stores must write atomically. The filesystem store uses temp file + rename;
production hosts should provide equivalent durability.

Resume verifies **every** artifact hash before accepting typed input. Stale HITL
tokens or changed authority fail closed.

See [docs/checkpoints.md](docs/checkpoints.md).

### Human-in-the-loop (HITL)

`SuspensionV1` binds:

- reason and requested action
- review context
- expiry (`expires_at_ms`)
- resume schema hash
- artifact hashes
- nonce → opaque resume token

`validate_resume` rejects expired tokens, wrong schema, or non-object input.

---

## Replay

Replay verifies contiguous ordered events and artifact hashes. Modes:

| Mode | Behavior |
| --- | --- |
| `verify_only` | Check history integrity without re-running effects. |
| `mocked_effects` | Re-execute control plane; substitute recorded tool/retrieval results. |
| `live_effects` | Repeat external effects only with **separate** authorization. |

Replay never silently upgrades contracts or bypasses current policy.

TypeScript `Agent.replay` validates event contiguity; `replayDeterministic`
re-runs the portable graph and compares the control-plane trace (excluding
wall-clock timestamps). Full per-step state snapshot replay is on the roadmap
([FUTURE.md](FUTURE.md)).

See [docs/replay.md](docs/replay.md).

---

## Retrieval, Cortex, and ClaimGraph

### Retrieval

Native retrieval returns `RetrievalResultV1`: ranked evidence with content,
integer score (`score_micros`), and provenance (`source_id`, locator,
content hash). Retrieval is a **policy-gated host capability**, not hidden
prompt augmentation. Persist the result or event reference so replay can use
recorded evidence without repeating external reads.

See [docs/retrieval.md](docs/retrieval.md).

### Cortex and ClaimGraph (`@knolo/core` boundary)

Knolo Agents depends on, but is separate from, `@knolo/core`. That peer may
provide:

- **Cortex** — query and context assembly
- **ClaimGraph** — read and commit of claims (with mutation approval)

This repository only defines **narrow injection interfaces**. It does not
contain core source, storage, credentials, or release process. Consumers install
a compatible `@knolo/core` (`^5.5.0` peer on the TypeScript package) themselves.

See [docs/core-boundary.md](docs/core-boundary.md).

---

## Multi-agent handoffs

Subgraph delegation uses `HandoffEnvelopeV1`. This is a worker mechanism for a
graph or an ICP canister. The parent-facing contract is a spawn envelope.
See [docs/spawn.md](docs/spawn.md).

- `destination` — child graph id
- `state_projection` — map of child JSON pointers → parent pointers
- `authority_projection` — capabilities, namespaces, max steps, max cost
- `return_contract` — versioned return shape

Authority must be a **strict narrowing** of parent execution **and** pack
policy. Escalation (extra capability, higher budget, etc.) fails closed
(`AuthorityEscalation`). On ICP, `accept_handoff` / `forward_handoff` implement
the same envelope across canisters.

TypeScript helper: `assertNarrowAuthority(child, parent, pack)`.

---

## TypeScript SDK (`@knolo/agents`)

### Install

```bash
pnpm add @knolo/agents
# optional peer for Cortex / ClaimGraph
pnpm add @knolo/core
```

Requires **Node 22.19+**. Package manager in this monorepo: **pnpm 9.15**.

### Optional deterministic worker

Graph builders are for a worker that executes inside a spawn. They are not the adoption path.

```ts
import {
  Agent,
  defineAgent,
  entry,
  node,
  stateSchema,
  terminal,
  transition,
} from "@knolo/agents";

const state = stateSchema("counter-state", { count: "Number" });

const increment = node("increment", {
  writes: ["count"],
  run: ({ state }) => ({
    outcome: { type: "continue", patch: { count: state.count + 1 } },
  }),
});

const done = terminal("done", {
  run: ({ state }) => ({
    outcome: { type: "terminate", result: state.count },
  }),
});

const definition = defineAgent({
  id: "counter",
  state,
  nodes: [increment, done],
  transitions: [transition("increment", "continue", "done")],
  entry: entry("increment"),
});

const report = await Agent.load({ definition, engine: "typescript" }).run({
  count: 0,
});
console.log(report.status); // { type: "terminated", result: 1 }
```

### Public surface

| Module | Exports (high level) |
| --- | --- |
| `harness` | `issueSpawn`, `closeSpawn`, `handoffFromSpawn`, `verifySpawnEnvelope`, `createHarness` |
| `builder` | `stateSchema`, `node`, `terminal`, `transition`, `entry`, `limits`, `defineAgent`, `compile`, `fromPack` |
| `agent` | `Agent.load`, `run`, `stream`, `resume`, `replay`, `replayDeterministic`, `inspect` |
| `engine` | TypeScript engine; WASM engine + `WasmProtocolAdapter` |
| `contracts` | Versioned types: graphs, events, checkpoints, tools, retrieval |
| `cortex` / `claims` | Injection helpers for core capabilities |
| `multi-agent` | `AuthorityV1`, `HandoffEnvelopeV1`, `assertNarrowAuthority` |
| `hitl` | Suspension / resume validation helpers |
| `replay` | Artifact hashes and replay request validation |
| `icp` | `IcpAgentRuntimeClient` + candid-aligned DTOs |

### Engine selection

```ts
// Portable deterministic subset (state, routing, suspension)
Agent.load({ definition, engine: "typescript" });

// Requires explicit adapter — never falls back
Agent.load({ definition, engine: "wasm", wasm: myAdapter });
```

Tool calls, retrieval, and durable effects remain host-bound or Rust/WASM/ICP
integrations.

### ICP client (TypeScript)

```ts
import { IcpAgentRuntimeClient, portableCounterDefinition } from "@knolo/agents";

// actor from @dfinity/agent + your dfx IDL (optional peers)
const client = new IcpAgentRuntimeClient(actor);
await client.loadDefinition(portableCounterDefinition());
const report = await client.startExecution("run-1", {
  schema_id: "counter-state",
  revision: 0,
  value: { count: 0 },
  provenance: null,
});
```

Package README: [packages/agents/README.md](packages/agents/README.md).

---

## Rust crates

Each crate has its own README:
[knolo-agent-core](crates/knolo-agent-core/README.md),
[knolo-agent](crates/knolo-agent/README.md),
[knolo-agent-wasm](crates/knolo-agent-wasm/README.md), and
[knolo-agent-icp](crates/knolo-agent-icp/README.md).

### `knolo-agent-core`

Portable, provider-neutral contracts:

- `graph`, `state`, `node`, `event`
- `pack`, `policy`, `tool`, `retrieval`
- `checkpoint`, `replay`, `hitl`, `handoff`
- `redaction`, `contract`, `wasm` protocol types

### `knolo-agent`

Authoritative native runtime:

- `runtime::Scheduler` — step loop, resume, budgets, events
- `pack` — native and JSON pack loading
- `policy` — budget ledger and denial paths
- `tool` / `host` — definitions and registries
- `checkpoint`, `replay`, `hitl`, `retrieval`
- `cortex`, `claims`, `multi_agent` — injection and authority

```rust
// Conceptually: bind graph + schema + executor + sink + clock + store + policy
// then Scheduler::run(execution_id, initial_state, cancelled)
// or Scheduler::resume(checkpoint, cancelled)
```

### `knolo-agent-wasm`

WASM-safe JSON protocol adapter. Build:

```bash
cargo check -p knolo-agent-wasm --target wasm32-unknown-unknown
```

### `knolo-agent-icp`

ICP canister embedding `Scheduler` + ICP host effects (not the browser WASM
adapter). Workspace-only (`publish = false`). Build:

```bash
cargo build -p knolo-agent-icp --target wasm32-unknown-unknown --release
# or
bash scripts/icp/build.sh
```

---

## WASM and ICP

These are **two different** `wasm32-unknown-unknown` products:

| Path | Crate | Role |
| --- | --- | --- |
| Browser / embed JSON protocol | `knolo-agent-wasm` | Thin adapter; no FS/network/clock unless host supplies them |
| Internet Computer host | `knolo-agent-icp` | Full control-plane host: Candid, effects, stable memory, handoffs |

### ICP phases (summary)

| Phase | Delivered |
| --- | --- |
| 0 | ADR, constraints matrix, wasm32 build confirmation |
| 1 | Deterministic scheduler in-canister; load/start/step/resume; events & checkpoints |
| 2 | Pack-gated tools, ic-llm, retrieval (knowledge or mock), timers, budgets |
| 3 | `ic-stable-structures` v1, limits/allowlists, multi-agent handoff, ops queries |
| 4 | DX scripts, TypeScript client, cost & security guides |

Local dfx example: [examples/icp-agent-canister/](examples/icp-agent-canister/).

Architecture docs:

- [ADR-001](docs/architecture/adr-001-icp-agent-runtime.md)
- [Constraints matrix](docs/architecture/icp-constraints-matrix.md)
- [Cost guide](docs/architecture/icp-cost-guide.md)
- [Security checklist](docs/architecture/icp-security-checklist.md)

WASM notes: [docs/wasm.md](docs/wasm.md).

---

## Examples

| Path | Description |
| --- | --- |
| [packages/coding-agent/docs/quickstart.md](packages/coding-agent/docs/quickstart.md) | Install Knolo Agent, start a session, and finish a first task |
| [packages/coding-agent/docs/sdk.md](packages/coding-agent/docs/sdk.md) | Embed the Knolo Agent harness in an application |
| [packages/coding-agent/examples/](packages/coding-agent/examples/) | Knolo Agent SDK, RPC, and extension examples, including run limits, interrupted-turn recovery, and managed subagents |
| [packages/agent/examples/mcp-codemode/](packages/agent/examples/mcp-codemode/) | `@knolo/agent-core` with MCP tools and a codemode script |
| [examples/adapters/](examples/adapters/) | Spawn parent fixtures: issue an envelope, answer from the brief, close the receipt |
| [crates/knolo-agent/examples/pack_e2e.rs](crates/knolo-agent/examples/pack_e2e.rs) | Optional worker: pack → policy → allowed/denied tool → replay |
| [crates/knolo-agent/examples/complete.rs](crates/knolo-agent/examples/complete.rs) | Cortex, ClaimGraph, handoff, replay request shapes |
| [examples/typescript/complete.ts](examples/typescript/complete.ts) | Full TS walkthrough: graph, tools, retrieval, HITL, WASM inspect |
| [examples/packs/](examples/packs/) | Scenario packs (minimal grants per scenario) |
| [examples/icp-agent-canister/](examples/icp-agent-canister/) | dfx deploy, deterministic run, handoff smoke |
| [contracts/](contracts/) | JSON schemas and deterministic fixtures |

More context: [examples/README.md](examples/README.md).

---

## Repository layout

```
.
├── crates/
│   ├── knolo-agent-core/     # Portable contracts + README
│   ├── knolo-agent/          # Native runtime + examples + README
│   ├── knolo-agent-wasm/     # JSON/WASM protocol adapter + README
│   └── knolo-agent-icp/      # ICP canister host + README
├── packages/
│   ├── coding-agent/         # @knolo/agent, the knolo-agent CLI
│   ├── agent/                # @knolo/agent-core
│   ├── ai/                   # @knolo/ai
│   ├── agents/               # @knolo/agents Spawn runtime
│   ├── spawn/                # @knolo/spawn contract types
│   ├── sandbox/              # @knolo/sandbox (private)
│   └── ui/                   # @knolo/ui and the other private interface packages
├── apps/
│   ├── roam/                 # @knolo/roam, command knolo-roam
│   └── p2/                   # experimental Knolo p2 prototype
├── contracts/
│   ├── schemas/              # JSON Schema (tools, retrieval, policy denial)
│   └── fixtures/             # Conformance / policy / execution fixtures
├── examples/
│   ├── packs/                # .knolo authority declarations
│   ├── adapters/             # Parent-agent spawn examples
│   ├── typescript/           # Optional deterministic worker sample
│   └── icp-agent-canister/   # dfx project + fixtures + scripts
├── docs/                     # Architecture and subsystem docs
├── scripts/
│   ├── hygiene.sh
│   ├── check-packs.mjs
│   ├── check-links.mjs
│   └── icp/                  # build, deploy-local, load-definition, init-template
├── AGENTS.md                 # Contributor guide for agents working in-repo
├── CONTRIBUTING.md
├── GOVERNANCE.md
├── SECURITY.md
├── FUTURE.md
└── CHANGELOG.md
```

---

## Development

Contributor conventions are in [AGENTS.md](AGENTS.md) and
[CONTRIBUTING.md](CONTRIBUTING.md).

### Commands

```bash
# Rust
cargo fmt --all --check
cargo check --workspace
cargo test --workspace

# TypeScript
pnpm install --frozen-lockfile
pnpm run check
pnpm test
pnpm --filter @knolo/agents check
pnpm --filter @knolo/agents test
pnpm --filter @knolo/spawn check
pnpm --filter @knolo/agent build
pnpm --filter @knolo/roam check
npm --prefix apps/p2 run check

# Hygiene (packs, links, etc.)
bash scripts/hygiene.sh
```

### Guidelines

- Keep runtime behavior in **Rust**; keep ergonomic APIs in **TypeScript**.
- Prefer explicit configuration and validation over hidden behavior.
- Add focused, deterministic tests; **no network** in unit tests.
- Update schemas and fixtures together when a contract changes.
- Do not vendor `@knolo/core` or commit secrets, build artifacts, or editor state.
- Preserve public API compatibility unless the change is intentional and documented.

Releases: [docs/releasing.md](docs/releasing.md).

---

## Security and compatibility

### Security model

Validate all versioned input; deny unknown capabilities; constrain arguments and
budgets; redact sensitive event fields; bind resumes to artifact hashes; narrow
handoffs; keep secrets only in host memory.

Report vulnerabilities per [SECURITY.md](SECURITY.md). Broader notes:
[docs/security.md](docs/security.md).

### Compatibility

- Contracts are versioned **independently** of package versions.
- Version 1 readers reject unknown major versions.
- Resume/replay require **exact** artifact hashes.
- Rust: **1.78+**
- TypeScript: **Node 22.19+**, optional `@knolo/core` **^5.5.0**
- Knolo Roam: **Node 26.15.1+**
- TypeScript and WASM exchange only documented JSON contracts
- Existing 1.10.0 harness programs upgrade by bumping the lockstep packages
  together. See [Upgrade from 1.10.0](#upgrade-from-1100).

See [docs/compatibility.md](docs/compatibility.md).

---

## Documentation index

| Topic | Document |
| --- | --- |
| Knolo Agent | [packages/coding-agent/docs/index.md](packages/coding-agent/docs/index.md) |
| Knolo Agent quickstart | [packages/coding-agent/docs/quickstart.md](packages/coding-agent/docs/quickstart.md) |
| Knolo Roam | [apps/roam/README.md](apps/roam/README.md) |
| Knolo Spawn | [docs/spawn.md](docs/spawn.md) |
| Docs home | [docs/README.md](docs/README.md) |
| Architecture overview | [docs/architecture/README.md](docs/architecture/README.md) |
| State transactions | [docs/architecture/state-transactions.md](docs/architecture/state-transactions.md) |
| Graph validation | [docs/architecture/graph-validation.md](docs/architecture/graph-validation.md) |
| Packs | [docs/packs.md](docs/packs.md) |
| Policy | [docs/policy-enforcement.md](docs/policy-enforcement.md) |
| Tools | [docs/tools.md](docs/tools.md) |
| Retrieval | [docs/retrieval.md](docs/retrieval.md) |
| Checkpoints | [docs/checkpoints.md](docs/checkpoints.md) |
| Replay | [docs/replay.md](docs/replay.md) |
| WASM | [docs/wasm.md](docs/wasm.md) |
| Core boundary | [docs/core-boundary.md](docs/core-boundary.md) |
| ICP ADR | [docs/architecture/adr-001-icp-agent-runtime.md](docs/architecture/adr-001-icp-agent-runtime.md) |
| Roadmap | [FUTURE.md](FUTURE.md) |
| Changelog | [CHANGELOG.md](CHANGELOG.md) |

---

## Status and limitations

This tree prepares `@knolo/agent` and `@knolo/agent-core` **1.11.0**. npm
currently serves **1.10.0**. Spawn stays `@knolo/agents` **0.4.0** and crates
`knolo-agent` / `knolo-agent-core` **0.3.0**. APIs may evolve before 1.0.

**Solid today**

- Autonomous agent harness (`@knolo/agent-core`) and Knolo Agent (`@knolo/agent`, CLI `knolo-agent`) for interactive, print, JSON, RPC, and SDK use
- Opt-in managed read-only subagents, run limits, and interrupted-turn recovery on Knolo Agent
- Knolo Roam (`@knolo/roam`, command `knolo-roam`)
- Knolo Spawn envelopes and receipts (`issueSpawn`, `closeSpawn`, Rust validation, `knolo.spawn` / `knolo.close`)
- Rust authoritative runtime with pack-constrained policy
- Ordered events, graph hashing, checkpoint artifact binding
- TypeScript portable engine (state, routing, suspension) with explicit engines
- Host-injected tools, retrieval, Cortex, ClaimGraph
- ICP control-plane host Phases 0–4 (workspace-only)

**Deliberately incomplete / evolving**

- Full state-level TypeScript replay (beyond control-plane trace)
- Standalone full WASM execution (adapter exists; not a complete host)
- Shared pack ownership of run budgets (`max_steps` / `max_cost_micros` on native packs validated but not yet fully policy-compiled)
- Production multi-agent and live-core examples
- Evaluation harnesses and pre-1.0 API freeze
- Knolo p2, an experimental prototype that will be replaced

Details: [FUTURE.md](FUTURE.md).

---

## License

Knolo-owned crates, packages, apps, and documentation are Apache License 2.0.
See [LICENSE](LICENSE).

`@knolo/fonts` ships font files under the SIL Open Font License 1.1. See
[packages/fonts/LICENSE](packages/fonts/LICENSE).

Third-party code keeps its own license and notices, including Ghostty (MIT),
the JSON Schema Test Suite (MIT), TypeBox format checks (MIT), the MCP
TypeScript SDK OAuth adaptation (MIT), and libkrun in the sandbox runners.
Those notices stay in the packages that ship them.
