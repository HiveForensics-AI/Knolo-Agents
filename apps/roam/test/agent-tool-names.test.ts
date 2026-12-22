// Every code-mode tool a session's agent gets, and its name (target §6, names.md): a worker with the built-in plugins'
// worker facets and every recipe and test plugin giving the agent tools or hooks (`testHarness`, on a faux model, a
// counter held so the harness probe's tools appear, port forwards held so theirs do) installs every tool its plugins give with no name check reported.
// The tools behind code mode are exactly the expected inventory, so a tool left out or renamed fails here, not only in
// a report line. Each is named under a declared kind's, workspace kind's or interface's agent form (`toolOfAgent` reads
// it back; the `Workspace` contract's for the things plugin's own extension), or, for an always-installed extension's
// tool with no kind (`walk__wait`), `<noun>__<verb>`: two identifier parts, which read back to no declared kind.

import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, ThingKindsView, toolOfAgent, until, Workspace } from "@knolo/roam/v1";
import { PortsKind } from "@knolo/roam/v1/ports";
import { makeThing, OneThing, Things } from "@knolo/roam/v1/server";
import {
	owner as machineOwner,
	TEST_MODEL_PROVIDER,
	TEST_PLACES,
	type TestHarness,
	type TestServer,
	testHarness,
	testServer,
	within,
} from "@knolo/roam/v1/testing";
import { CounterKind } from "./plugins/harness-probe/contract.ts";

/** A plugin's folder, from `apps/roam`. */
const folder = (path: string) => fileURLToPath(new URL(`../${path}/`, import.meta.url));

/**
 * The built-in plugins whose worker facets give the agent tools, besides the base's (things, harness, sessions), and
 * the mentions plugin, whose registry the documents' and the tallies' mentions join.
 */
const BUILT_IN = [
	"plugins/mentions",
	"plugins/agent-to-agent",
	"plugins/markdown-documents",
	"plugins/canvas",
	"plugins/html-widgets",
	"plugins/tools",
	"plugins/model-tools",
	"plugins/mcp",
	"plugins/coding",
	"plugins/providers",
	"plugins/environments",
	"plugins/docs",
	"plugins/prompt",
	"plugins/terminals",
	"plugins/ports",
	"plugins/public-address",
	"plugins/search",
	"plugins/context",
	"plugins/subagents",
].map(folder);

/**
 * The recipes' and the test plugins' that give the agent tools or hooks: the test server loads them besides the
 * built-in ones.
 */
const ADDED = [
	"docs/recipes/rc-tally",
	"docs/recipes/rc-gauge",
	"test/plugins/harness-probe",
	"test/plugins/harness-hook-probe",
	"test/plugins/transcript-probe",
	"test/plugins/walk",
]
	.map(folder)
	.concat(TEST_PLACES);

/**
 * Every tool behind code mode, sorted: the kinds' tools, the things plugin's lookups, the docs, the terminals, the walk's
 * gate.
 */
const INVENTORY = [
	"acme__tally__tally__add",
	"acme__tally__tally__make",
	"acme__tally__tally__read",
	"knolo__agent_to_agent__messages__answer",
	"knolo__agent_to_agent__messages__config",
	"knolo__agent_to_agent__messages__inbox",
	"knolo__agent_to_agent__messages__list",
	"knolo__agent_to_agent__messages__make",
	"knolo__agent_to_agent__messages__send",
	"knolo__agent_to_agent__messages__stop",
	"knolo__agent_to_agent__messages__switch",
	"knolo__canvas__board__change",
	"knolo__canvas__board__draw",
	"knolo__canvas__board__erase",
	"knolo__canvas__board__make",
	"knolo__canvas__board__read",
	"knolo__canvas__board__view",
	"knolo__coding__project__make",
	"knolo__context__tools__config",
	"knolo__context__tools__configure",
	"knolo__context__tools__make",
	"knolo__context__tools__read",
	"knolo__context__tools__search",
	"knolo__context__tools__switch",
	"knolo__docs__tools__config",
	"knolo__docs__tools__list",
	"knolo__docs__tools__make",
	"knolo__docs__tools__read",
	"knolo__docs__tools__switch",
	"knolo__harness__codemode__config",
	"knolo__harness__codemode__configure",
	"knolo__harness__codemode__make",
	"knolo__harness__codemode__switch",
	"knolo__harness__places__config",
	"knolo__harness__places__make",
	"knolo__harness__places__switch",
	"knolo__html_widgets__widget__change_state",
	"knolo__html_widgets__widget__edit",
	"knolo__html_widgets__widget__errors",
	"knolo__html_widgets__widget__frames",
	"knolo__html_widgets__widget__make",
	"knolo__html_widgets__widget__read",
	"knolo__html_widgets__widget__run",
	"knolo__html_widgets__widget__state",
	"knolo__html_widgets__widget__write",
	"knolo__markdown_documents__document__edit",
	"knolo__markdown_documents__document__make",
	"knolo__markdown_documents__document__read",
	"knolo__markdown_documents__document__write",
	"knolo__mcp__files__config",
	"knolo__mcp__files__configure",
	"knolo__mcp__files__make",
	"knolo__mcp__server__ask_sign_in",
	"knolo__mcp__server__config",
	"knolo__mcp__server__configure",
	"knolo__mcp__server__make",
	"knolo__mcp__server__reconnect",
	"knolo__model_tools__tools__config",
	"knolo__model_tools__tools__make",
	"knolo__model_tools__tools__switch",
	"knolo__ports__forwards__close",
	"knolo__ports__forwards__config",
	"knolo__ports__forwards__list",
	"knolo__ports__forwards__make",
	"knolo__ports__forwards__open",
	"knolo__ports__forwards__switch",
	"knolo__prompt__agents_files__config",
	"knolo__prompt__agents_files__configure",
	"knolo__prompt__agents_files__make",
	"knolo__prompt__instructions__make",
	"knolo__prompt__instructions__read",
	"knolo__prompt__instructions__write",
	"knolo__prompt__skills__config",
	"knolo__prompt__skills__configure",
	"knolo__prompt__skills__make",
	"knolo__prompt__templates__config",
	"knolo__prompt__templates__configure",
	"knolo__prompt__templates__make",
	"knolo__providers__model_provider__config",
	"knolo__providers__model_provider__configure",
	"knolo__providers__model_provider__models",
	"knolo__public_address__address__config",
	"knolo__public_address__address__configure",
	"knolo__sessions__defaults__config",
	"knolo__sessions__defaults__configure",
	"knolo__sessions__defaults__make",
	"knolo__sessions__session__archive",
	"knolo__sessions__session__config",
	"knolo__sessions__session__configure",
	"knolo__sessions__session__make",
	"knolo__subagents__tools__answer",
	"knolo__subagents__tools__config",
	"knolo__subagents__tools__list",
	"knolo__subagents__tools__make",
	"knolo__subagents__tools__send",
	"knolo__subagents__tools__spawn",
	"knolo__subagents__tools__stop",
	"knolo__subagents__tools__switch",
	"knolo__subagents__tools__update",
	"knolo__terminals__tools__capture",
	"knolo__terminals__tools__close",
	"knolo__terminals__tools__config",
	"knolo__terminals__tools__list",
	"knolo__terminals__tools__make",
	"knolo__terminals__tools__open",
	"knolo__terminals__tools__read",
	"knolo__terminals__tools__send",
	"knolo__terminals__tools__switch",
	"knolo__test_places__place__make",
	"knolo__things__workspace__add_member",
	"knolo__things__workspace__archive",
	"knolo__things__workspace__archived",
	"knolo__things__workspace__ask",
	"knolo__things__workspace__ask_elevation",
	"knolo__things__workspace__candidates",
	"knolo__things__workspace__drop_elevation",
	"knolo__things__workspace__group",
	"knolo__things__workspace__groups",
	"knolo__things__workspace__hide",
	"knolo__things__workspace__invite",
	"knolo__things__workspace__invite_link",
	"knolo__things__workspace__invites",
	"knolo__things__workspace__make_group",
	"knolo__things__workspace__move",
	"knolo__things__workspace__open",
	"knolo__things__workspace__preview_invite",
	"knolo__things__workspace__preview_move",
	"knolo__things__workspace__preview_private",
	"knolo__things__workspace__remove",
	"knolo__things__workspace__remove_group",
	"knolo__things__workspace__remove_member",
	"knolo__things__workspace__rename",
	"knolo__things__workspace__rename_group",
	"knolo__things__workspace__request",
	"knolo__things__workspace__request_schema",
	"knolo__things__workspace__requests",
	"knolo__things__workspace__restore",
	"knolo__things__workspace__revoke_invite",
	"knolo__things__workspace__roles",
	"knolo__things__workspace__set_private",
	"knolo__things__workspace__set_role",
	"knolo__things__workspace__set_role_extra",
	"knolo__things__workspace__show_things",
	"knolo__things__workspace__things",
	"knolo__things__workspace__unset_role",
	"knolo__things__workspace__withdraw",
	"knolo__things__workspace__workspaces",
	"knolo__tools__coding__config",
	"knolo__tools__coding__configure",
	"knolo__tools__coding__make",
	"knolo__tools__coding__switch",
	"roam_test_harness_probe__counter__add",
	"roam_test_harness_probe__counter__list",
	"walk__wait",
];

/** A free tool name: `<noun>__<verb>`, each an identifier part of lower-case letters, digits and `_` inside. */
const NOUN_VERB = /^[a-z][a-z0-9]*(_[a-z0-9]+)*__[a-z][a-z0-9]*(_[a-z0-9]+)*$/;

let t: TestServer;
let h: TestHarness;

before(async () => {
	t = await testServer({ plugins: [TEST_MODEL_PROVIDER, ...ADDED] }, context);
	h = await testHarness(t, { plugins: [...BUILT_IN, ...ADDED] }, context);
});

after(async () => {
	try {
		await h?.close(context);
	} finally {
		await t?.close(context);
	}
});

describe("the agent's tool names", () => {
	it("are the expected inventory, each under a declared agent form or `<noun>__<verb>`, none reported", async () => {
		// A counter the agents may count: the harness probe gives its list and add only then.
		const { person } = await machineOwner(t, context);
		const counter = await t.host.root(async (ctx) => {
			const author = { kind: "person", person } as const;
			const made = await makeThing(
				await ctx.get(Things, {}),
				CounterKind,
				{ workspace: h.workspace, name: "Laps", input: {}, by: author },
				ctx,
			);
			return made.thing;
		}, context);
		await h.held(counter, (held) => held.granted.has("count"), within("the counter held", context));
		// Port forwards, seeded in Knolo: their part gives the forward tools while held with Use.
		const ports = await until(
			(await t.host.get(OneThing, { kind: PortsKind.name }, context)).thing,
			(id) => id !== "",
			within("port forwards", context),
		);
		await h.held(ports, (held) => held.granted.has("use"), within("port forwards held", context));
		const harness = await h.harness(context);
		const agent = await (await harness.durable.root(context)).agent(context);
		const kinds = await t.host.root(async (ctx) => {
			const view = await ctx.get(ThingKindsView, {});
			return new Set([
				...Object.keys(view.kinds.value),
				...Object.keys(view.workspaceKinds.value),
				...Object.keys(view.interfaces.value),
				Workspace.name,
			]);
		}, context);
		const behind = agent.callable
			.map(({ name }) => name)
			.filter((name) => name !== "codemode" && !agent.tools.some((tool) => tool.name === name))
			.sort();
		assert.deepEqual(behind, INVENTORY);
		const declared = (name: string) => {
			const kind = toolOfAgent(name)?.name;
			return kind !== undefined && kinds.has(kind);
		};
		assert.deepEqual(
			behind.filter((name) => !declared(name) && !NOUN_VERB.test(name)),
			[],
		);
		assert.deepEqual([h.errors, t.errors], [[], []]);
	});
});
