import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { CONFIG_DIR_NAME, ENV_AGENT_DIR } from "../src/config.ts";
import { migrateLegacyConfigDirs } from "../src/migrations.ts";

describe("legacy .knolo config migration", () => {
	const tempDirs: string[] = [];
	const previousHome = process.env.HOME;
	const previousAgentDir = process.env[ENV_AGENT_DIR];

	afterEach(() => {
		for (const dir of tempDirs.splice(0)) {
			fs.rmSync(dir, { recursive: true, force: true });
		}
		if (previousHome === undefined) delete process.env.HOME;
		else process.env.HOME = previousHome;
		if (previousAgentDir === undefined) delete process.env[ENV_AGENT_DIR];
		else process.env[ENV_AGENT_DIR] = previousAgentDir;
	});

	function createTempDir(prefix: string): string {
		const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
		tempDirs.push(dir);
		return dir;
	}

	it("moves ~/.knolo/agent to ~/.knolo-agent/agent and leaves other Core state in ~/.knolo", () => {
		const home = createTempDir("knolo-agent-home-migrate-");
		process.env.HOME = home;
		delete process.env[ENV_AGENT_DIR];

		fs.mkdirSync(path.join(home, ".knolo", "agent"), { recursive: true });
		fs.writeFileSync(path.join(home, ".knolo", "agent", "settings.json"), "{}\n");
		fs.mkdirSync(path.join(home, ".knolo", "cache"), { recursive: true });
		fs.writeFileSync(path.join(home, ".knolo", "cache", "keep.txt"), "core\n");

		migrateLegacyConfigDirs(createTempDir("knolo-agent-cwd-"));

		expect(fs.existsSync(path.join(home, ".knolo", "agent"))).toBe(false);
		expect(fs.readFileSync(path.join(home, CONFIG_DIR_NAME, "agent", "settings.json"), "utf8")).toBe("{}\n");
		expect(fs.readFileSync(path.join(home, ".knolo", "cache", "keep.txt"), "utf8")).toBe("core\n");
	});

	it("moves project Agent config to .knolo-agent and leaves Core code-image files in .knolo", () => {
		const home = createTempDir("knolo-agent-home-project-");
		const cwd = createTempDir("knolo-agent-project-");
		process.env.HOME = home;
		process.env[ENV_AGENT_DIR] = path.join(home, "agent");

		fs.mkdirSync(path.join(cwd, ".knolo", "skills"), { recursive: true });
		fs.writeFileSync(path.join(cwd, ".knolo", "settings.json"), "{}\n");
		fs.writeFileSync(path.join(cwd, ".knolo", "workspace.knolo"), "pack");
		fs.writeFileSync(path.join(cwd, ".knolo", "workspace.pin.json"), "{}\n");

		migrateLegacyConfigDirs(cwd);

		expect(fs.readFileSync(path.join(cwd, CONFIG_DIR_NAME, "settings.json"), "utf8")).toBe("{}\n");
		expect(fs.existsSync(path.join(cwd, CONFIG_DIR_NAME, "skills"))).toBe(true);
		expect(fs.existsSync(path.join(cwd, ".knolo", "settings.json"))).toBe(false);
		expect(fs.readFileSync(path.join(cwd, ".knolo", "workspace.knolo"), "utf8")).toBe("pack");
		expect(fs.readFileSync(path.join(cwd, ".knolo", "workspace.pin.json"), "utf8")).toBe("{}\n");
	});

	it("does not create .knolo-agent when .knolo only holds Core code-image files", () => {
		const home = createTempDir("knolo-agent-home-core-");
		const cwd = createTempDir("knolo-agent-core-only-");
		process.env.HOME = home;
		process.env[ENV_AGENT_DIR] = path.join(home, "agent");

		fs.mkdirSync(path.join(cwd, ".knolo"), { recursive: true });
		fs.writeFileSync(path.join(cwd, ".knolo", "workspace.knolo"), "pack");

		migrateLegacyConfigDirs(cwd);

		expect(fs.existsSync(path.join(cwd, CONFIG_DIR_NAME))).toBe(false);
		expect(fs.readFileSync(path.join(cwd, ".knolo", "workspace.knolo"), "utf8")).toBe("pack");
	});
});
