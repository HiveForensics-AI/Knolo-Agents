import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const codingAgentName = "@knolo/agent";

export function smokeTestCodingAgent(directory, runtime = process.execPath) {
	const packageDir = join(directory, "node_modules", codingAgentName);
	const manifest = JSON.parse(readFileSync(join(packageDir, "package.json"), "utf8"));
	const home = mkdtempSync(join(tmpdir(), "knolo-agent-smoke-home-"));
	const entry = join(directory, "coding-agent-smoke.mjs");
	const env = {
		PATH: process.env.PATH,
		HOME: home,
		USERPROFILE: home,
		APPDATA: home,
		LOCALAPPDATA: home,
		XDG_CONFIG_HOME: home,
		XDG_CACHE_HOME: home,
		KNOLO_CODING_AGENT_DIR: join(home, ".knolo-agent", "agent"),
		KNOLO_OFFLINE: "1",
	};
	for (const name of ["SystemRoot", "SYSTEMROOT", "WINDIR", "COMSPEC", "PATHEXT"]) {
		if (process.env[name]) env[name] = process.env[name];
	}
	try {
		const examplePath = join(packageDir, "examples/extensions/subagent/index.ts");
		const packedExample = existsSync(examplePath);
		writeFileSync(
			entry,
			`import assert from "node:assert/strict";
import { ${packedExample ? "cpSync, " : ""}readFileSync } from "node:fs";
import { join } from "node:path";
${packedExample ? 'import { pathToFileURL } from "node:url";\n' : ""}import { ${packedExample ? "attachJsonlLineReader, " : ""}createAgentSession, SessionManager, ModelRuntime } from "${codingAgentName}";
assert.equal(typeof createAgentSession, "function");
assert.equal(typeof SessionManager.inMemory, "function");
assert.equal(typeof ModelRuntime.create, "function");
${
	packedExample
		? `assert.equal(typeof attachJsonlLineReader, "function");
const exampleDir = join(${JSON.stringify(packageDir)}, "examples/extensions/subagent");
const example = readFileSync(join(exampleDir, "index.ts"), "utf8");
assert.match(example, /from "@knolo\\/agent"/);
assert.match(example, /attachJsonlLineReader/);
const copiedExample = join(${JSON.stringify(directory)}, "packed-subagent-example");
cpSync(exampleDir, copiedExample, { recursive: true });
await import(pathToFileURL(join(copiedExample, "index.ts")).href);`
		: ""
}
`,
		);
		execFileSync(runtime, packedExample ? ["--experimental-strip-types", entry] : [entry], {
			cwd: directory,
			env,
			stdio: ["inherit", "pipe", "pipe"],
			timeout: 30_000,
		});
		for (const cli of new Set([manifest.bin["knolo-agent"], "dist/cli.js"])) {
			const output = execFileSync(runtime, [join(packageDir, cli), "--version"], {
				cwd: directory,
				encoding: "utf8",
				env,
				stdio: ["inherit", "pipe", "pipe"],
				timeout: 30_000,
			});
			if (output.trim() !== manifest.version) throw new Error(`Unexpected version from ${cli}: ${output}`);
		}
	} finally {
		rmSync(entry, { force: true });
		rmSync(join(directory, "packed-subagent-example"), { recursive: true, force: true });
		rmSync(home, { recursive: true, force: true });
	}
	console.log(`Coding-agent policy smoke tests passed (${runtime}).`);
}
