// Home's Global things (`global-things.ts`) on page stand-ins: the public address is in effect while others reach the
// Knolo somewhere, at a public base (`PublicBase`: Radius's remote access, on, or a host name of its own); with
// neither it is muted, only on this device.

import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { constant, BACKGROUND_CONTEXT as context } from "@knolo/roam/v1";
import { PublicAddressKind } from "@knolo/roam/v1/public-address";
import { ids } from "@knolo/roam/v1/testing";
import { type PageStandIns, pageStandIns, standIn } from "@knolo/roam/v1/testing/page";
import { waitFor } from "@testing-library/dom";
import { useGlobalThings } from "../global-things.ts";

const knolo = ids.workspace("knolo");
const address = ids.thing("address", PublicAddressKind);

/**
 * The page: Knolo with the public address and its host names `hosts`, the Knolo's public base `publicBase` (by default
 * its first host name's, as the server answers it).
 */
function addressPage(hosts: readonly string[], publicBase?: string) {
	return pageStandIns(
		{
			builtIns: ["things"],
			as: { person: ids.person("anna"), name: "Anna", owner: true },
			tree: {
				workspace: knolo,
				kind: ids.kind("knolo.things.knolo"),
				name: "Knolo",
				things: [{ thing: address, kind: PublicAddressKind.name, name: "Public address", ticks: ["edit"] }],
			},
			kinds: [PublicAddressKind],
			...(publicBase === undefined ? {} : { publicBase }),
			...(hosts[0] === undefined ? {} : { publicHost: `https://${hosts[0]}` }),
			serve: [
				standIn(PublicAddressKind, ({ answer }) => ({
					hosts: () => constant([...hosts]),
					others: () => constant([]),
					change: (args, ctx) => answer("change", args, ctx),
				})),
			],
		},
		context,
	);
}

/** The public address's effect as Home draws it. */
function Effect() {
	const things = useGlobalThings(knolo);
	const thing = things.kind === "ready" ? things.things.find((each) => each.thing === address) : undefined;
	return <output data-effect={thing === undefined ? "" : thing.effect.kind === "on" ? "on" : thing.effect.why} />;
}

const effect = () => document.querySelector<HTMLElement>("[data-effect]")?.dataset.effect;

describe("Home's public address square", () => {
	let page: PageStandIns | undefined;
	afterEach(() => page?.close(context));

	it("is muted, only on this device, with no public base and no host name", async () => {
		page = await addressPage([]);
		page.render(<Effect />);
		await waitFor(() => assert.equal(effect(), "Only on this device"));
		assert.deepEqual(page.errors, []);
	});

	it("is in effect at a public base (remote access on)", async () => {
		page = await addressPage([], "https://knolo.radius.example");
		page.render(<Effect />);
		await waitFor(() => assert.equal(effect(), "on"));
	});

	it("is in effect with a host name of its own", async () => {
		page = await addressPage(["p4.example.com"]);
		page.render(<Effect />);
		await waitFor(() => assert.equal(effect(), "on"));
	});
});
