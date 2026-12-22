// What the reader watches (`src/config/watch-plan.ts`): a drop-in folder behind a link is watched where it really is,
// with no entry yet, so its first entry is a change (real folders); on walks a case writes (root's elements a test
// can't make), an immutable store entry's folder (`/nix/store`) is never watched, a sticky folder holding a writable
// entry is, a re-point moves the watches to the new chain, and a change in a folder no plan holds asks nobody; and,
// live through a reader, a first entry in a linked empty drop-in folder reaches a follower, a drop-in made before or
// right after the first listing is read, an edit behind a link outside the declared folders (`~/dotfiles/knolo.json`)
// is seen, and so is one of a link's new target after a re-point to the same bytes. Elsewhere: arm then read (one
// read at the start), `config-reader.test.ts` "the reads"; the listed spelling (`KNOLO.json`), `walk.test.ts` (it runs
// only on macOS and Windows); the watcher's `unread` and `failed` callbacks only ask for an observation or add the
// watching problem, and are not driven here (Chord's watcher can't be made to fail from a test).

import assert from "node:assert/strict";
import { mkdir, mkdtemp, realpath, rename, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it, type TestContext } from "node:test";
import { awaitWithContext, type Context, BACKGROUND_CONTEXT as context } from "@knolo/chord/context";
import { FileWatcher } from "@knolo/chord/files";
import { within } from "@knolo/roam/v1/testing";
import { CONFIG_FILE, type ConfigState } from "../../src/config/config-file.ts";
import { openConfig } from "../../src/config/config-reader.ts";
import { type AdminKnoloConfig, type KnoloConfig, KnoloConfigFile } from "../../src/config/knolo-config.ts";
import { observe } from "../../src/config/observation.ts";
import { type ConfigPlaces, UNCHECKED } from "../../src/config/places.ts";
import type { Element, Walked } from "../../src/config/walk.ts";
import { NODE_IO } from "../../src/config/walk.ts";
import { WatchPlan } from "../../src/config/watch-plan.ts";

const FILE = KnoloConfigFile[CONFIG_FILE];

/** A case's folders (the Knolo's config, a device policy folder, ownership unchecked) and a watch plan on a watcher. */
async function planned(t: TestContext) {
	const root = await realpath(await mkdtemp(join(tmpdir(), "knolo-roam-watch-plan-")));
	t.after(() => rm(root, { recursive: true, force: true }));
	const admin = join(root, "etc");
	await mkdir(join(root, "config"));
	await mkdir(admin);
	const at: ConfigPlaces = {
		configDir: join(root, "config"),
		knolo: UNCHECKED,
		admin: { kind: "system", folder: admin, store: { kind: "none" }, rules: UNCHECKED },
	};
	const files = new FileWatcher({ changed: () => {}, unread: () => {}, failed: () => {} });
	t.after(() => files.close());
	return { root, admin, at, plan: new WatchPlan<string>(files) };
}

describe("a watch plan", () => {
	// Astra, code review: the plan held the link and the real folder's parent, so the first entry added went unseen.
	it("watches a linked, empty drop-in folder where it really is", async (t) => {
		const { root, admin, at, plan } = await planned(t);
		const real = join(root, "store-1");
		await mkdir(real);
		await symlink(real, join(admin, "knolo.d"));
		await plan.update("knolo.json", (await observe(FILE, at, NODE_IO, {})).looked, context);
		assert.equal(plan.ownersOf(join(real, "first.json")).has("knolo.json"), true, "an entry made there is a change");
	});

	it("never watches an immutable store entry's folder; a sticky folder holding a writable entry it does", async () => {
		const { plan, watched } = stubbed();
		const store = element("/nix/store", "traversed", 0, 0o1775);
		await plan.update(
			"knolo.json",
			looked(
				found([
					element("/etc/knolo", "traversed", 0, 0o755),
					store,
					element("/nix/store/h-knolo.json", "file", 0, 0o444),
				]),
			),
			context,
		);
		assert.equal(watched.has("/nix/store"), false, "the store is never listed");
		await plan.update(
			"knolo.json",
			looked(found([store, element("/nix/store/w-knolo.json", "file", 0, 0o644)])),
			context,
		);
		assert.equal(watched.has("/nix/store"), true, "an entry someone may write is watched where it is");
	});

	it("moves its watches to a re-pointed chain, and asks nobody for a change where no plan looks", async () => {
		const { plan, watched } = stubbed();
		await plan.update(
			"knolo.json",
			looked(found([element("/a", "traversed", 0, 0o755), element("/a/knolo.json", "file", 0, 0o644)])),
			context,
		);
		await plan.update(
			"knolo.json",
			looked(found([element("/b", "traversed", 0, 0o755), element("/b/knolo.json", "file", 0, 0o644)])),
			context,
		);
		assert.deepEqual([watched.has("/a"), watched.has("/b")], [false, true], "the old chain's folder let go");
		assert.equal(plan.ownersOf("/c/other.json").size, 0, "an unrelated folder's change asks nobody");
		assert.equal(plan.ownersOf("/b/knolo.json").has("knolo.json"), true);
	});
});

/** A watch plan on a watcher that records the folders it watches now and lists none for real. */
function stubbed(): { readonly plan: WatchPlan<string>; readonly watched: Set<string> } {
	const watched = new Set<string>();
	const files = {
		watchDirectory: (folder: string) => void watched.add(folder),
		unwatchDirectory: (folder: string) => void watched.delete(folder),
		want: () => {},
		release: () => {},
		listed: async () => {},
	};
	// The plan's part of the watcher, recorded: the walks here are a case's own, never on disk.
	return { plan: new WatchPlan<string>(files as unknown as FileWatcher), watched };
}

/** An element of a walk a case writes. */
function element(path: string, role: Element["role"], uid: number, mode: number): Element {
	return { path, role, dev: 1n, ino: 1n, uid, gid: 0, mode };
}

/** A walk that found its leaf, the last of `elements`. */
function found(elements: readonly Element[]): Walked {
	return { kind: "found", elements, leaf: elements.at(-1)! };
}

/** An observation's looked-at walks, no folder of its own. */
function looked(...walks: readonly Walked[]) {
	return { folders: [], walks };
}

describe("a live reader's watches", () => {
	/** A reader on a case's folders (a config folder, a device policy folder, one outside both), closed after it. */
	async function live(t: TestContext) {
		const root = await realpath(await mkdtemp(join(tmpdir(), "knolo-roam-watch-live-")));
		t.after(() => rm(root, { recursive: true, force: true }));
		const [config, admin, outside] = [join(root, "config"), join(root, "etc"), join(root, "elsewhere")];
		for (const folder of [config, admin, outside]) await mkdir(folder);
		const at: ConfigPlaces = {
			configDir: config,
			knolo: UNCHECKED,
			admin: { kind: "system", folder: admin, store: { kind: "none" }, rules: UNCHECKED },
		};
		return { root, config, admin, outside, at };
	}

	/** Opens a reader at `at`, closed after the case, through `io`. */
	async function reader(t: TestContext, at: ConfigPlaces, io = NODE_IO) {
		const opened = await openConfig(at, context, io);
		t.after(() => opened.reader.close());
		return opened;
	}

	/** Resolves once a state of `knolo.json` the reader publishes holds `until`. */
	async function seen(
		opened: Awaited<ReturnType<typeof reader>>,
		until: (state: KnoloState) => boolean,
	): Promise<void> {
		const reached = Promise.withResolvers<void>();
		const observer = {
			advance: () => {
				if (until(opened.reader.knoloConfig)) reached.resolve();
			},
			end: () => {},
		};
		await opened.reader.attach(KnoloConfigFile)(observer, context);
		if (until(opened.reader.knoloConfig)) reached.resolve();
		await awaitWithContext(reached.promise, within("the state the edit makes", context));
	}

	const POLICY = '{ "kinds": { "sample": { "lock": true } } }';
	const locked = (state: KnoloState) =>
		state.layers.admin.kind === "read" && state.layers.admin.value.kinds?.sample?.lock === true;

	// Astra, code review round 2: a first entry in a linked empty drop-in folder reaches a follower.
	it("gives a follower the first entry of a linked, empty drop-in folder", async (t) => {
		const { admin, outside, at } = await live(t);
		await symlink(outside, join(admin, "knolo.d"));
		const opened = await reader(t, at);
		const reached = seen(opened, locked);
		await writeFile(join(outside, "one.json"), POLICY);
		await reached;
	});

	// Astra and Opus, code review round 2: a drop-in made just before, or just after, the first listing is read.
	it("reads a drop-in made just before or right after the first listing", async (t) => {
		const { admin, at } = await live(t);
		const folder = join(admin, "knolo.d");
		await mkdir(folder);
		const listed = FileWatcher.prototype.listed;
		let before = false;
		t.mock.method(FileWatcher.prototype, "listed", async function (this: FileWatcher, path: string, ctx: Context) {
			if (path === folder && !before) {
				before = true;
				await writeFile(join(folder, "one.json"), POLICY);
			}
			return listed.call(this, path, ctx);
		});
		assert.equal(locked((await reader(t, at)).boot), true, "made before the first listing");
		const { admin: second, at: other } = await live(t);
		const late = join(second, "knolo.d");
		await mkdir(late);
		let after = false;
		const opened = await reader(t, other, {
			...NODE_IO,
			readdir: async (path) => {
				const names = await NODE_IO.readdir(path);
				if (path === late && !after) {
					after = true;
					await writeFile(join(late, "one.json"), POLICY);
				}
				return names;
			},
		});
		await seen(opened, locked);
	});

	// Opus, code review round 2: a leaf outside the declared folders (`~/dotfiles/knolo.json` behind the Knolo's link).
	it("sees an edit of a leaf outside the declared folders, behind the Knolo's link", async (t) => {
		const { config, outside, at } = await live(t);
		await writeFile(join(outside, "knolo.json"), "{}");
		await symlink(join(outside, "knolo.json"), join(config, "knolo.json"));
		const opened = await reader(t, at);
		const reached = seen(
			opened,
			(state) => state.layers.knolo.kind === "read" && state.layers.knolo.value.port === 9002,
		);
		await writeFile(join(outside, "knolo.json"), '{ "port": 9002 }');
		await reached;
	});

	// Astra, code review round 2: after a re-point to the same bytes, the new target's edit reaches a follower.
	it("sees an edit of a link's new target after a re-point to the same bytes", async (t) => {
		const { root, config, outside, at } = await live(t);
		const second = join(root, "second");
		await mkdir(second);
		const [one, two] = [join(outside, "1.json"), join(second, "2.json")];
		await writeFile(one, "{}");
		await writeFile(two, "{}");
		const knolo = join(config, "knolo.json");
		await symlink(one, knolo);
		const opened = await reader(t, at);
		await symlink(two, `${knolo}.next`);
		await rename(`${knolo}.next`, knolo);
		await opened.reader.reconcile(context);
		assert.equal(opened.reader.knoloConfig.generation, opened.boot.generation, "the same bytes: no new generation");
		const reached = seen(
			opened,
			(state) => state.layers.knolo.kind === "read" && state.layers.knolo.value.port === 9899,
		);
		await writeFile(two, '{ "port": 9899 }');
		await reached;
	});
});

/** `knolo.json`'s state as the reader gives it. */
type KnoloState = ConfigState<KnoloConfig, AdminKnoloConfig>;
