// knolo-ai's Radius browser sign-in (the built-in `knolo.providers.radius` model provider's flow) finishing through Knolo's
// redirect catcher, end to end on the real server against a stand-in Radius (`test/radius-stand-in.ts`): a person's
// page starts it over its link from a loopback page, picks the browser, the provider's address sends the browser back
// to Knolo's own callback on the page's origin, and the code exchanged there finishes the attempt with Radius's tokens.

import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { BACKGROUND_CONTEXT as context, type KnoloRoamPrincipal, until } from "@knolo/roam/v1";
import { type Attempt, CredentialSignIn, flowOf } from "@knolo/roam/v1/auth";
import { builtInKindOf } from "@knolo/roam/v1/providers";
import { CredentialSignIns, OAUTH_CALLBACK_PATH } from "@knolo/roam/v1/server/auth";
import { person, type TestServer, testServer, within } from "@knolo/roam/v1/testing";
import { type StandInRadius, startOAuthRadius } from "../../../test/radius-stand-in.ts";

// knolo-ai's Radius provider has a built-in kind.
const RADIUS = flowOf(builtInKindOf("radius")!);

let radius: StandInRadius;
let knolo: TestServer;
let ann: Extract<KnoloRoamPrincipal, { kind: "person" }>;
let gatewayBefore: string | undefined;

beforeEach(async () => {
	radius = await startOAuthRadius();
	// The gateway the Knolo's Radius provider signs in to (`src/api/v1/shared/providers.ts`), read when it loads.
	gatewayBefore = process.env.KNOLO_ROAM_RADIUS_GATEWAY;
	process.env.KNOLO_ROAM_RADIUS_GATEWAY = radius.gateway;
	knolo = await testServer({ plugins: [], leaveOut: ["radius"] }, context);
	ann = await person(knolo, { name: "Ann" }, context);
});

afterEach(async () => {
	try {
		await knolo.close(context);
	} finally {
		if (gatewayBefore === undefined) delete process.env.KNOLO_ROAM_RADIUS_GATEWAY;
		else process.env.KNOLO_ROAM_RADIUS_GATEWAY = gatewayBefore;
		await radius.close();
	}
});

/** Ann's current attempt once it passes `done`. */
function attemptOf(done: (attempt: Attempt | null) => boolean) {
	return knolo.host.root(async (ctx) => {
		const signIns = await ctx.get(CredentialSignIns, { person: ann.person });
		return until(signIns.attempt, done, within("Ann's Radius sign-in", ctx));
	}, context);
}

describe("Radius's browser sign-in through Knolo's redirect catcher", () => {
	it("returns the browser to Knolo's callback on the page's origin and finishes with Radius's tokens", async () => {
		const origin = `http://127.0.0.1:${knolo.port}`;
		const annsPage = await knolo.client(ann, context);
		// knolo-ai's Radius flow asks how to sign in: the start answers it, the browser.
		const attempt = await (await annsPage.get(CredentialSignIn, {}, context)).start(
			{ flow: RADIUS, method: "oauth", way: { kind: "option", option: "browser" } },
			context,
		);

		// The provider's address names Knolo's own callback on the page's origin.
		const shown = await attemptOf((a) => a?.notices.some(({ type }) => type === "auth_url") === true);
		const notice = shown?.notices.find(({ type }) => type === "auth_url");
		const authorize = new URL(notice?.type === "auth_url" ? notice.url : "");
		assert.equal(authorize.searchParams.get("redirect_uri"), `${origin}${OAUTH_CALLBACK_PATH}`);

		// The browser at Radius's page, sent back to Knolo with the code.
		const approved = await fetch(authorize, { redirect: "manual" });
		assert.equal(approved.status, 302);
		const back = new URL(approved.headers.get("location") ?? "");
		assert.equal(`${back.origin}${back.pathname}`, `${origin}${OAUTH_CALLBACK_PATH}`);
		const page = await fetch(back);
		assert.equal(page.status, 200);
		assert.match(await page.text(), /Knolo received the reply\. You can close this tab/);

		await attemptOf((a) => a?.attempt === attempt && a.status === "done");
		const credential = await knolo.host.root(async (ctx) => {
			const signIns = await ctx.get(CredentialSignIns, { person: ann.person });
			return (await signIns.adopt({ attempt, flow: RADIUS }, ctx)).credential;
		}, context);
		assert.equal((credential as { type: string }).type, "oauth");
		assert.equal(radius.oauth.valid.has((credential as { access: string }).access), true, "Radius's access token");
		assert.deepEqual(radius.oauth.redirects, [`${origin}${OAUTH_CALLBACK_PATH}`]);
	});
});
