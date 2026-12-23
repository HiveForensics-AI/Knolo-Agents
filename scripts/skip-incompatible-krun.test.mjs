import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const skipScript = fileURLToPath(new URL("../nix/skip-incompatible-krun.mjs", import.meta.url));

async function writeJson(path, value) {
	await writeFile(path, `${JSON.stringify(value, null, 2)}\n`);
}

test("removes krun runners that cannot install on this host before npm ci", async () => {
	const root = await mkdtemp(join(tmpdir(), "knolo-skip-krun-"));
	try {
		await mkdir(join(root, "packages/sandbox"), { recursive: true });
		await mkdir(join(root, "packages/sandbox-krun-darwin-arm64"), { recursive: true });
		await mkdir(join(root, "packages/sandbox-krun-linux-x64"), { recursive: true });
		await writeJson(join(root, "packages/sandbox/package.json"), {
			name: "@knolo/sandbox",
			optionalDependencies: {
				"@knolo/sandbox-krun-runner-darwin-arm64": "0.14.0",
				"@knolo/sandbox-krun-runner-linux-x64": "0.14.0",
			},
		});
		await writeJson(join(root, "package-lock.json"), {
			packages: {
				"packages/sandbox": {
					optionalDependencies: {
						"@knolo/sandbox-krun-runner-darwin-arm64": "0.14.0",
						"@knolo/sandbox-krun-runner-linux-x64": "0.14.0",
					},
				},
				"packages/sandbox-krun-darwin-arm64": { name: "@knolo/sandbox-krun-runner-darwin-arm64" },
				"packages/sandbox-krun-linux-x64": { name: "@knolo/sandbox-krun-runner-linux-x64" },
				"node_modules/@knolo/sandbox-krun-runner-darwin-arm64": { resolved: "packages/sandbox-krun-darwin-arm64" },
				"node_modules/@knolo/sandbox-krun-runner-linux-x64": { resolved: "packages/sandbox-krun-linux-x64" },
			},
		});

		const result = spawnSync(process.execPath, [skipScript], { cwd: root, encoding: "utf8" });
		assert.equal(result.status, 0, result.stderr);

		const sandbox = JSON.parse(await readFile(join(root, "packages/sandbox/package.json"), "utf8"));
		const lock = JSON.parse(await readFile(join(root, "package-lock.json"), "utf8"));
		const hostOs = process.platform;
		const hostCpu = process.arch === "x64" ? "x64" : process.arch;
		const keepDarwin = hostOs === "darwin" && hostCpu === "arm64";
		const keepLinux = hostOs === "linux" && hostCpu === "x64";

		assert.equal(
			Boolean(sandbox.optionalDependencies["@knolo/sandbox-krun-runner-darwin-arm64"]),
			keepDarwin,
		);
		assert.equal(
			Boolean(sandbox.optionalDependencies["@knolo/sandbox-krun-runner-linux-x64"]),
			keepLinux,
		);
		assert.equal(Boolean(lock.packages["packages/sandbox-krun-darwin-arm64"]), keepDarwin);
		assert.equal(Boolean(lock.packages["packages/sandbox-krun-linux-x64"]), keepLinux);
	} finally {
		await rm(root, { recursive: true, force: true });
	}
});
