// The base's own routes under both prefixes (`src/base-routes.ts`): `baseRoutes` serves each route under `/_knolo-roam/`
// under the old prefix `/_p4/` too, the same route, and leaves every other one alone. (On a real server:
// `boot.test.ts`.)

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { HttpRoute } from "@knolo/roam/v1/server";
import { baseRoutes } from "../src/base-routes.ts";

describe("baseRoutes", () => {
	it("serves each route under /_knolo-roam/ under /_p4/ too, the same route, and no other", () => {
		const route =
			(value: string): HttpRoute =>
			async () => ({ kind: "json", value });
		const page = route("page");
		const check = route("check");
		const other = route("other");
		const served = baseRoutes({
			"GET /_knolo-roam/invite/link.css": page,
			"GET /_knolo-roam/signed-in": check,
			"GET /x/acme.polls/_knolo-roam/": other,
		});
		assert.deepEqual(Object.keys(served).sort(), [
			"GET /_knolo-roam/invite/link.css",
			"GET /_knolo-roam/signed-in",
			"GET /_p4/invite/link.css",
			"GET /_p4/signed-in",
			"GET /x/acme.polls/_knolo-roam/",
		]);
		assert.equal(served["GET /_p4/invite/link.css"], page);
		assert.equal(served["GET /_p4/signed-in"], check);
	});
});
