import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { envPathsOn, knoloFoldersOn, remoteToolsDir, remoteUploadsDir } from "../src/paths.ts";

/** The layout's shared fixture (docs/paths.md), which the daemon's and Knolo Roam's tests check too. */
type Fixture = {
	cases: {
		name: string;
		platform: NodeJS.Platform;
		home: string;
		env: Record<string, string>;
		expect: {
			knolo: { config: string; data: string; state: string; cache: string };
			env: { data: string; state: string };
			tools: string;
			uploads: string;
		};
	}[];
};

const fixture = JSON.parse(readFileSync(new URL("../docs/platform-paths.json", import.meta.url), "utf8")) as Fixture;

// Each case of the fixture: knolo-env's folders exactly, and a Knolo's folders one name below the family folder of their kind
// (Knolo Roam checks the names below).
for (const { name, platform, home, env, expect: expected } of fixture.cases)
	describe(name, () => {
		it("envPathsOn", () => {
			expect(envPathsOn(platform, env, home)).toEqual({
				...expected.env,
				tools: expected.tools,
				uploads: expected.uploads,
			});
		});

		it("knoloFoldersOn", () => {
			const folders = knoloFoldersOn(platform, env, home);
			const separator = platform === "win32" ? "\\" : "/";
			for (const kind of ["config", "data", "state", "cache"] as const) {
				const path = expected.knolo[kind];
				expect(path.slice(0, folders[kind].length), kind).toBe(folders[kind]);
				// "", the Knolos' folder, the Knolo's name.
				expect(path.slice(folders[kind].length).split(separator), kind).toHaveLength(3);
			}
		});
	});

describe("remoteToolsDir", () => {
	it.each<[string, Parameters<typeof remoteToolsDir>[0], string]>([
		["macOS", { platform: "darwin", home: "/Users/ada" }, "/Users/ada/Library/Application Support/Knolo/tools"],
		["Linux", { platform: "linux", home: "/home/ada" }, "/home/ada/.local/share/knolo/tools"],
		["Android", { platform: "android", home: "/h" }, "/h/.local/share/knolo/tools"],
		["Windows", { platform: "windows", home: "C:\\Users\\ada" }, "C:\\Users\\ada\\AppData\\Local\\Knolo\\tools"],
		[
			"Windows, LOCALAPPDATA",
			{ platform: "windows", home: "C:\\Users\\ada", dataHome: "D:\\Local" },
			"D:\\Local\\Knolo\\tools",
		],
	])("%s", (_name, remote, tools) => {
		expect(remoteToolsDir(remote)).toBe(tools);
	});
});

describe("remoteUploadsDir", () => {
	it.each<[string, Parameters<typeof remoteUploadsDir>[0], string]>([
		["macOS", { os: "macos", home: "/Users/ada" }, "/Users/ada/Library/Application Support/Knolo/uploads"],
		["Linux", { os: "linux", home: "/home/ada" }, "/home/ada/.local/share/knolo/uploads"],
		["Android", { os: "android", home: "/h" }, "/h/.local/share/knolo/uploads"],
		["Windows", { os: "windows", home: "C:\\Users\\ada" }, "C:\\Users\\ada\\AppData\\Local\\Knolo\\uploads"],
		[
			"Windows, LOCALAPPDATA",
			{ os: "windows", home: "C:\\Users\\ada", dataHome: "D:\\Local" },
			"D:\\Local\\Knolo\\uploads",
		],
		[
			"Windows, LOCALAPPDATA not absolute",
			{ os: "windows", home: "C:\\Users\\ada", dataHome: "Local" },
			"C:\\Users\\ada\\AppData\\Local\\Knolo\\uploads",
		],
	])("%s", (_name, info, uploads) => {
		expect(remoteUploadsDir(info)).toBe(uploads);
	});
});
