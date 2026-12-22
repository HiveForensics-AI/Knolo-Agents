// The base's files: which Knolo a command line names, where it keeps its files by kind and its plugin roots, private
// files and stores. A Knolo's directories and stores are made private at every open (directories 0700, files 0600): the
// data directory holds the sign-ins and the sockets, the state directory the server's log, the cache directory code
// Node runs. The plugin roots and the folders holding them hold plugin code the server runs: checked, never changed
// (the family folder is the person's own).
//
// Where each kind goes is the platform's convention, stated once for every Knolo tool in knolo-env's `docs/paths.md`. On
// macOS no variable is read: an app started from Finder does not see a shell's variables, and the command and the Mac
// app must find one Knolo in one place.

import { randomBytes } from "node:crypto";
import type { Stats } from "node:fs";
import { chmod, lstat, mkdir, open, readdir, readFile, realpath, rename, rm, stat, unlink } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join, parse, posix, resolve, win32 } from "node:path";
import { type ChordStore, openStore, type StoreOptions, sqliteBackend } from "@knolo/chord";
import { flushDir } from "@knolo/chord/app/files";
import type { Context } from "@knolo/chord/context";
import { openNodeSqliteDatabase } from "@knolo/chord/sqlite/node";
import { knoloFoldersOn } from "@knolo/env";
import type { EpochMs } from "./api/v1/shared/ids.ts";
import { knoloOwners, userPrivateGroup } from "./config/places.ts";
import { distrust } from "./config/trust.ts";
import { checkSocketPaths } from "./local-socket.ts";

/** Which Knolo a command line names: `--knolo <name>`, `--dir <path>`, or neither (the default Knolo). */
export type KnoloChoice = { readonly knolo?: string; readonly dir?: string };

/** The kinds of a Knolo's files, each in the folder its platform puts that kind (`KnoloDirs`). */
export type FileKind = "config" | "data" | "state" | "cache";

/**
 * Where a Knolo keeps its files, by kind, and the plugin roots it loads. `--dir` puts them all in one directory
 * (`inOneDirectory`).
 */
export type KnoloDirs = {
	/**
	 * What a person writes for this Knolo: `knolo.json`, its other config files and the plugin root `plugins/`. A logical path
	 * (never made real: a folder that is a link into a store is read through its chain at each read), never made or
	 * changed by Knolo Roam.
	 */
	readonly config: string;
	/**
	 * The plugin roots the Knolo loads, most specific first: its own config's `plugins/`, then the family folder's, which
	 * every Knolo of this machine loads (`~/.config/knolo/plugins`); with `--dir` its own alone. Chord takes a plugin of one
	 * name from the first root that has it, so of two the Knolo's own loads.
	 */
	readonly plugins: readonly string[];
	/** The stores, the sign-ins and the sockets: the machine's own, private. */
	readonly data: string;
	/** The background server's log, `logs/server.log`. */
	readonly state: string;
	/** What can be made again: Node's compile cache for the workers, `node/`. */
	readonly cache: string;
};

/** The variable that moves each kind's base directory on Linux and every other POSIX system but macOS. */
export const XDG_VARIABLES: Readonly<Record<FileKind, string>> = {
	config: "XDG_CONFIG_HOME",
	data: "XDG_DATA_HOME",
	state: "XDG_STATE_HOME",
	cache: "XDG_CACHE_HOME",
};

/** The default Knolo's name. */
export const DEFAULT_KNOLO = "default";

/** The default Knolo's port. Every other Knolo takes a free one at its first start and keeps it. */
export const DEFAULT_PORT = 8799;

/** Whether `name` can name a Knolo: lower case letters, digits, `-` and `_`, at most 32. */
export function isKnoloName(name: string): boolean {
	return /^[a-z0-9][a-z0-9_-]{0,31}$/.test(name);
}

/** The directories of the Knolo `choice` names on this machine (`knoloDirsOn`), or the one directory of `--dir`. */
export function dirsOf(choice: KnoloChoice): KnoloDirs {
	if (choice.dir !== undefined) return inOneDirectory(resolve(choice.dir));
	return knoloDirsOn(process.platform, process.env, homedir(), choice.knolo ?? DEFAULT_KNOLO);
}

/**
 * The plugin sources' folders in the Knolo's data directory `dataDir`: the root of one link per source (a plugin root),
 * and the copies outside every root. Private, not in a backup (a restore fetches what its records name).
 */
export function sourceDirs(dataDir: string): { readonly sources: string; readonly copies: string } {
	return { sources: join(dataDir, "plugin-sources"), copies: join(dataDir, "plugin-copies") };
}

/** The background server's log in the Knolo's state directory `stateDir`. */
export function serverLog(stateDir: string): string {
	return join(stateDir, "logs", "server.log");
}

/**
 * A Knolo kept in the one directory `dir` (`--dir`, a test's server): its log in `logs/`, its cache in `cache/`, its own
 * plugin root alone (a Knolo in one directory is self-contained).
 */
export function inOneDirectory(dir: string): KnoloDirs {
	return { config: dir, plugins: [join(dir, "plugins")], data: dir, state: dir, cache: join(dir, "cache") };
}

/**
 * The directories of the Knolo named `name` on `platform` for the user whose home is `home`: `<knolosDirsOn>/<name>`, and its
 * plugin roots: its config's, then the family folder's (`knoloFoldersOn`).
 */
export function knoloDirsOn(platform: NodeJS.Platform, env: NodeJS.ProcessEnv, home: string, name: string): KnoloDirs {
	const folders = knolosDirsOn(platform, env, home);
	const path = platform === "win32" ? win32 : posix;
	const config = path.join(folders.config, name);
	return {
		config,
		plugins: [path.join(config, "plugins"), path.join(knoloFoldersOn(platform, env, home).config, "plugins")],
		data: path.join(folders.data, name),
		state: path.join(folders.state, name),
		cache: path.join(folders.cache, name),
	};
}

/**
 * The folders the Knolos on `platform` keep their files in, by kind, for the user whose home is `home`, in knolo-env's family
 * folders (`knoloFoldersOn`, its `docs/paths.md`): the config in the servers' folder, which holds the Knolos' folders alone,
 * `server`; the rest in `knolos` (the names below the family folders are lower case on every system).
 */
export function knolosDirsOn(
	platform: NodeJS.Platform,
	env: NodeJS.ProcessEnv,
	home: string,
): Readonly<Record<FileKind, string>> {
	const folders = knoloFoldersOn(platform, env, home);
	const path = platform === "win32" ? win32 : posix;
	return {
		config: path.join(folders.config, "server"),
		data: path.join(folders.data, "knolos"),
		state: path.join(folders.state, "knolos"),
		cache: path.join(folders.cache, "knolos"),
	};
}

/**
 * The Knolos of this machine: every directory with a Knolo's name in the Knolos' data folder, by name, with its directories.
 * No folder is no Knolo; a folder Knolo Roam cannot read fails, never taken for no Knolo.
 */
export async function knolos(): Promise<{ readonly name: string; readonly dirs: KnoloDirs }[]> {
	const root = knolosDirsOn(process.platform, process.env, homedir()).data;
	const entries = await readdir(root, { withFileTypes: true }).catch((error: NodeJS.ErrnoException) => {
		if (error.code === "ENOENT") return [];
		throw new Error(`knolo-roam: cannot list the Knolos in ${root}: ${error.message}`);
	});
	return entries
		.filter((entry) => entry.isDirectory() && isKnoloName(entry.name))
		.map((entry) => ({ name: entry.name, dirs: dirsOf({ knolo: entry.name }) }))
		.sort((a, b) => a.name.localeCompare(b.name));
}

/** The file in the data directory that keeps the port a Knolo picked (outside `server/`, which a restore replaces). */
export const PICKED_PORT_FILE = "port.json";

/**
 * The port the Knolo with the data directory `dataDir` picked at its first start without a declared one
 * (`<data>/port.json`); `undefined` before.
 */
export async function pickedPort(dataDir: string): Promise<number | undefined> {
	const path = join(dataDir, PICKED_PORT_FILE);
	const text = await readFile(path, "utf8").catch((error: NodeJS.ErrnoException) => {
		if (error.code === "ENOENT") return undefined;
		throw error;
	});
	if (text === undefined) return undefined;
	// A trust boundary: a file in the data directory, which its owner may edit.
	const { port } = JSON.parse(text) as { readonly port?: unknown };
	if (!(typeof port === "number" && Number.isInteger(port) && port > 0 && port <= 65535)) {
		throw new Error(`knolo-roam: ${path}: "port" must be a port number`);
	}
	return port;
}

/** Keeps `port` as the port the Knolo with the data directory `dataDir` picked, before the server says it listens. */
export async function keepPickedPort(dataDir: string, port: number): Promise<void> {
	await writePrivate(join(dataDir, PICKED_PORT_FILE), JSON.stringify({ port }, null, "\t"));
}

/**
 * The port a Knolo with the opened data directory `dataDir` listens on when nothing declares one: its picked port, else
 * 8799 for the default Knolo and 0 (a free one, then kept) for others. The default Knolo is known by its data directory's real
 * path: a home reached through a link is still the home.
 */
export async function undeclaredPort(dataDir: string): Promise<{ readonly port: number; readonly picked: boolean }> {
	const picked = await pickedPort(dataDir);
	if (picked !== undefined) return { port: picked, picked: true };
	const defaultData = dirsOf({}).data;
	const defaultDir = await realpath(defaultData).catch(() => defaultData);
	return { port: dataDir === defaultDir ? DEFAULT_PORT : 0, picked: false };
}

/**
 * How a Knolo's directories are made the owner's alone on this system, chosen once (`POSIX_DIRS`, `WINDOWS_DIRS`): the
 * three ways a command opens or checks them go through it, and nothing else in this file asks which system it is.
 */
type DirRules = {
	/**
	 * The real paths of the Knolo's directories `dirs`, made when missing, made and checked the owner's; the plugin roots
	 * `roots` (those the Knolo loads) checked first.
	 */
	readonly open: (dirs: KnoloDirs, roots: readonly string[]) => Promise<KnoloDirs>;
	/** The real path of the data directory `path`, made when missing, made and checked the owner's. */
	readonly openData: (path: string) => Promise<string>;
	/** Throws unless the existing data directory `dataDir` (a real path) may be asked: the owner's, private. */
	readonly checkData: (dataDir: string) => Promise<void>;
};

/**
 * The real paths of the Knolo's directories `dirs`, made when missing, and refused as `openDataDir` refuses a data
 * directory, by this system's rules (`POSIX_DIRS`, `WINDOWS_DIRS`); of its plugin roots, those in `roots` (the ones it
 * loads: none the device policy leaves out) are checked before anything is made (`checkPluginRoots`).
 */
export function openKnoloDirs(dirs: KnoloDirs, roots: readonly string[]): Promise<KnoloDirs> {
	return dirRules().open(dirs, roots);
}

/** The real path of `path`, or `undefined` when there is nothing there. */
async function existing(path: string): Promise<string | undefined> {
	return realpath(path).catch((error: NodeJS.ErrnoException) => {
		if (error.code === "ENOENT") return undefined;
		throw error;
	});
}

/**
 * The real path of the data directory `path`, made when missing; refused when it is the home directory, a file
 * system's root, or not the owner's alone by this system's rules (`POSIX_DIRS`, `WINDOWS_DIRS`).
 */
export function openDataDir(path: string): Promise<string> {
	return dirRules().openData(path);
}

/**
 * The real path of the existing data directory `path`, or `undefined` when there is none, for a command that asks its
 * channels (`stop`, `status`): refused as `openDataDir` refuses, and when it is not private, since then others could
 * have made the channels that would answer.
 */
export async function existingDataDir(path: string): Promise<string | undefined> {
	const dataDir = await existing(path);
	if (dataDir === undefined) return undefined;
	await dirRules().checkData(dataDir);
	return dataDir;
}

/** This system's rules for a Knolo's directories. */
function dirRules(): DirRules {
	return process.platform === "win32" ? WINDOWS_DIRS : POSIX_DIRS;
}

/** Throws when the real path `dir` is the home directory or a file system's root: a Knolo's directory is Knolo Roam's own. */
async function checkOwnPlace(dir: string): Promise<void> {
	const home = await realpath(homedir());
	if (dir === home || dir === parse(dir).root) {
		throw new Error(`knolo-roam: the directory ${dir} must be a directory of Knolo Roam's own`);
	}
}

/**
 * POSIX: an owner and modes. Every open makes the data, state and cache directories 0700 and refuses another user's,
 * one in a parent other users may change (`checkParent`), and a data directory too long a path for its sockets, also
 * through a short link (`checkSocketPaths`). The config directory, the plugin roots and the folders holding them hold
 * what the server reads and runs: they are the person's own (a read-only folder Nix made, a dotfiles repository), so
 * nothing there is made or changed, and one others (or a shared group) may write to is refused (`checkConfigDir`,
 * `checkPluginRoots`); the cache directory holds code Node runs, and Knolo Roam's own entries of such a cache are removed
 * (`openCacheDir`). An existing data directory that is not 0700 is refused.
 */
const POSIX_DIRS: DirRules = {
	open: async (dirs, roots) => {
		// The config and the plugin roots first, changing nothing: nothing is made or changed below a folder refused.
		await checkConfigDir(dirs.config);
		await checkPluginRoots(roots);
		return {
			config: dirs.config,
			plugins: dirs.plugins,
			data: await openPosixDataDir(dirs.data),
			state: await openPrivateDir(dirs.state),
			cache: await openCacheDir(dirs.cache),
		};
	},
	openData: (path) => openPosixDataDir(path),
	checkData: async (dataDir) => {
		const { mode } = await checkOwnDir(dataDir);
		await checkSocketPaths(dataDir);
		if ((mode & 0o077) !== 0) {
			const shown = (mode & 0o777).toString(8);
			throw new Error(
				`knolo-roam: the data directory ${dataDir} is not private (mode ${shown}; Knolo Roam makes it 0700 at every start)`,
			);
		}
	},
};

/** `openDataDir` on POSIX: opened as `openPrivateDir` opens a directory, its socket paths checked. */
async function openPosixDataDir(path: string): Promise<string> {
	const dataDir = await openPrivateDir(path);
	await checkSocketPaths(dataDir);
	return dataDir;
}

/** The real path of the Knolo's directory `path`, made private and made when missing; refused as `checkOwnDir` says. */
async function openPrivateDir(path: string): Promise<string> {
	const { dir } = await ownDir(path);
	await chmod(dir, 0o700);
	return dir;
}

/** Whether users besides the owner and the directory's group may write to a directory of mode `mode`. */
function othersWrite(mode: number): boolean {
	return (mode & 0o002) !== 0;
}

/**
 * Throws unless the Knolo's config folder `path` may hold what the server reads and runs (its `knolo.json`, its keys, its
 * plugin sources): where it exists (through a link too), the user's or root's (a folder Nix made), not writable by
 * others, by its group only when that is the user's private group (`codeDirProblem`). Absent is fine: nothing is
 * loaded from it. Makes and changes nothing: Knolo Roam never writes into the config folder.
 */
export async function checkConfigDir(path: string): Promise<void> {
	if (process.platform === "win32") return;
	const dir = await existing(path);
	if (dir === undefined) return;
	const problem = codeDirProblem(dir, await stat(dir), await userPrivateGroup());
	if (problem !== undefined) throw problem;
}

/**
 * Throws unless the plugin roots `roots` and the folders holding them may hold code the server runs: each, where it
 * exists (through a link too), refused as `codeDirProblem` says. At the start and before every apply: a root made or
 * replaced later is judged at its use. Makes and changes nothing: the family folder is the person's own (a link into a
 * dotfiles repository, say), and a missing root is made by the server (`server.ts`), or counts as empty.
 */
export async function checkPluginRoots(roots: readonly string[]): Promise<void> {
	if (process.platform === "win32") return;
	const group = await userPrivateGroup();
	for (const root of roots) {
		for (const path of [dirname(root), root]) {
			const dir = await existing(path);
			if (dir === undefined) continue;
			const problem = codeDirProblem(dir, await stat(dir), group);
			if (problem !== undefined) throw problem;
		}
	}
}

/**
 * Why the folder `dir` (stats `stats`) may not hold what the server reads or runs, by the config reader's rule for
 * the Knolo's own (`trust.ts`, `knoloOwners`): another user's (root's is fine), others may write to it, or a group may that
 * is not the user's private group (`group`); `undefined` when it may.
 */
function codeDirProblem(dir: string, stats: Stats, group: number | undefined): UntrustedFolder | undefined {
	const reason = distrust("listing", stats, knoloOwners(process.getuid!(), group));
	return reason === undefined ? undefined : new UntrustedFolder(dir, reason);
}

/** A folder holding what the server reads or runs (the config folder, a plugin root) that it may not trust. */
export class UntrustedFolder extends Error {
	readonly path: string;
	/** Why, value-free: its owner and mode, and the fix. */
	readonly reason: string;

	constructor(path: string, reason: string) {
		super(`knolo-roam: ${path} holds what Knolo Roam reads and runs: ${reason}`);
		this.name = "UntrustedFolder";
		this.path = path;
		this.reason = reason;
	}
}

/**
 * What Knolo Roam keeps in a Knolo's cache directory: Node's compile cache for the workers (the runner's
 * `worker-process.ts`). Nothing else in the directory is Knolo Roam's: with `--dir` the cache is `<dir>/cache`, a name the
 * owner may use too.
 */
const CACHE_ENTRIES = ["node"] as const;

/**
 * The real path of the cache directory `path`, opened as `openPrivateDir` opens one; when others may write to it
 * (`othersWrite`), Knolo Roam's own entries in it (`CACHE_ENTRIES`) are removed, since others may have changed them, and
 * nothing else, unless `path` is a link: what it leads to may be another folder of the owner's, never touched.
 */
async function openCacheDir(path: string): Promise<string> {
	const { dir, mode } = await ownDir(path);
	if (othersWrite(mode)) {
		if ((await lstat(path)).isSymbolicLink()) {
			throw new Error(
				`knolo-roam: the cache directory ${path} is a link to ${dir}, which others may write to; remove the link (Knolo Roam makes its cache again)`,
			);
		}
		for (const entry of CACHE_ENTRIES) await rm(join(dir, entry), { recursive: true, force: true });
	}
	await chmod(dir, 0o700);
	return dir;
}

/** The real path of the Knolo's directory `path`, made when missing (0700), and its mode; refused as `checkOwnDir` says. */
async function ownDir(path: string): Promise<{ readonly dir: string; readonly mode: number }> {
	await mkdir(path, { recursive: true, mode: 0o700 });
	const dir = await realpath(path);
	const { mode } = await checkOwnDir(dir);
	return { dir, mode };
}

/**
 * Throws unless the real path `dir` can be a directory of a Knolo's on POSIX: Knolo Roam's own place (`checkOwnPlace`), this
 * user's, in a parent others may not change (`checkParent`); its mode.
 */
async function checkOwnDir(dir: string): Promise<{ readonly mode: number }> {
	await checkOwnPlace(dir);
	const { uid, mode } = await stat(dir);
	const own = process.getuid!();
	if (uid !== own) throw new Error(`knolo-roam: the directory ${dir} belongs to another user (uid ${uid})`);
	await checkParent(dir, own);
	return { mode };
}

/**
 * Throws when the immediate parent of the Knolo's directory `dir` is another user's (not root's), or every user may write
 * to it without the sticky bit: another user could rename the directory away after its checks and put one of theirs in
 * its place. Only that parent is checked: an ancestor further up that others may change, or a parent its group may
 * write to (most systems give each user a group of their own, not all), is not refused.
 */
async function checkParent(dir: string, own: number): Promise<void> {
	const parent = dirname(dir);
	const { uid, mode } = await stat(parent);
	const othersWrite = (mode & 0o002) !== 0 && (mode & 0o1000) === 0;
	if ((uid === own || uid === 0) && !othersWrite) return;
	throw new Error(`knolo-roam: the directory ${dir} is in ${parent}, which other users may change; choose another`);
}

/**
 * Windows: no owner or mode Node can read or set (`stat` answers 0o666 for every file, `chmod` only flips read-only),
 * so a Knolo's directories are the owner's through the profile's access list, which keeps everything under `%USERPROFILE%`
 * to the user, SYSTEM and Administrators, as Knolo Roam's default directories are (`<home>\.config\knolo`, `%LOCALAPPDATA%`).
 * Each is made when missing (missing parents in the same make) and refused as Knolo Roam's own place (`checkOwnPlace`); a
 * data directory outside the profile is warned about, not refused (`warnOutsideProfile`): the owner may have restricted
 * it. The channels need no path check: a pipe's name is a hash (`local-pipe.ts`).
 */
const WINDOWS_DIRS: DirRules = {
	open: async (dirs) => ({
		config: dirs.config,
		plugins: dirs.plugins,
		data: await openWindowsDataDir(dirs.data),
		state: await madeOwnDir(dirs.state),
		cache: await madeOwnDir(dirs.cache),
	}),
	openData: (path) => openWindowsDataDir(path),
	checkData: async (dataDir) => {
		await checkOwnPlace(dataDir);
		await warnOutsideProfile(dataDir);
	},
};

/** `openDataDir` on Windows: made as `madeOwnDir` makes a directory, warned about outside the profile. */
async function openWindowsDataDir(path: string): Promise<string> {
	const dataDir = await madeOwnDir(path);
	await warnOutsideProfile(dataDir);
	return dataDir;
}

/** The real path of the Knolo's directory `path`, made when missing; refused as `checkOwnPlace` says. */
async function madeOwnDir(path: string): Promise<string> {
	await mkdir(path, { recursive: true });
	const dir = await realpath(path);
	await checkOwnPlace(dir);
	return dir;
}

/**
 * Warns when the data directory `dataDir` is outside the user's profile (`%USERPROFILE%`, Node's `homedir()`): Windows
 * may let other users read a directory elsewhere, the keys that prove its channels' holders included (`local-pipe.ts`),
 * and the folders beside it, the built-in key vault's key folder among them (the secrets plugin's `file-vault.ts`).
 */
async function warnOutsideProfile(dataDir: string): Promise<void> {
	const profile = await realpath(homedir());
	if (insideFolder(dataDir, profile)) return;
	console.error(
		`knolo-roam: the data directory ${dataDir} is outside your profile (${profile}); Windows may let other users read it, the keys that prove this Knolo's server and the key of its saved values beside it included; keep it in your profile, or restrict it yourself (icacls)`,
	);
}

/** Whether the Windows path `path` is inside the folder `folder` (not the folder itself), whatever the letters' case. */
export function insideFolder(path: string, folder: string): boolean {
	// `win32.relative` compares case-insensitively, as Windows names files.
	const relative = win32.relative(folder, path);
	return relative !== "" && !relative.startsWith("..") && !win32.isAbsolute(relative);
}

/** Makes `dir` (and missing parents) with mode 0700, and sets 0700 on it when it existed. */
export async function privateDirectory(dir: string): Promise<void> {
	await mkdir(dir, { recursive: true, mode: 0o700 });
	await chmod(dir, 0o700);
}

/**
 * Opens the store file `path` of the server or a session's worker, private: created empty with mode 0600 when missing
 * (SQLite gives its journal files the database's mode), else set to 0600 with the journal files it has.
 */
export async function openPrivateStore(path: string, context: Context, options?: StoreOptions): Promise<ChordStore> {
	await (await open(path, "a", 0o600)).close();
	for (const file of [path, `${path}-wal`, `${path}-shm`]) {
		await chmod(file, 0o600).catch((error: NodeJS.ErrnoException) => {
			if (error.code !== "ENOENT") throw error;
		});
	}
	return openStore(sqliteBackend(await openNodeSqliteDatabase(path)), context, options);
}

/**
 * The exit code of a server that asks to be started again at once (`ServerRuntime.restart`): its supervisor starts it
 * again without a crash's wait. 75 is `EX_TEMPFAIL`.
 */
export const RESTART_EXIT = 75;

/**
 * A start of the server that died before it served (`supervisor.ts`): when it ended, and how ("exit 1", "signal
 * SIGKILL").
 */
export type FailedStart = { readonly at: EpochMs; readonly exit: string };

/**
 * Whether `value` is a list of failed starts: checked where one crosses a process (the supervisor's `FAILED_STARTS`,
 * the server's status answer).
 */
export function isFailedStarts(value: unknown): value is readonly FailedStart[] {
	const valid = (start: { readonly at?: unknown; readonly exit?: unknown } | null) =>
		typeof start === "object" && start !== null && typeof start.at === "number" && typeof start.exit === "string";
	return Array.isArray(value) && value.every(valid);
}

/**
 * The variable a supervisor hands a start the starts that died before serving since the last one that served (JSON,
 * `FailedStart[]`, at most `supervisor.ts`' tries): the server reads and removes it (`ServerRuntime.failedStarts`), so
 * its workers and their tools never see it.
 */
export const FAILED_STARTS = "KNOLO_ROAM_FAILED_STARTS";

/**
 * Where data staged to replace this Knolo's lies (`staged/` in the data directory), each entry under its name in the data
 * directory (`server/`, `workers/`, a restore's carry-over file `restore-carry-over.json`). It replaces them at the
 * server's next start (`takeStaged`) once marked complete (`completeStaged`): staging cut off leaves no mark, and its
 * data is dropped.
 */
export function stagedDir(dataDir: string): string {
	return join(dataDir, "staged");
}

/** The mark of staged data complete, written last. */
const COMPLETE = ".complete";

/** Marks the data staged in `dataDir` complete: the next start takes it. */
export async function completeStaged(dataDir: string): Promise<void> {
	await writePrivate(join(stagedDir(dataDir), COMPLETE), "");
}

/**
 * Takes the mark off the data staged in `dataDir` (a restore that failed while or after `completeStaged` wrote it),
 * durably: the removal is flushed to the staging folder before it resolves, so a power loss after writes resume never
 * brings the mark back, and the next start drops the staged data instead of taking it. None there: nothing to do. A
 * rejection means the mark may still be there.
 */
export async function unmarkStaged(dataDir: string): Promise<void> {
	const staged = stagedDir(dataDir);
	try {
		await unlink(join(staged, COMPLETE));
	} catch (error) {
		// Node's file errors carry their code (a trust boundary: the file system's answer).
		if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
		throw error;
	}
	await flushDir(staged);
}

/**
 * At a start, before anything is opened: staged data marked complete replaces the data directory's entries of the same
 * names, one by one; unmarked staged data is dropped. A crash in between leaves the mark, so the next start goes on (an
 * entry already moved is no longer staged).
 */
export async function takeStaged(dataDir: string): Promise<void> {
	const staged = stagedDir(dataDir);
	const entries = await readdir(staged).catch((error: NodeJS.ErrnoException) => {
		if (error.code === "ENOENT") return undefined;
		throw error;
	});
	if (entries === undefined) return;
	if (entries.includes(COMPLETE)) {
		for (const name of entries) {
			if (name === COMPLETE) continue;
			await rm(join(dataDir, name), { recursive: true, force: true });
			await rename(join(staged, name), join(dataDir, name));
		}
		await flushDir(dataDir);
	}
	await rm(staged, { recursive: true, force: true });
}

/**
 * Writes `text` to `path` with mode 0600 in one step: a temporary file of the same directory, synced, renamed, and the
 * directory synced, so the new name survives a power loss too (#12683).
 */
export async function writePrivate(path: string, text: string): Promise<void> {
	const temporary = join(dirname(path), `.${randomBytes(9).toString("base64url")}.tmp`);
	const handle = await open(temporary, "wx", 0o600);
	try {
		await handle.writeFile(text);
		await handle.sync();
	} finally {
		await handle.close();
	}
	await rename(temporary, path).catch(async (error: unknown) => {
		await rm(temporary, { force: true });
		throw error;
	});
	await flushDir(dirname(path));
}
