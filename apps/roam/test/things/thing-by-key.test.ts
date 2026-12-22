// Things named by key (`thing-by-key.ts`, target §8 "Things named by key"): `"<kind>:<key>"` reads as a keyed thing,
// `"<kind>"` as the kind's seeded thing, anything else as invalid with a value-free reason; a keyed thing's id is the
// one its keyed make takes (`thingIdFor`), made or not.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { type KindName, namedThing, uuidv7, type WorkspaceId } from "@knolo/roam/v1";
import { keyedThingId } from "@knolo/roam/v1/server";
import { derivedId } from "../../src/things/keyed-make.ts";

describe("namedThing", () => {
	it("reads a kind and a key: a keyed thing (the key may hold `:` and dots)", () => {
		assert.deepEqual(namedThing({ thing: "knolo.mcp.server:linear" }), {
			kind: "keyed",
			thingKind: "knolo.mcp.server",
			key: "linear",
		});
		assert.deepEqual(namedThing({ thing: "knolo.mcp.server:knolo.radius.mcp" }), {
			kind: "keyed",
			thingKind: "knolo.mcp.server",
			key: "knolo.radius.mcp",
		});
		assert.deepEqual(namedThing({ thing: "acme.polls.poll:a:b" }), {
			kind: "keyed",
			thingKind: "acme.polls.poll",
			key: "a:b",
		});
	});

	it("reads a kind alone: the kind's seeded thing", () => {
		assert.deepEqual(namedThing({ thing: "knolo.environments.this-device" }), {
			kind: "seeded",
			thingKind: "knolo.environments.this-device",
		});
	});

	it("refuses what no kind is named so, and a key out of bounds, without quoting the value", () => {
		for (const thing of [
			"linear",
			"knolo.mcp",
			"mcp.tools.server:x",
			"Knolo.Mcp.Server:x",
			"knolo..server:x",
			"knolo.mcp.server_x:y",
			":linear",
		]) {
			const named = namedThing({ thing });
			assert.equal(named.kind, "invalid", thing);
			assert.ok(named.kind === "invalid" && !named.reason.includes(thing), thing);
		}
		assert.deepEqual(namedThing({ thing: "knolo.mcp.server:" }), {
			kind: "invalid",
			reason: "a key is 1 to 200 characters",
		});
		assert.equal(namedThing({ thing: `knolo.mcp.server:${"k".repeat(201)}` }).kind, "invalid");
		assert.equal(namedThing({ thing: `knolo.mcp.server:${"k".repeat(200)}` }).kind, "keyed");
	});
});

describe("keyedThingId", () => {
	it("is the id a keyed make of that kind and key takes in that Knolo", () => {
		const knolo = uuidv7() as WorkspaceId;
		const named = { kind: "keyed", thingKind: "knolo.mcp.server" as KindName, key: "linear" } as const;
		assert.equal(keyedThingId(knolo, named), derivedId(knolo, named.thingKind, "linear"));
		assert.notEqual(keyedThingId(uuidv7() as WorkspaceId, named), keyedThingId(knolo, named));
	});
});
