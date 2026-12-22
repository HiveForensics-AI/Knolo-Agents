# Knolo Agents

This repository contains Knolo Agent, the terminal coding agent invoked as
`knolo-agent`, and Knolo Spawn, the contract a parent agent uses to delegate one
bounded task.

Knolo Agent is the complete harness. It inspects files, runs commands, edits
content, and works through multi-step tasks from a working folder. Configuration
lives in `.knolo-agent`. The CLI package is `@knolo/agent`.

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
| `knolo-agent` / `@knolo/agent` | Terminal coding agent CLI | workspace (`1.10.0`) |
| `@knolo/agent-core` | TypeScript agent loop | workspace |
| `@knolo/ai` | Model providers for Knolo Agent | workspace (`1.10.0`) |
| `@knolo/roam` | Knolo Roam server, command `knolo-roam` | workspace (`1.10.0`) |
| `@knolo/spawn` | Spawn envelope, receipt, and pack types | workspace |
| `knolo-agent-core` | Portable contracts and validation | crates.io (workspace version) |
| `knolo-agent` | Native scheduler, policy, packs, host effects | crates.io (workspace version) |
| `knolo-agent-wasm` | Browser/JSON WASM protocol adapter | workspace-only |
| `knolo-agent-icp` | Internet Computer canister host | workspace-only |
| `@knolo/agents` | TypeScript builders, engines, ICP client | npm (`0.4.0`) |
| `@knolo/ui`, `@knolo/icons`, `@knolo/markdown`, `@knolo/fonts`, `@knolo/code-themes`, `@knolo/design-tokens`, `@knolo/images` | Interface packages for Knolo Roam and Knolo p2 | private, unpublished |
| `@knolo/sandbox` | Micro-VM sandbox | private, unpublished |

Versions in this release: `@knolo/agent` **1.10.0**, `@knolo/agents` **0.4.0**, `knolo-agent` / `knolo-agent-core` **0.3.0**. `@knolo/agent` is the CLI. `@knolo/agents` is the Spawn runtime. They are different packages. APIs may evolve before 1.0. Artifacts version independently. `knolo-agent-wasm`, `knolo-agent-icp`, and the private interface and sandbox packages stay unpublished.

---

## Table of contents

1. [Knolo Agent](#knolo-agent)
2. [Quickstart](#quickstart)
3. [Knolo Spawn](#knolo-spawn)
4. [Why it is different](#why-it-is-different)
5. [Architecture](#architecture)
6. [Core concepts](#core-concepts)
7. [Agents in depth](#agents-in-depth)
8. [Packs and least authority](#packs-and-least-authority)
9. [Policy, tools, and host effects](#policy-tools-and-host-effects)
10. [Checkpoints, resume, and HITL](#checkpoints-resume-and-hitl)
11. [Replay](#replay)
12. [Retrieval, Cortex, and ClaimGraph](#retrieval-cortex-and-claimgraph)
13. [Multi-agent handoffs](#multi-agent-handoffs)
14. [TypeScript SDK (`@knolo/agents`)](#typescript-sdk-knoloagents)
15. [Rust crates](#rust-crates)
16. [WASM and ICP](#wasm-and-icp)
17. [Examples](#examples)
18. [Repository layout](#repository-layout)
19. [Development](#development)
20. [Security and compatibility](#security-and-compatibility)
21. [Documentation index](#documentation-index)
22. [Status and limitations](#status-and-limitations)
23. [License](#license)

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
The package is `@knolo/agent`. `@knolo/agents` is the Spawn runtime, not the CLI.

Use Knolo Agent interactively, in print or JSON mode, over RPC, or through the
TypeScript SDK. Sessions persist, compact when context grows, and resume later.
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

Knolo Agent is a complete coding harness: it owns the session, tools, and
working folder, and it can use any configured model provider. Knolo Spawn is
the separate parent-delegation contract. Compared with LangChain-style
frameworks, more of the execution contract lives in **explicit data
structures** and less in dynamically assembled application code:

- Knolo Agent keeps the agent loop, tools, and session in one harness.
- Graph transitions, state schemas, budgets, and effect boundaries are
  **validated before run**.
- `.knolo` packs are **least-authority policy inputs**, not executable code.
- Tools, retrieval, Cortex, ClaimGraph, clocks, and storage are **injected by
  the host**, not discovered implicitly.
- Rust owns the **authoritative runtime** and deterministic event model.
- TypeScript provides ergonomic graph construction and a **deliberately limited**
  portable engine, with **no silent fallback** between engines.

This fits interactive coding, governed workflows, durable automation,
replayable control planes, and applications that must inspect or constrain
agent authority. Knolo Agent uses a model provider and leaves vector stores,
job queues, and application data layers to the host.

---

## Architecture

```
┌──────────────────────────────────────────────────────────────────┐
│  Knolo Agent (`knolo-agent`)                                           │
│  session · tools · working folder · configured model provider    │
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
| `knolo-agent` / `@knolo/agent` | Terminal coding agent: session, tools, compaction, and resume from a working folder. |
| `knolo-agent-core` | Portable contracts, including spawn envelopes and receipts, graph/state validation, policy types, events, replay, checkpoints, pack declarations, handoffs, HITL. |
| `knolo-agent` | Native Rust scheduler, host effect boundaries, policy enforcement, pack loading, Cortex/ClaimGraph injection, durable runtime integrations. |
| `knolo-agent-wasm` | Small versioned JSON/WASM protocol adapter for embedding portable contracts. Not a full host. |
| `knolo-agent-icp` | ICP canister host for the control plane (Phases 0–4: deterministic runtime, host effects, stable structures, handoff, DX). |
| `@knolo/agents` | `issueSpawn` / `closeSpawn`, MCP `knolo.spawn` and `knolo.close`, typed builders, deterministic state/routing/suspension engine, explicit WASM integration, ICP client. |
| `@knolo/core` | Separate peer dependency owned by the consumer; can provide Cortex and ClaimGraph implementations. **Never vendored here.** |

The repository does not vendor `@knolo/core`, credentials, retrieval storage, or
provider SDKs. See [docs/architecture/README.md](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/docs/architecture/README.md) and
[docs/core-boundary.md](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/docs/core-boundary.md).

### Trust boundaries

1. **Untrusted** — graph definitions and pack bytes supplied by authors.
2. **Trusted compiler** — pack → immutable `CompiledPolicyV1`.
3. **Host-owned effects** — tool implementations, network, LLM, storage.
4. **External core** — `@knolo/core` (Cortex / ClaimGraph), if injected.
5. **Durable stores** — checkpoints and event logs (must write atomically).

---

## Core concepts

| Concept | What it is |
| --- | --- |
| **Agent** | A compiled graph + state schema + (optional) pack authority, bound to an engine or host runtime. |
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

An agent is not a free-form chat loop. It is a **validated control-plane program**:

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
[docs/architecture/state-transactions.md](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/docs/architecture/state-transactions.md).

### Graph validation

Compilation rejects (among other issues):

- unsupported contract versions
- duplicate or malformed identifiers
- missing entry or terminal nodes
- unreachable nodes
- unknown transition endpoints / duplicate routes
- invalid read/write paths
- non-positive limits

See [docs/architecture/graph-validation.md](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/docs/architecture/graph-validation.md).

### Execution limits

Graphs carry `ExecutionLimitsV1`:

- `max_steps`
- `max_tokens`
- `max_cost_micros`
- `timeout_ms`

Native packs may also declare `budget.max_steps` / `budget.max_cost_micros`.
Those fields are validated today; full shared ownership with pack policy is
still evolving (see [FUTURE.md](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/FUTURE.md)). Tool-level resource budgets are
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

Full write-up: [docs/packs.md](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/docs/packs.md).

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

See [docs/policy-enforcement.md](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/docs/policy-enforcement.md).

### Tools

Tools pair a **serializable definition** with a **host-owned implementation**:

- stable tool id, capability, namespace
- JSON argument/result contracts
- side-effect metadata
- resource usage (`calls`, `units`, `duration_ms`)

Implementations remain outside checkpoints. Unit tests should use deterministic
local fakes and must not access the network.

See [docs/tools.md](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/docs/tools.md).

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

See [docs/checkpoints.md](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/docs/checkpoints.md).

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
([FUTURE.md](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/FUTURE.md)).

See [docs/replay.md](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/docs/replay.md).

---

## Retrieval, Cortex, and ClaimGraph

### Retrieval

Native retrieval returns `RetrievalResultV1`: ranked evidence with content,
integer score (`score_micros`), and provenance (`source_id`, locator,
content hash). Retrieval is a **policy-gated host capability**, not hidden
prompt augmentation. Persist the result or event reference so replay can use
recorded evidence without repeating external reads.

See [docs/retrieval.md](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/docs/retrieval.md).

### Cortex and ClaimGraph (`@knolo/core` boundary)

Knolo Agents depends on, but is separate from, `@knolo/core`. That peer may
provide:

- **Cortex** — query and context assembly
- **ClaimGraph** — read and commit of claims (with mutation approval)

This repository only defines **narrow injection interfaces**. It does not
contain core source, storage, credentials, or release process. Consumers install
a compatible `@knolo/core` (`^5.5.0` peer on the TypeScript package) themselves.

See [docs/core-boundary.md](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/docs/core-boundary.md).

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

Package README: [packages/agents/README.md](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/packages/agents/README.md).

---

## Rust crates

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

Local dfx example: [examples/icp-agent-canister/](https://github.com/HiveForensics-AI/Knolo-Agents/tree/main/examples/icp-agent-canister/).

Architecture docs:

- [ADR-001](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/docs/architecture/adr-001-icp-agent-runtime.md)
- [Constraints matrix](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/docs/architecture/icp-constraints-matrix.md)
- [Cost guide](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/docs/architecture/icp-cost-guide.md)
- [Security checklist](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/docs/architecture/icp-security-checklist.md)

WASM notes: [docs/wasm.md](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/docs/wasm.md).

---

## Examples

| Path | Description |
| --- | --- |
| [packages/coding-agent/docs/quickstart.md](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/packages/coding-agent/docs/quickstart.md) | Install Knolo Agent, start a session, and finish a first task |
| [packages/coding-agent/docs/sdk.md](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/packages/coding-agent/docs/sdk.md) | Embed the Knolo Agent harness in an application |
| [packages/coding-agent/examples/](https://github.com/HiveForensics-AI/Knolo-Agents/tree/main/packages/coding-agent/examples/) | Knolo Agent extensions, including the optional sandbox example |
| [examples/adapters/](https://github.com/HiveForensics-AI/Knolo-Agents/tree/main/examples/adapters/) | Spawn parent fixtures: issue an envelope, answer from the brief, close the receipt |
| [crates/knolo-agent/examples/pack_e2e.rs](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/crates/knolo-agent/examples/pack_e2e.rs) | Optional worker: pack → policy → allowed/denied tool → replay |
| [crates/knolo-agent/examples/complete.rs](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/crates/knolo-agent/examples/complete.rs) | Cortex, ClaimGraph, handoff, replay request shapes |
| [examples/typescript/complete.ts](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/examples/typescript/complete.ts) | Full TS walkthrough: graph, tools, retrieval, HITL, WASM inspect |
| [examples/packs/](https://github.com/HiveForensics-AI/Knolo-Agents/tree/main/examples/packs/) | Scenario packs (minimal grants per scenario) |
| [examples/icp-agent-canister/](https://github.com/HiveForensics-AI/Knolo-Agents/tree/main/examples/icp-agent-canister/) | dfx deploy, deterministic run, handoff smoke |
| [contracts/](https://github.com/HiveForensics-AI/Knolo-Agents/tree/main/contracts/) | JSON schemas and deterministic fixtures |

More context: [examples/README.md](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/examples/README.md).

---

## Repository layout

```
.
├── crates/
│   ├── knolo-agent-core/     # Portable contracts
│   ├── knolo-agent/          # Native runtime + examples
│   ├── knolo-agent-wasm/     # JSON/WASM protocol adapter
│   └── knolo-agent-icp/      # ICP canister host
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

Contributor conventions are in [AGENTS.md](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/AGENTS.md) and
[CONTRIBUTING.md](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/CONTRIBUTING.md).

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

Releases: [docs/releasing.md](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/docs/releasing.md).

---

## Security and compatibility

### Security model

Validate all versioned input; deny unknown capabilities; constrain arguments and
budgets; redact sensitive event fields; bind resumes to artifact hashes; narrow
handoffs; keep secrets only in host memory.

Report vulnerabilities per [SECURITY.md](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/SECURITY.md). Broader notes:
[docs/security.md](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/docs/security.md).

### Compatibility

- Contracts are versioned **independently** of package versions.
- Version 1 readers reject unknown major versions.
- Resume/replay require **exact** artifact hashes.
- Rust: **1.78+**
- TypeScript: **Node 22.19+**, optional `@knolo/core` **^5.5.0**
- TypeScript and WASM exchange only documented JSON contracts

See [docs/compatibility.md](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/docs/compatibility.md).

---

## Documentation index

| Topic | Document |
| --- | --- |
| Knolo Agent | [packages/coding-agent/docs/index.md](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/packages/coding-agent/docs/index.md) |
| Knolo Agent quickstart | [packages/coding-agent/docs/quickstart.md](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/packages/coding-agent/docs/quickstart.md) |
| Knolo Roam | [apps/roam/README.md](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/apps/roam/README.md) |
| Knolo Spawn | [docs/spawn.md](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/docs/spawn.md) |
| Docs home | [docs/README.md](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/docs/README.md) |
| Architecture overview | [docs/architecture/README.md](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/docs/architecture/README.md) |
| State transactions | [docs/architecture/state-transactions.md](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/docs/architecture/state-transactions.md) |
| Graph validation | [docs/architecture/graph-validation.md](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/docs/architecture/graph-validation.md) |
| Packs | [docs/packs.md](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/docs/packs.md) |
| Policy | [docs/policy-enforcement.md](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/docs/policy-enforcement.md) |
| Tools | [docs/tools.md](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/docs/tools.md) |
| Retrieval | [docs/retrieval.md](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/docs/retrieval.md) |
| Checkpoints | [docs/checkpoints.md](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/docs/checkpoints.md) |
| Replay | [docs/replay.md](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/docs/replay.md) |
| WASM | [docs/wasm.md](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/docs/wasm.md) |
| Core boundary | [docs/core-boundary.md](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/docs/core-boundary.md) |
| ICP ADR | [docs/architecture/adr-001-icp-agent-runtime.md](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/docs/architecture/adr-001-icp-agent-runtime.md) |
| Roadmap | [FUTURE.md](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/FUTURE.md) |
| Changelog | [CHANGELOG.md](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/CHANGELOG.md) |

---

## Status and limitations

This tree cuts `@knolo/agent` **1.10.0**, `@knolo/agents` **0.4.0**, and `knolo-agent` / `knolo-agent-core` **0.3.0**. APIs may evolve before 1.0.

**Solid today**

- Knolo Agent CLI (`knolo-agent`, package `@knolo/agent`) for interactive, print, JSON, and RPC use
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
- Private interface packages (`@knolo/ui` and the packages beside it) and `@knolo/sandbox`, which stay unpublished
- Knolo p2, an experimental prototype that will be replaced

Details: [FUTURE.md](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/FUTURE.md).

---

## License

Knolo crates, `@knolo/agents`, and the harness packages are Apache License 2.0.
See [LICENSE](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/LICENSE).
Third-party notices that are not Knolo's remain in the packages that ship them.
