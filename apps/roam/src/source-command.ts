// `knolo-roam plugin install|remove|update|retry|check-updates|sources` (target §21, "Plugin sources"): the command's side
// of the control plugin's source commands over the Knolo's socket. An install asks first (its preview, then "Install?"),
// `--yes` skips the question, and without a terminal and without `--yes` it is refused. Only a running server installs:
// a stopped Knolo says how else to add a source. The exit is 1 when the answer says it failed (`sourceAnswer`'s rule).

import type { Artifact, JsonValue } from "@knolo/roam/v1";
import type { Reply, ServerAnswer, ServerRequest } from "./local-socket.ts";
import type { CommandRun } from "./plugin-kit/commands.ts";

/** How the source verbs reach the Knolo and the person. */
export type SourceKnolo = {
	/** The Knolo's data directory, when it has one. */
	readonly dataDir: string | undefined;
	/** Asks the server on `dataDir` within `ms`. */
	ask(dataDir: string, request: ServerRequest, ms: number): Promise<Reply<ServerAnswer>>;
	/** Whether a person answers on a terminal. */
	readonly interactive: boolean;
	/** Asks the person `question`; their answer. */
	confirm(question: string): Promise<boolean>;
	/** The command's working folder: where a relative folder source is. */
	readonly cwd: string;
};

/** How long a change may take: a fetch and its dependencies (ten minutes each), then the rollout. */
const CHANGE_MS = 30 * 60_000;

/** How long the update checks may take: a run of every source, four at a time, each bounded. */
const CHECK_MS = 10 * 60_000;

/** How long reading the rows may take. */
const LIST_MS = 60_000;

/** What a stopped Knolo says: only its server installs. */
const NOT_RUNNING = "not running: start it, or list the source in knolo.json's plugins.sources";

/** What an install without a terminal and without `--yes` says. */
const NOT_INTERACTIVE = "not interactive: add --yes";

/** What a server answered: the command's JSON, or what went wrong in Knolo Roam's words. */
type Answered =
	| { readonly kind: "answer"; readonly value: unknown }
	| { readonly kind: "failed"; readonly why: string };

/** `knolo-roam plugin install <source> [--yes]`: the preview and the question (`yes`: none), then the install. */
export async function installCommand(source: string, yes: boolean, knolo: SourceKnolo): Promise<CommandRun> {
	if (!yes && !knolo.interactive) return failed(NOT_INTERACTIVE);
	if (yes)
		return changeRun(
			await command(knolo, "plugin-install", { kind: "source", source, base: knolo.cwd, turnOn: [] }, CHANGE_MS),
		);
	const looked = await command(knolo, "plugin-look-up", { source, base: knolo.cwd }, CHANGE_MS);
	if (looked.kind === "failed") return failed(looked.why);
	// The control plugin's `SourcePreview`, from this install's server on the owner's own socket.
	const preview = looked.value as Preview;
	if (preview.kind === "listed") return { output: `${preview.source} is a plugin source already\n`, code: 0 };
	if (preview.kind !== "ready") return failed(`${preview.kind}: ${preview.why}`);
	const lines = previewLines(preview);
	process.stdout.write(`${lines.join("\n")}\n`);
	if (!(await knolo.confirm("Install? [y/N] "))) {
		// Declined: the looked-up copy goes now, not at its ticket's hour (nothing to say if that fails).
		await command(knolo, "plugin-cancel", { ticket: preview.ticket }, CHANGE_MS);
		return { output: "not installed\n", code: 1 };
	}
	return changeRun(
		await command(knolo, "plugin-install", { kind: "ticket", ticket: preview.ticket, turnOn: [] }, CHANGE_MS),
	);
}

/** `knolo-roam plugin remove|update|retry [<source>]`: the change and its lines. */
export async function changeCommand(
	name: "plugin-remove" | "plugin-update" | "plugin-retry",
	source: string | undefined,
	knolo: SourceKnolo,
): Promise<CommandRun> {
	// The source as written: its key, its label, or what added it (a relative folder from here).
	return changeRun(await command(knolo, name, source === undefined ? {} : { source, base: knolo.cwd }, CHANGE_MS));
}

/** `knolo-roam plugin check-updates|sources [--json]`: every source with its version and state (`check`: checked now). */
export async function rowsCommand(check: boolean, json: boolean, knolo: SourceKnolo): Promise<CommandRun> {
	const answered = await command(
		knolo,
		check ? "plugin-check-updates" : "plugin-sources",
		{},
		check ? CHECK_MS : LIST_MS,
	);
	if (answered.kind === "failed") return failed(answered.why);
	// The control plugin's `{ v: 1, sources: SourceRow[], lines }`, from this install's server on the owner's own socket.
	const { v, sources, lines } = answered.value as {
		readonly v: 1;
		readonly sources: readonly JsonValue[];
		readonly lines: readonly string[];
	};
	if (json) return { output: `${JSON.stringify({ v, sources })}\n`, code: 0 };
	return { output: lines.length === 0 ? "no plugin sources\n" : `${lines.join("\n")}\n`, code: 0 };
}

/** Command `name` with `args` on the Knolo: its answer, or why there is none. */
async function command(knolo: SourceKnolo, name: string, args: JsonValue, ms: number): Promise<Answered> {
	if (knolo.dataDir === undefined) return { kind: "failed", why: NOT_RUNNING };
	const reply = await knolo.ask(knolo.dataDir, { kind: "command", name, args }, ms);
	if (reply.kind === "none") return { kind: "failed", why: NOT_RUNNING };
	if (reply.kind !== "answered") return { kind: "failed", why: `the Knolo did not answer (${reply.kind})` };
	const { answer } = reply;
	switch (answer.kind) {
		case "answer":
			return answer;
		case "unknown":
			return { kind: "failed", why: `the Knolo has no ${name} command: its control plugin is off or older` };
		case "failed":
			return { kind: "failed", why: answer.error };
		default:
			return { kind: "failed", why: `the Knolo answered ${answer.kind}` };
	}
}

/** A change's run: its lines, exit 1 when it failed. */
function changeRun(answered: Answered): CommandRun {
	if (answered.kind === "failed") return failed(answered.why);
	// The control plugin's answer with `sourceAnswer`'s lines and verdict, from this install's server.
	const { lines, failed: wrong } = answered.value as { readonly lines: readonly string[]; readonly failed: boolean };
	return { output: lines.length === 0 ? "" : `${lines.join("\n")}\n`, code: wrong ? 1 : 0 };
}

/** A failure's run: its line, exit 1. */
function failed(why: string): CommandRun {
	return { output: `knolo-roam: ${why}\n`, code: 1 };
}

/** A preview as the command reads it (the control plugin's `SourcePreview`). */
type Preview =
	| {
			readonly kind: "ready";
			readonly ticket: string;
			readonly label: string;
			readonly artifact: Artifact;
			readonly plugins: readonly {
				readonly name: string;
				readonly title: string;
				readonly description: string;
				readonly version: string;
				readonly requires: readonly { readonly name: string; readonly state: string }[];
			}[];
			readonly warnings: readonly string[];
	  }
	| { readonly kind: "listed"; readonly source: string }
	| { readonly kind: "refused" | "failed"; readonly why: string };

/** A preview's lines: each plugin with its version and source, its description and requirements, then the warning. */
function previewLines(preview: Extract<Preview, { kind: "ready" }>): string[] {
	return [
		...preview.plugins.flatMap((plugin) => [
			`${plugin.title} (${plugin.name}) ${plugin.version}, from ${preview.label}`,
			...(plugin.description === "" ? [] : [`  ${plugin.description}`]),
			...plugin.requires.map(({ name, state }) => `  requires ${name} (${state})`),
		]),
		...preview.warnings.map((warning) => `warning: ${warning}`),
		"Its server code runs on this computer with access to all of this Knolo's data.",
	];
}
