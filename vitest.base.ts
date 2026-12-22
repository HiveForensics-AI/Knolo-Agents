import { globSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export const workspaceSourcePaths = {
	chordIndex: fileURLToPath(new URL("./packages/chord/src/index.ts", import.meta.url)),
	chordContext: fileURLToPath(new URL("./packages/chord/src/context/index.ts", import.meta.url)),
	chordDelta: fileURLToPath(new URL("./packages/chord/src/delta/index.ts", import.meta.url)),
	chordJson: fileURLToPath(new URL("./packages/chord/src/json.ts", import.meta.url)),
	chordWatch: fileURLToPath(new URL("./packages/chord/src/watch.ts", import.meta.url)),
	chordOutput: fileURLToPath(new URL("./packages/chord/src/output.ts", import.meta.url)),
	chordSqlite: fileURLToPath(new URL("./packages/chord/src/sqlite/index.ts", import.meta.url)),
	chordSqliteNode: fileURLToPath(new URL("./packages/chord/src/sqlite/node.ts", import.meta.url)),
	chordSqliteCloudflare: fileURLToPath(new URL("./packages/chord/src/sqlite/cloudflare.ts", import.meta.url)),
	chordTelemetrySqlite: fileURLToPath(new URL("./packages/chord/src/telemetry-sqlite/index.ts", import.meta.url)),
	chordHttp: fileURLToPath(new URL("./packages/chord/src/node/http/index.ts", import.meta.url)),
	chordWorkers: fileURLToPath(new URL("./packages/chord/src/node/workers/index.ts", import.meta.url)),
	chordPlugins: fileURLToPath(new URL("./packages/chord/src/node/plugins/index.ts", import.meta.url)),
	chordPluginsRuntime: fileURLToPath(new URL("./packages/chord/src/node/plugins/runtime.ts", import.meta.url)),
	chordApp: fileURLToPath(new URL("./packages/chord/src/node/app/index.ts", import.meta.url)),
	chordWeb: fileURLToPath(new URL("./packages/chord/src/web/index.ts", import.meta.url)),
	chordSurfaces: fileURLToPath(new URL("./packages/chord/src/node/surfaces/index.ts", import.meta.url)),
	chordReact: fileURLToPath(new URL("./packages/chord/src/react/index.ts", import.meta.url)),
	chordTui: fileURLToPath(new URL("./packages/chord/src/tui/index.ts", import.meta.url)),
	chordTuiLauncher: fileURLToPath(new URL("./packages/chord/src/node/tui/index.ts", import.meta.url)),
	telemetryIndex: fileURLToPath(new URL("./packages/telemetry/src/index.ts", import.meta.url)),
	telemetryTesting: fileURLToPath(new URL("./packages/telemetry/src/testing/index.ts", import.meta.url)),
	mcpIndex: fileURLToPath(new URL("./packages/mcp/src/index.ts", import.meta.url)),
	mcpConfigSchema: fileURLToPath(new URL("./packages/mcp/src/config-schema.ts", import.meta.url)),
	mcpOAuth: fileURLToPath(new URL("./packages/mcp/src/oauth/index.ts", import.meta.url)),
	mcpTesting: fileURLToPath(new URL("./packages/mcp/src/testing/index.ts", import.meta.url)),
	aiIndex: fileURLToPath(new URL("./packages/ai/src/index.ts", import.meta.url)),
	aiCompat: fileURLToPath(new URL("./packages/ai/src/compat.ts", import.meta.url)),
	aiModels: fileURLToPath(new URL("./packages/ai/src/models.ts", import.meta.url)),
	aiOAuth: fileURLToPath(new URL("./packages/ai/src/oauth.ts", import.meta.url)),
	aiApi: fileURLToPath(new URL("./packages/ai/src/api", import.meta.url)),
	aiProviders: fileURLToPath(new URL("./packages/ai/src/providers", import.meta.url)),
	aiUtils: fileURLToPath(new URL("./packages/ai/src/utils", import.meta.url)),
	agentIndex: fileURLToPath(new URL("./packages/agent/src/index.ts", import.meta.url)),
	codemodeIndex: fileURLToPath(new URL("./packages/codemode/src/index.ts", import.meta.url)),
	codemodeDeclarations: fileURLToPath(new URL("./packages/codemode/src/declarations.ts", import.meta.url)),
	codemodeDiscovery: fileURLToPath(new URL("./packages/codemode/src/discovery.ts", import.meta.url)),
	codemodeSource: fileURLToPath(new URL("./packages/codemode/src/source.ts", import.meta.url)),
	codingAgentIndex: fileURLToPath(new URL("./packages/coding-agent/src/index.ts", import.meta.url)),
	tuiIndex: fileURLToPath(new URL("./packages/tui/src/index.ts", import.meta.url)),
} as const;

/**
 * The test files under `root` matching `include` that need a fresh module graph: those that mock modules
 * (`vi.mock`, `vi.doMock`), whose mocks a worker shared by several files (`isolate: false`) would keep for the files
 * after them, and those that say so in a line `// vitest: isolated (<why>)` (they rely on module state no other file
 * touched). They run isolated in a project of their own and the rest share workers; a file moves by itself.
 */
export function isolatedTestFiles(root: string, include: readonly string[]): string[] {
	return globSync([...include], { cwd: root, exclude: (file) => file.includes("node_modules") }).filter((file) =>
		/\bvi\.(?:mock|doMock)\(|^\/\/ vitest: isolated\b/m.test(readFileSync(`${root}/${file}`, "utf8")),
	);
}

/** The setup file that resets the process between test files sharing a worker (`vitest.shared-setup.ts`). */
export const SHARED_WORKER_SETUP = fileURLToPath(new URL("./vitest.shared-setup.ts", import.meta.url));

export default defineConfig({
	resolve: {
		alias: [
			{ find: /^@knolo\/chord$/, replacement: workspaceSourcePaths.chordIndex },
			{ find: /^@knolo\/chord\/context$/, replacement: workspaceSourcePaths.chordContext },
			{ find: /^@knolo\/chord\/delta$/, replacement: workspaceSourcePaths.chordDelta },
			{ find: /^@knolo\/chord\/json$/, replacement: workspaceSourcePaths.chordJson },
			{ find: /^@knolo\/chord\/watch$/, replacement: workspaceSourcePaths.chordWatch },
			{ find: /^@knolo\/chord\/output$/, replacement: workspaceSourcePaths.chordOutput },
			{ find: /^@knolo\/chord\/sqlite$/, replacement: workspaceSourcePaths.chordSqlite },
			{ find: /^@knolo\/chord\/sqlite\/node$/, replacement: workspaceSourcePaths.chordSqliteNode },
			{ find: /^@knolo\/chord\/sqlite\/cloudflare$/, replacement: workspaceSourcePaths.chordSqliteCloudflare },
			{ find: /^@knolo\/chord\/telemetry-sqlite$/, replacement: workspaceSourcePaths.chordTelemetrySqlite },
			{ find: /^@knolo\/chord\/http$/, replacement: workspaceSourcePaths.chordHttp },
			{ find: /^@knolo\/chord\/workers$/, replacement: workspaceSourcePaths.chordWorkers },
			{ find: /^@knolo\/chord\/plugins$/, replacement: workspaceSourcePaths.chordPlugins },
			{ find: /^@knolo\/chord\/plugins\/runtime$/, replacement: workspaceSourcePaths.chordPluginsRuntime },
			{ find: /^@knolo\/chord\/app$/, replacement: workspaceSourcePaths.chordApp },
			{ find: /^@knolo\/chord\/web$/, replacement: workspaceSourcePaths.chordWeb },
			{ find: /^@knolo\/chord\/surfaces$/, replacement: workspaceSourcePaths.chordSurfaces },
			{ find: /^@knolo\/chord\/react$/, replacement: workspaceSourcePaths.chordReact },
			{ find: /^@knolo\/chord\/tui$/, replacement: workspaceSourcePaths.chordTui },
			{ find: /^@knolo\/chord\/tui\/launcher$/, replacement: workspaceSourcePaths.chordTuiLauncher },
			{ find: /^@knolo\/telemetry$/, replacement: workspaceSourcePaths.telemetryIndex },
			{ find: /^@knolo\/telemetry\/testing$/, replacement: workspaceSourcePaths.telemetryTesting },
			{ find: /^@knolo\/mcp-client$/, replacement: workspaceSourcePaths.mcpIndex },
			{ find: /^@knolo\/mcp-client\/config-schema$/, replacement: workspaceSourcePaths.mcpConfigSchema },
			{ find: /^@knolo\/mcp-client\/oauth$/, replacement: workspaceSourcePaths.mcpOAuth },
			{ find: /^@knolo\/mcp-client\/testing$/, replacement: workspaceSourcePaths.mcpTesting },
			{ find: /^@knolo\/ai$/, replacement: workspaceSourcePaths.aiIndex },
			{ find: /^@knolo\/ai\/compat$/, replacement: workspaceSourcePaths.aiCompat },
		{ find: /^@knolo\/ai\/models$/, replacement: workspaceSourcePaths.aiModels },
			{ find: /^@knolo\/ai\/oauth$/, replacement: workspaceSourcePaths.aiOAuth },
			{
				find: /^@knolo\/ai\/utils\/(.+)$/,
				replacement: `${workspaceSourcePaths.aiUtils}/$1.ts`,
			},
			{
				find: /^@knolo\/ai\/api\/(.+)$/,
				replacement: `${workspaceSourcePaths.aiApi}/$1.ts`,
			},
			{
				find: /^@knolo\/ai\/providers\/(.+)$/,
				replacement: `${workspaceSourcePaths.aiProviders}/$1.ts`,
			},
			{ find: /^@knolo\/agent-core$/, replacement: workspaceSourcePaths.agentIndex },
			{ find: /^@knolo\/codemode$/, replacement: workspaceSourcePaths.codemodeIndex },
			{ find: /^@knolo\/codemode\/declarations$/, replacement: workspaceSourcePaths.codemodeDeclarations },
			{ find: /^@knolo\/codemode\/discovery$/, replacement: workspaceSourcePaths.codemodeDiscovery },
			{ find: /^@knolo\/codemode\/source$/, replacement: workspaceSourcePaths.codemodeSource },
			{ find: /^@knolo\/tui$/, replacement: workspaceSourcePaths.tuiIndex },
		],
	},
});
