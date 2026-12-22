// The Radius plugin's `KnoloRelay` (`knolo-relay.ts`), asked as the desktop apps ask it, through the host bridge's command
// `knolo-look-up`, on Knolo Roam's real server signed in through the real plugin to a stand-in Radius (`radius-world.ts`): a
// Radius server id (a UUID) names the Knolo this Knolo's sign-in lists with that id, the owner's own or one shared with the
// owner in any organization, the first listed when it is listed twice; the answer names it as `radius-knolos` does. A
// UUID the sign-in doesn't list, also while Radius offers the account no Knolo, is not the relay's (`notClaimed`, no other
// relay knowing it); while Radius fails to list the Knolos (a failure, an answer of another shape), `unreachable`; while
// the Knolo isn't signed in, `signedOut`. An id that is no UUID is no Radius server id: `notClaimed`, Radius not asked.
//
// Every case runs beside another gateway's relay (`test/plugins/gateway-relay`, asked first: Chord orders contributions
// by the plugin's folder name), so each Radius server id above is answered by the radius plugin with the other relay
// passing it on; the other relay's id (`acme-…`) is that relay's.
//
// One server for the file: each case signs in or out itself and sets the stand-in's Knolos and its feature anew, which is
// all the cases share.

import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, type JsonValue, uuidv7 } from "@knolo/roam/v1";
import { ServerCommands } from "@knolo/roam/v1/server";
import { PREFIX } from "../../../test/plugins/gateway-relay/server.ts";
import { ORGANIZATION } from "../../../test/radius-stand-in.ts";
import { onlyBuiltIns } from "../../../test/support.ts";
import { RadiusAccess } from "../contract.server.ts";
import type { StandInKnolo } from "./radius.ts";
import { RADIUS_BUILT_INS, type RadiusWorld, radiusWorld } from "./radius-world.ts";

/** The other gateway's relay (a test plugin), knowing the ids starting with `PREFIX`. */
const GATEWAY_RELAY = fileURLToPath(new URL("../../../test/plugins/gateway-relay/", import.meta.url));

/** The route the cases look up. */
const ROUTE = "/at/w/abc/-/x?app=knolo.coding.app&q=a%2Fb#entry-3";

let w: RadiusWorld;

before(async () => {
	w = await radiusWorld({ leaveOut: onlyBuiltIns(...RADIUS_BUILT_INS, "host-bridge"), plugins: [GATEWAY_RELAY] });
});

after(() => w?.close());

beforeEach(async () => {
	w.radius.knolos.splice(0);
	w.radius.knoloShell = true;
	w.radius.listingDown = false;
	if ((await w.t.host.registry(RadiusAccess, context)).value === undefined) await w.signIn();
});

/** Runs the owner's command `name` with `args`: its answer. */
async function run(name: string, args?: JsonValue): Promise<unknown> {
	return (await w.t.host.registry(ServerCommands, context)).value.get(name)!.run(context, args);
}

/** What `knolo-look-up` answers for Knolo `knolo` at `ROUTE`. */
function lookUp(knolo: string): Promise<unknown> {
	return run("knolo-look-up", { knolo, route: ROUTE });
}

/** The answer for Knolo `server` of organization `organization` (an id). */
function named(organization: string, server: string): unknown {
	return { kind: "knolo", relay: "knolo.radius", knolo: { gateway: w.radius.gateway, organization, server } };
}

/** What the lookup answers for an id no relay knows. */
const NOT_CLAIMED = { kind: "notClaimed" };

/** What the radius plugin answers while Radius can't be asked for the listing. */
const UNREACHABLE = { kind: "unreachable", relay: "knolo.radius" };

/** The owner's own Knolo `server`. */
function own(server: string): StandInKnolo {
	return { serverId: server, status: "online" };
}

/** Knolo `server` shared with the owner from organization `org-2`. */
function shared(server: string): StandInKnolo {
	return { serverId: server, status: "online", shared: true, organization: "org-2" };
}

/** A row: the Knolos listed and what a lookup of the new server id `server` answers. */
type Row = {
	readonly name: string;
	readonly listed: (server: string) => StandInKnolo[];
	readonly expected: (server: string) => unknown;
};

const ROWS: readonly Row[] = [
	{
		name: "names the owner's own Knolo",
		listed: (s) => [own(s)],
		expected: (s) => named(ORGANIZATION, s),
	},
	{
		name: "names a Knolo shared with the owner, in its organization",
		listed: (s) => [shared(s)],
		expected: (s) => named("org-2", s),
	},
	{
		name: "names the first listed of a server id listed twice",
		listed: (s) => [shared(s), own(s)],
		expected: (s) => named("org-2", s),
	},
	{
		name: "is notClaimed for a server id the sign-in doesn't list",
		listed: () => [own(uuidv7())],
		expected: () => NOT_CLAIMED,
	},
	{
		name: "is notClaimed for an own Knolo of another organization than the sign-in's (not listed)",
		listed: (s) => [{ serverId: s, status: "online", organization: "org-2" }],
		expected: () => NOT_CLAIMED,
	},
];

describe("a Radius server id", () => {
	for (const c of ROWS) {
		it(c.name, async () => {
			const server = uuidv7();
			w.radius.knolos.push(...c.listed(server));
			assert.deepEqual(await lookUp(server), c.expected(server), `${c.name}: the answer`);
		});
	}

	it("names the Knolo as radius-knolos names it", async () => {
		const server = uuidv7();
		w.radius.knolos.push(shared(server));
		const knolos = (await run("radius-knolos")) as {
			gateway: string;
			knolos: { server: string; organization: { id: string } }[];
		};
		const listed = knolos.knolos[0]!;
		assert.deepEqual(((await lookUp(server)) as { knolo: unknown }).knolo, {
			gateway: knolos.gateway,
			organization: listed.organization.id,
			server: listed.server,
		});
	});

	it("is notClaimed while Radius offers the sign-in no Knolo", async () => {
		w.radius.knoloShell = false;
		assert.deepEqual(await lookUp(uuidv7()), NOT_CLAIMED, "no Knolo offered: the answer");
	});

	it("answers unreachable while Radius fails to list the Knolos", async () => {
		w.radius.knolos.push(own(uuidv7()));
		w.radius.listingDown = true;
		assert.deepEqual(await lookUp(uuidv7()), UNREACHABLE, "a listing that fails: the answer");
	});

	it("answers unreachable for a listing of another shape", async () => {
		w.radius.breakListing({ servers: "none" });
		assert.deepEqual(await lookUp(uuidv7()), UNREACHABLE, "a listing of another shape: the answer");
	});

	it("answers signedOut while the Knolo isn't signed in", async () => {
		await run("radius-logout");
		assert.deepEqual(await lookUp(uuidv7()), { kind: "signedOut", relay: "knolo.radius" }, "signed out: the answer");
	});
});

describe("an id that is no Radius server id", () => {
	it("is notClaimed, Radius not asked", async () => {
		const asked = w.radius.listings();
		assert.deepEqual(await lookUp("not-a-server-id"), NOT_CLAIMED, "a plain id: the answer");
		assert.deepEqual(await lookUp(uuidv7().toUpperCase()), { kind: "notClaimed" }, "an upper-case UUID: the answer");
		assert.equal(w.radius.listings(), asked, "no listing asked for");
	});
});

describe("an id of another gateway's relay", () => {
	it("is that relay's", async () => {
		const knolo = `${PREFIX}1`;
		assert.deepEqual(await lookUp(knolo), {
			kind: "knolo",
			relay: "roam-test-gateway-relay",
			knolo: { server: knolo },
		});
	});
});
