// The files `knolo-roam plugin new` writes (writing-plugins.md, step 1): the counter recipe (`docs/recipes/rc-counter`,
// read from the running Knolo Roam's files) renamed for the new plugin, so the starter is the recipe CI type-checks and
// tests, beside what is written here: the manifest, the maker, the messages, `package.json`, the README, the CHANGELOG
// and the config files. Pure: the scaffold reads the recipe and writes the result.

import type { PluginName } from "@knolo/roam/v1";
import { NODE_ENGINE, TOOL_PINS } from "./pins.ts";

/** The new plugin as its files name it: its manifest name, title and description, all checked before. */
export type NewPluginNames = { readonly name: string; readonly title: string; readonly description: string };

/**
 * Which Knolo Roam the repository depends on: the published package, or a local release's tarballs (`--release
 * <release>`).
 */
export type KnoloRoamSource =
	| { readonly kind: "published"; readonly root: string; readonly version: string }
	| {
			readonly kind: "release";
			readonly root: string;
			readonly version: string;
			readonly spec: string;
			readonly overrides: Readonly<Record<string, string>>;
	  };

/**
 * The example plugin's names (`examples/hello`, `npm run examples:write`): what `knolo-roam plugin new` writes for them.
 */
export const HELLO = {
	// A literal that is a plugin name.
	name: "acme.hello" as PluginName,
	title: "Hello",
	description: "A starter plugin: a counter with a view.",
} as const;

/** The recipe's files the repository takes, by their path in the recipe and in the repository alike. */
export const RECIPE_FILES = [
	"contract.ts",
	"server.ts",
	"web.tsx",
	"test/server.test.ts",
	"test/counter-view.test.tsx",
] as const;

/** A file of `RECIPE_FILES`. */
export type RecipeFile = (typeof RECIPE_FILES)[number];

/** Where the recipe's files are below Knolo Roam's root. */
export const RECIPE_FOLDER = "docs/recipes/rc-counter";

/**
 * The repository's files for `names` against the Knolo Roam in `roam`, from the recipe's texts in `recipe`: each path
 * relative to the repository, sorted.
 */
export function repositoryFiles(
	names: NewPluginNames,
	roam: KnoloRoamSource,
	recipe: Readonly<Record<RecipeFile, string>>,
): ReadonlyMap<string, string> {
	const maker = makerName(names.name);
	const files = new Map<string, string>([
		[".gitignore", "node_modules/\n"],
		["CHANGELOG.md", "## [0.1.0]\n\n### Added\n\n- First version.\n"],
		["README.md", readme(names)],
		["biome.json", '{ "root": true, "extends": ["@knolo/roam/biome.plugin.json"] }\n'],
		["messages.ts", messages(maker)],
		["package.json", packageJson(names.name, roam)],
		["plugin.json", manifest(names)],
		["plugin.ts", pluginTs(names.name, maker)],
		["tsconfig.json", TSCONFIG],
	]);
	for (const file of RECIPE_FILES) files.set(file, renamed(recipe[file], names.name, maker));
	return new Map([...files].sort(([a], [b]) => (a < b ? -1 : 1)));
}

/** The maker's identifier for plugin `name`: its last part in camel case, then `Plugin` (`readingListPlugin`). */
export function makerName(name: string): string {
	const words = name.split(".").at(-1)!.split("-");
	return `${words[0]}${words
		.slice(1)
		.map((word) => word[0]!.toUpperCase() + word.slice(1))
		.join("")}Plugin`;
}

/** The title a plugin gets without one: its name's last part, dashes as spaces, the first letter upper (`Reading list`). */
export function derivedTitle(name: string): string {
	const words = name.split(".").at(-1)!.replaceAll("-", " ");
	return words[0]!.toUpperCase() + words.slice(1);
}

/** The recipe's names, each replaced at once (a new name may hold an old one): the plugin's, its maker's, its facet's. */
function renamed(text: string, name: string, maker: string): string {
	const replacements: Readonly<Record<string, string>> = {
		"acme.counter": name,
		counterPlugin: maker,
		// The page test's stand-in facet name: the manifest name, never the folder's (which may hold any character).
		'name: "rc-counter"': `name: ${JSON.stringify(name)}`,
	};
	return text.replace(RECIPE_NAMES, (found) => replacements[found]!);
}

/** The recipe's names `renamed` replaces. */
const RECIPE_NAMES = /acme\.counter|counterPlugin|name: "rc-counter"/g;

/** `README.md`: the title, the description, the commands that build and test it, and the license. */
function readme({ title, description }: NewPluginNames): string {
	return [
		`# ${title}`,
		"",
		`${description} Copy this folder, or start from`,
		"`knolo-roam plugin new`, when you write a Knolo Roam plugin. The recipe it",
		"follows is [rc-counter](../../docs/recipes/rc-counter/).",
		"",
		"## Develop",
		"",
		"```sh",
		"npm install --ignore-scripts",
		"npm run format",
		"npm run check",
		"npm test",
		"npm run test:page",
		"```",
		"",
		"## License",
		"",
		"Apache-2.0. See the repository [LICENSE](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/LICENSE).",
		"",
	].join("\n");
}

/** `plugin.json`: the manifest, its version the package's. */
function manifest({ name, title, description }: NewPluginNames): string {
	const fields = {
		$schema: "https://github.com/HiveForensics-AI/Knolo-Agents/schemas/knolo-roam-plugin.schema.json",
		name,
		version: "0.1.0",
		title,
		description,
	};
	return `${JSON.stringify(fields, null, "\t")}\n`;
}

/** `plugin.ts`: the maker, with a header saying why it is a module of its own. */
function pluginTs(name: string, maker: string): string {
	return [
		"// The maker of the plugin's names: each is `<name>.<short>` (writing-plugins.md, step 1). A module of its own that",
		"// imports nothing of the plugin's, so every file declaring a name imports it without a cycle.",
		"",
		'import { plugin } from "@knolo/roam/v1";',
		"",
		"// The maker of the plugin's names.",
		`export const ${maker} = plugin(${JSON.stringify(name)});`,
		"",
	].join("\n");
}

/**
 * The maker's module as the plugin's files import it. A constant, never spelled inside an import's text here: the
 * release build reads such text in a compiled module as an import of a file it must ship.
 */
const MAKER_MODULE = "./plugin.ts";

/** `messages.ts`: the recipe's keys, in English and German (a third party's plugin has no translations entry). */
function messages(maker: string): string {
	return [
		"// The plugin's texts people read: its ticks' labels, its kind's and view's titles, its button.",
		"",
		`import { ${maker} } from ${JSON.stringify(MAKER_MODULE)};`,
		"",
		`export const messages = ${maker}.messages({`,
		"\ten: {",
		'\t\tkindTitle: "Counter",',
		'\t\tview: "Count",',
		'\t\ttickRead: "Read",',
		'\t\ttickWrite: "Count",',
		'\t\tincrement: "+1",',
		"\t},",
		"\tde: {",
		'\t\tkindTitle: "Zähler",',
		'\t\tview: "Stand",',
		'\t\ttickRead: "Lesen",',
		'\t\ttickWrite: "Zählen",',
		'\t\tincrement: "+1",',
		"\t},",
		"});",
		"",
	].join("\n");
}

/** `tsconfig.json`: Knolo Roam's tsconfig base, over the repository's flat files and its tests. */
const TSCONFIG = `{
	"extends": "@knolo/roam/tsconfig.plugin.json",
	"include": ["*.ts", "*.tsx", "test/**/*"]
}
`;

/** The scripts: format, check (tsc, Biome, `knolo-roam plugin check`), the server tests and the page tests. */
const SCRIPTS = {
	format: "biome check --write .",
	check: "tsc -p . && biome check --error-on-warnings . && knolo-roam plugin check .",
	test: 'node --disable-warning=ExperimentalWarning --import @knolo/roam/v1/testing/register --test --test-timeout=120000 "test/*.test.ts"',
	"test:page":
		'node --disable-warning=ExperimentalWarning --import @knolo/roam/v1/testing/page --test --test-timeout=120000 --test-force-exit "test/*.test.tsx"',
};

/**
 * `package.json`: the plugin's name with `.` as `-` (the author scopes it before publishing), its contract exported,
 * `@knolo/roam` a peer (`^` its version: `/v1` changes only by a `/v2`) and an exact dev dependency (a
 * release's tarball with its workspace packages as `overrides`), the tools Knolo Roam is checked with.
 */
function packageJson(name: string, roam: KnoloRoamSource): string {
	const fields = {
		name: name.replaceAll(".", "-"),
		version: "0.1.0",
		type: "module",
		exports: { "./contract": "./contract.ts" },
		engines: { node: NODE_ENGINE },
		peerDependencies: { "@knolo/roam": `^${roam.version}` },
		devDependencies: { "@knolo/roam": roam.kind === "release" ? roam.spec : roam.version, ...TOOL_PINS },
		...(roam.kind === "release" ? { overrides: roam.overrides } : {}),
		scripts: SCRIPTS,
	};
	return `${JSON.stringify(fields, null, "\t")}\n`;
}
