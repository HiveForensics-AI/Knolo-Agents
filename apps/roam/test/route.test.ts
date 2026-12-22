// The page's address (`src/api/v1/web/route.ts`): `routeOf` reads home with its app (`?app=`) and its piece after `-`,
// a target at its full path of workspace ids in a face (Settings, an app, a view, nothing named) with its piece after
// `-` (a Settings face carrying a choice marked stray), and nothing else (both `?app=` and `?view=` anywhere, a
// person's or group's Settings face, a reserved segment out of place, a home piece without `-`, the old `/me`); an old
// `?pick=` is no choice (another query); an arrival address (`/at/w/<ws>…`: a target by its ids alone, in a face, with
// `?from=` or a choice, and its piece), only in the forms a link writes (one choice at most, `from` bare or with
// Settings, never with a piece; a Settings face with no other choice; none for a person or a group); `targetPath`,
// `atPath` and `homePath` write them back, so every address round-trips (a view's or an app's id as it is in the query,
// `:` as it is in a segment), and they throw for a segment `""`, `.` or `..`, which no address carries back; a
// malformed escape is no address; the reserved segments are the base's. The modal route (`?modal=<id>[/<segment>…]`) is
// no part of the page's route: `pageOf` leaves it out, the other fields kept as written; `modalRouteOf` reads its id
// and its piece split as written before each segment is decoded (an escaped `/` stays in its segment, a `+` is a `+`),
// a value naming none readably as malformed; `modalRoutePath` writes it last, over any page, and it round-trips.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ids } from "@knolo/roam/v1/testing";
import { homePath } from "@knolo/roam/v1/web";
import type { Route } from "@knolo/roam/v1/web/kit";
import {
	atPath,
	modalRouteOf,
	modalRoutePath,
	pageOf,
	RESERVED_SEGMENTS,
	routeOf,
	targetPath,
	VIEW_ID,
} from "../src/api/v1/web/route.ts";

/** `route`'s address, as the formatters write it. */
function pathOf(route: Route): string {
	switch (route.kind) {
		case "home":
			return homePath(route.piece, route.app?.app);
		case "target":
			return targetPath(route.path, route.target, route.face, route.piece);
		case "at":
			return atPath(route);
		case "unknown":
			return "";
	}
}

describe("routeOf", () => {
	it("reads home with the app `?app=` names and its piece after `-`", () => {
		assert.deepEqual(routeOf("/"), { kind: "home", app: undefined, piece: [] });
		assert.deepEqual(routeOf("/?app=acme.board.app"), {
			kind: "home",
			app: { kind: "app", app: "acme.board.app" },
			piece: [],
		});
		assert.deepEqual(routeOf("/-/w.coding~v.markdown-documents.document/n1?app=acme.board.app"), {
			kind: "home",
			app: { kind: "app", app: "acme.board.app" },
			piece: ["w.coding~v.markdown-documents.document", "n1"],
		});
		// The switcher's old sticky pick is gone: `?pick=` names nothing, and the page resolves what draws.
		assert.deepEqual(routeOf("/-/x?pick=knolo.coding.app"), { kind: "home", app: undefined, piece: ["x"] });
	});

	it("reads a home piece without `-`, the old /me and a bare /w as no address", () => {
		assert.deepEqual(routeOf("/x"), { kind: "unknown" });
		assert.deepEqual(routeOf("/me"), { kind: "unknown" });
		assert.deepEqual(routeOf("/me/x"), { kind: "unknown" });
		assert.deepEqual(routeOf("/w"), { kind: "unknown" });
	});

	it("reads a target at its full path, the last id its workspace, with its choice and its piece after `-`", () => {
		assert.deepEqual(routeOf("/w/knolo/coding/p3/deploy-fix/-/checklist?app=knolo.coding.app"), {
			kind: "target",
			path: ["knolo", "coding", "p3", "deploy-fix"],
			target: { kind: "workspace", workspace: "deploy-fix" },
			face: { kind: "app", app: "knolo.coding.app" },
			piece: ["checklist"],
			stray: false,
		});
		assert.deepEqual(routeOf("/w/knolo/t/openai?view=logins.login"), {
			kind: "target",
			path: ["knolo"],
			target: { kind: "thing", workspace: "knolo", thing: "openai" },
			face: { kind: "view", view: "logins.login" },
			piece: [],
			stray: false,
		});
		assert.deepEqual((routeOf("/w/knolo/f?pick=knolo.coding.app") as Extract<Route, { kind: "target" }>).face, {
			kind: "none",
		});
		assert.deepEqual((routeOf("/w/knolo/f") as Extract<Route, { kind: "target" }>).face, { kind: "none" });
		assert.equal((routeOf("/w/knolo/f/p/leo") as Extract<Route, { kind: "target" }>).target.kind, "person");
		assert.equal((routeOf("/w/knolo/f/g/kids") as Extract<Route, { kind: "target" }>).target.kind, "group");
	});

	it("reads the Settings face, a stray choice and piece left for the page to replace away", () => {
		assert.deepEqual(routeOf("/w/knolo/f/settings"), {
			kind: "target",
			path: ["knolo", "f"],
			target: { kind: "workspace", workspace: "f" },
			face: { kind: "settings" },
			piece: [],
			stray: false,
		});
		const stray = routeOf("/w/knolo/f/t/n/settings/-/x?app=a") as Extract<Route, { kind: "target" }>;
		assert.deepEqual([stray.face, stray.piece, stray.stray], [{ kind: "settings" }, ["x"], true]);
		assert.equal((routeOf("/w/knolo/f/settings?view=a") as Extract<Route, { kind: "target" }>).stray, true);
		// Only `?app=` and `?view=` are a choice: another query is no stray choice (Opus, round 1, N1).
		assert.equal((routeOf("/w/knolo/f/settings?pick=a") as Extract<Route, { kind: "target" }>).stray, false);
		assert.equal((routeOf("/w/knolo/f/settings?utm=x") as Extract<Route, { kind: "target" }>).stray, false);
		assert.equal((routeOf("/w/knolo/f?view=v") as Extract<Route, { kind: "target" }>).stray, false);
	});

	it("reads the app a Settings face was opened from (`?from=`), on the Settings face alone", () => {
		const face = (path: string) => (routeOf(path) as Extract<Route, { kind: "target" }>).face;
		assert.deepEqual(face("/w/knolo/f/t/n/settings?from=knolo.home.app"), {
			kind: "settings",
			from: "knolo.home.app",
		});
		assert.deepEqual(face("/w/knolo/f/settings?from=bad%20id"), { kind: "settings" });
		assert.deepEqual(face("/w/knolo/f/settings?from=knolo.home.app&view=a"), { kind: "settings" });
		assert.deepEqual(face("/w/knolo/f/settings/-/x?from=knolo.home.app"), { kind: "settings" });
		assert.deepEqual(face("/w/knolo/f?from=knolo.home.app"), { kind: "none" });
	});

	// Astra, round 1, should 6: home and /me read both as well.
	it("reads both `?app=` and `?view=` anywhere, and a reserved segment out of place, as no address", () => {
		for (const at of ["/w/knolo/f", "/", "/-/x", "/me"]) {
			for (const query of ["app=a&view=b", "view=b&app=a"])
				assert.deepEqual(routeOf(`${at}?${query}`), { kind: "unknown" }, `${at}?${query}`);
		}
		assert.deepEqual(routeOf("/w/t/x"), { kind: "unknown" });
		assert.deepEqual(routeOf("/w/knolo/t"), { kind: "unknown" });
		assert.deepEqual(routeOf("/w/knolo/t/settings"), { kind: "unknown" });
		assert.deepEqual(routeOf("/w/knolo/t/n/x"), { kind: "unknown" });
		assert.deepEqual(routeOf("/w/knolo/settings/x"), { kind: "unknown" });
	});

	// Astra, round 1, must 4: a person or a group has no Settings face.
	it("reads a person's or a group's Settings face as no address", () => {
		assert.deepEqual(routeOf("/w/knolo/f/p/leo/settings"), { kind: "unknown" });
		assert.deepEqual(routeOf("/w/knolo/f/g/kids/settings"), { kind: "unknown" });
	});

	// Astra should 1, round 1: the formatter writes an id as it is, so the parser takes only an id's characters.
	it("reads an `?app=` or `?view=` of other characters as none named, and writes the address back as it read it", () => {
		assert.deepEqual(
			routeOf("/?app=flowers%26view%3Dgarden"),
			{ kind: "home", app: undefined, piece: [] },
			"a malformed app names nothing",
		);
		for (const at of ["/?app=flowers%26view%3Dgarden", "/w/knolo/f?view=Bad%20view", "/w/knolo/f?app=a~b"]) {
			const route = routeOf(at);
			assert.notEqual(route.kind, "unknown", at);
			assert.deepEqual(routeOf(pathOf(route)), route, at);
		}
	});

	// Astra's recheck, round 1: both choices, and Settings' stray choice, are decided by the query as written.
	it("reads both `?app=` and `?view=` as no address, and a choice on Settings as stray, also with a malformed id", () => {
		for (const prefix of ["/", "/me", "/w/knolo"])
			assert.deepEqual(routeOf(`${prefix}?app=flowers&view=`), { kind: "unknown" }, "both choices are no address");
		const parsed = routeOf("/w/knolo/settings?view=");
		assert.equal(parsed.kind === "target" && parsed.stray, true, "a malformed choice on Settings is stray");
	});

	it("reads an arrival address: a target by its ids, its face, `?from=` or a choice, and its piece", () => {
		assert.deepEqual(routeOf("/at/w/s1?from=knolo.coding.app"), {
			kind: "at",
			target: { kind: "workspace", workspace: "s1" },
			face: { kind: "none" },
			from: "knolo.coding.app",
			piece: [],
		});
		assert.deepEqual(routeOf("/at/w/s1/t/n1/settings?from=acme.herd.app"), {
			kind: "at",
			target: { kind: "thing", workspace: "s1", thing: "n1" },
			face: { kind: "settings" },
			from: "acme.herd.app",
			piece: [],
		});
		assert.deepEqual(routeOf("/at/w/s1/-/~space/tasks?app=acme.herd.app"), {
			kind: "at",
			target: { kind: "workspace", workspace: "s1" },
			face: { kind: "app", app: "acme.herd.app" },
			from: undefined,
			piece: ["~space", "tasks"],
		});
		assert.deepEqual(routeOf("/at/w/s1/p/leo?view=knolo.things.person"), {
			kind: "at",
			target: { kind: "person", workspace: "s1", person: "leo" },
			face: { kind: "view", view: "knolo.things.person" },
			from: undefined,
			piece: [],
		});
		assert.deepEqual(routeOf("/at/w/s1/g/ops"), {
			kind: "at",
			target: { kind: "group", workspace: "s1", group: "ops" },
			face: { kind: "none" },
			from: undefined,
			piece: [],
		});
	});

	it("reads an arrival address no link writes as no address", () => {
		for (const path of [
			"/at",
			"/at/w",
			"/at/s1",
			"/at/w/t",
			"/at/w/s1/x",
			"/at/w/s1/t",
			"/at/w/s1?from=a.b&app=c.d",
			"/at/w/s1?from=a.b&view=c.d",
			"/at/w/s1?app=a.b&view=c.d",
			"/at/w/s1/-/x?from=a.b",
			"/at/w/s1/settings?app=a.b",
			"/at/w/s1/settings?view=a.b",
			"/at/w/s1/p/leo/settings",
			"/at/w/s1/g/ops/settings",
		]) {
			assert.deepEqual(routeOf(path), { kind: "unknown" }, path);
		}
	});

	it("reads a malformed escape as no address", () => {
		assert.deepEqual(routeOf("/w/%E0%A4%A"), { kind: "unknown" });
	});

	it("round-trips synced group addresses through a segment the HTTP router can serve", () => {
		const path = [ids.workspace("knolo"), ids.workspace("team")];
		const workspace = path[1]!;
		const face = { kind: "none" } as const;
		for (const group of ["synced-groups/knolo.radius/radius/test-org/engineering%2Fops", "~local", "team\\east"]) {
			const target = { kind: "group", workspace, group: ids.group(group) } as const;
			const arrival = { kind: "at", target, face, from: undefined, piece: [] } as const;
			const full = { kind: "target", path, target, face, piece: [], stray: false } as const;
			for (const [address, route] of [
				[atPath(arrival), arrival],
				[targetPath(path, target), full],
			] as const) {
				const segment = address.split("/").at(-1)!;
				assert.doesNotMatch(decodeURIComponent(segment), /[/\\]/, address);
				assert.deepEqual(routeOf(address), route);
			}
		}
		assert.deepEqual(routeOf("/w/knolo/team/g/~%25zz"), { kind: "unknown" });
	});

	it("round-trips every address the formatters write, ids with any characters", () => {
		for (const path of [
			"/",
			"/?app=acme.board.app",
			"/-/w.coding~v.knolo.markdown-documents.document?app=acme.board.app",
			"/w/knolo?app=acme.board.app",
			"/w/knolo/coding/p3/deploy-fix?app=knolo.coding.app",
			"/w/knolo/coding/p3/deploy-fix/-/checklist/item-4?app=knolo.coding.app",
			"/w/knolo/f/settings",
			"/w/knolo/f/t/n?view=knolo.markdown-documents.document",
			"/w/knolo/f/t/n/settings",
			"/w/knolo/f/t/n/settings?from=knolo.home.app",
			"/w/knolo/f/p/leo?view=test.person",
			"/w/knolo/a%2Fb/x%20y?view=test.app",
			"/w/knolo/f/-/a:b/c%40d",
			"/at/w/s1?from=knolo.coding.app",
			"/at/w/s1/settings?from=knolo.coding.app",
			"/at/w/s1/t/n1/settings",
			"/at/w/s1/-/inside?app=acme.herd.app",
			"/at/w/s1?app=acme.herd.app",
			"/at/w/s1/t/n1/-/a:b?view=knolo.markdown-documents.document",
			"/at/w/s1/p/leo",
			"/at/w/a%2Fb",
		]) {
			assert.equal(pathOf(routeOf(path)), path, path);
		}
	});

	it("writes a segment's `:` as it is and encodes everything else, `@` too (no name or id holds one)", () => {
		const knolo = ids.workspace("knolo");
		const piece = targetPath([knolo], { kind: "workspace", workspace: knolo }, undefined, ["a:b", "c@d"]);
		assert.equal(piece, "/w/knolo/-/a:b/c%40d", "a segment's @ is encoded");
	});

	it("throws for a segment no address carries back: empty, `.` or `..`", () => {
		const knolo = ids.workspace("knolo");
		const workspace = { kind: "workspace", workspace: knolo } as const;
		for (const bad of ["", ".", ".."]) {
			assert.throws(() => homePath(["tab", bad]), /an address segment can't be/, `home, "${bad}"`);
			assert.throws(() => targetPath([knolo], workspace, undefined, [bad, "tab"]), /an address segment/, `"${bad}"`);
			assert.throws(
				() => atPath({ kind: "at", target: workspace, face: { kind: "none" }, from: undefined, piece: [bad] }),
				/an address segment/,
				`arrival, "${bad}"`,
			);
		}
		assert.equal(homePath(["tab", "..."]), "/-/tab/...", "three dots are a name");
	});
});

describe("the modal route's part of the address", () => {
	const knolo = ids.workspace("knolo");
	const me = ids.modalRoute("knolo.chrome.me");

	it("is no part of the page's route: the page's part leaves it out, the other fields as written", () => {
		const page = "/w/knolo/a?app=knolo.coding.app";
		assert.equal(pageOf(`${page}&modal=knolo.chrome.me/sign-ins`), page);
		assert.equal(pageOf("/?modal=knolo.chrome.me"), "/");
		assert.equal(pageOf("/w/knolo?modal=x&probe=p&w=a%2Eb"), "/w/knolo?probe=p&w=a%2Eb", "another field as written");
		assert.equal(pageOf("/w/knolo?modality=1"), "/w/knolo?modality=1", "a field of another name");
		assert.deepEqual(routeOf(`${page}&modal=knolo.chrome.me`), routeOf(page));
		assert.deepEqual(routeOf("/no-such-screen?modal=knolo.chrome.me"), { kind: "unknown" });
	});

	it("reads the modal route's id and its piece, its segments split before they are decoded", () => {
		assert.deepEqual(modalRouteOf("/w/knolo"), { kind: "none" });
		assert.deepEqual(modalRouteOf("/?modal=knolo.chrome.me"), { kind: "modal-route", modalRoute: me, piece: [] });
		assert.deepEqual(modalRouteOf("/?app=a.app&modal=knolo.chrome.me/sign-ins"), {
			kind: "modal-route",
			modalRoute: me,
			piece: ["sign-ins"],
		});
		assert.deepEqual(
			modalRouteOf("/?modal=knolo.chrome.me/a%2Fb/c+d/%2B//e"),
			{ kind: "modal-route", modalRoute: me, piece: ["a/b", "c+d", "+", "e"] },
			"an escaped `/` stays in its segment, `+` is no space, an empty segment is dropped",
		);
		assert.deepEqual(modalRouteOf("/?modal=knolo.chrome.me&modal=x.y"), {
			kind: "modal-route",
			modalRoute: me,
			piece: [],
		});
	});

	it("reads a value naming no modal route readably as malformed", () => {
		for (const at of [
			"/?modal=",
			"/?modal",
			"/?modal=Knolo.Chrome",
			"/?modal=knolo.chrome.me/%E0%A4%A",
			"/?modal=a~b",
		])
			assert.deepEqual(modalRouteOf(at), { kind: "malformed" }, at);
	});

	it("writes it last over any page, and reads back what it wrote", () => {
		const page = targetPath(
			[knolo],
			{ kind: "workspace", workspace: knolo },
			{ kind: "app", app: ids.view("acme.board.app") },
		);
		assert.equal(modalRoutePath(page, me), "/w/knolo?app=acme.board.app&modal=knolo.chrome.me");
		assert.equal(modalRoutePath("/", me, ["sign-ins"]), "/?modal=knolo.chrome.me/sign-ins");
		assert.equal(modalRoutePath("/no-such-screen", me), "/no-such-screen?modal=knolo.chrome.me");
		const piece = ["a/b", "c d", "e:f", "+"];
		const written = modalRoutePath(homePath([], ids.view("knolo.home.app")), me, piece);
		assert.equal(written, "/?app=knolo.home.app&modal=knolo.chrome.me/a%2Fb/c%20d/e:f/%2B");
		assert.deepEqual(modalRouteOf(written), { kind: "modal-route", modalRoute: me, piece });
		assert.equal(pageOf(written), "/?app=knolo.home.app");
		for (const bad of ["", ".", ".."])
			assert.throws(() => modalRoutePath("/", me, [bad]), /an address segment can't be/, `"${bad}"`);
	});
});

describe("the base's segments", () => {
	it("reserves t, p, g, settings and -, and takes view and app ids of a plugin name's characters", () => {
		assert.deepEqual([...RESERVED_SEGMENTS].sort(), ["-", "g", "p", "settings", "t"]);
		assert.ok(VIEW_ID.test("knolo.coding.app") && VIEW_ID.test("acme.polls.results"));
		assert.ok(!VIEW_ID.test("Coding") && !VIEW_ID.test("a~b") && !VIEW_ID.test("a:b") && !VIEW_ID.test(""));
		assert.ok(!VIEW_ID.test("@acme/polls.results") && !VIEW_ID.test("a/b"), "a view id holds no `@` or `/`");
		assert.ok(VIEW_ID.test("a".repeat(256)) && !VIEW_ID.test("a".repeat(257)));
		assert.ok(!["a_b.c", "a.b--c", "a.-b", "a.b-", "a..b"].some((id) => VIEW_ID.test(id)), "a view id is kebab case");
		assert.ok(
			!["2d.polls.x", "acme.9.x", "acme.polls.2x"].some((id) => VIEW_ID.test(id)),
			"each part starts with a letter",
		);
		assert.ok(VIEW_ID.test("acme.polls-2x.x2"));
	});
});
