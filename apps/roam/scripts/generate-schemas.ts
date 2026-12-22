// The published schemas of Knolo Roam's own files (target §28; `npm run generate:schemas`): `knolo-roam.schema.json` for a
// Knolo's own `knolo.json`, `knolo-roam-admin.schema.json` for the device policy's, generated from the schemas the config reader
// checks with, `knolo-roam-keys.schema.json` for a `keybindings.json` of either layer, from the commands plugin's strict
// shape of its entries (the reader takes the entries raw and the plugin checks each, so one bad entry never drops the
// file), and `knolo-roam-plugin.schema.json` for a plugin's `plugin.json` (the manifest as written,
// `src/plugin-manifest.ts`), as knolo's own (`packages/coding-agent/scripts/generate-schemas.ts`): draft 2020-12, `$id` on
// Knolo Agents, a "generated" comment. Committed in `schemas/` and shipped in the package; `test/schemas.test.ts` keeps them
// equal to what this renders.

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Schema } from "@knolo/chord";
import { StoredChangesSchema } from "../plugins/commands/own.ts";
import { AdminKnoloConfig, KnoloConfig } from "../src/config/knolo-config.ts";
import { PluginManifestFile } from "../src/plugin-manifest.ts";

const SCHEMA_BASE = "https://github.com/HiveForensics-AI/Knolo-Agents/schemas";
const DRAFT = "https://json-schema.org/draft/2020-12/schema";
const GENERATED =
	"This file is generated from TypeScript source. Do not edit it manually; run npm run generate:schemas.";

/**
 * Each schema by its file. A file's `$schema` key is allowed (the reader drops it before checking); the device
 * policy's `radius` is left out: the reader declares it only to refuse it with its own text.
 */
const SCHEMAS: Readonly<Record<string, Schema>> = {
	"knolo-roam.schema.json": withSchemaKey(KnoloConfig),
	"knolo-roam-admin.schema.json": withSchemaKey(withoutProperty(AdminKnoloConfig, "radius")),
	"knolo-roam-plugin.schema.json": withSchemaKey(PluginManifestFile),
	"knolo-roam-keys.schema.json": withSchemaKey(StoredChangesSchema),
};

/** The schemas' files, by name, as this script writes them. */
export function renderSchemas(): ReadonlyMap<string, string> {
	const rendered = new Map<string, string>();
	for (const [file, schema] of Object.entries(SCHEMAS)) {
		const text = JSON.stringify(
			{ $schema: DRAFT, $id: `${SCHEMA_BASE}/${file}`, $comment: GENERATED, ...schema },
			null,
			2,
		);
		rendered.set(file, `${text}\n`);
	}
	return rendered;
}

/**
 * `schema` with a `$schema` string property beside its own; a map's key patterns (`patternProperties`) skip it, else
 * the `$schema` string would have to be an entry too.
 */
function withSchemaKey(schema: Schema): Schema {
	const properties = (schema.properties ?? {}) as Record<string, Schema>;
	const patterns = schema.patternProperties as Record<string, Schema> | undefined;
	const others =
		patterns === undefined
			? {}
			: {
					patternProperties: Object.fromEntries(
						Object.entries(patterns).map(([pattern, entry]) => [`(?!^\\$schema$)${pattern}`, entry]),
					),
				};
	return { ...schema, ...others, properties: { $schema: { type: "string" }, ...properties } };
}

/** `schema` without its property `name`. */
function withoutProperty(schema: Schema, name: string): Schema {
	const { [name]: _left, ...properties } = (schema.properties ?? {}) as Record<string, Schema>;
	return { ...schema, properties };
}

if (import.meta.main) {
	const folder = fileURLToPath(new URL("../schemas/", import.meta.url));
	mkdirSync(folder, { recursive: true });
	for (const [file, text] of renderSchemas()) {
		writeFileSync(join(folder, file), text);
		console.log(`Generated apps/roam/schemas/${file}`);
	}
}
