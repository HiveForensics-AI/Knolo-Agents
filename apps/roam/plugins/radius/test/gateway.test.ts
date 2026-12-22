// Where this Knolo's Radius is: the gateway (the base's `radiusGateway`, the rule the Radius plugin and knolo-ai's Radius
// provider share) is Radius's own by default, else `KNOLO_ROAM_RADIUS_GATEWAY` as an `https:` origin or a loopback `http:`
// one, nothing else; the shell framing the Knolo's page (`gateway.ts`) is Radius's own for the default gateway, else
// `KNOLO_ROAM_RADIUS_SHELL` when it is an origin, else none.

import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { radiusGateway } from "@knolo/roam/v1/server";
import { shellOf } from "../gateway.ts";

/** Radius's own gateway. */
const DEFAULT_GATEWAY = "https://radius.example.invalid";

afterEach(() => {
	delete process.env.KNOLO_ROAM_RADIUS_GATEWAY;
	delete process.env.KNOLO_ROAM_RADIUS_SHELL;
});

describe("the gateway", () => {
	it("is Radius's own by default, an https: origin or a loopback http: one, and nothing else", () => {
		assert.equal(radiusGateway(), DEFAULT_GATEWAY);
		process.env.KNOLO_ROAM_RADIUS_GATEWAY = "https://radius.example.com/some/path";
		assert.equal(radiusGateway(), "https://radius.example.com");
		process.env.KNOLO_ROAM_RADIUS_GATEWAY = "http://127.0.0.1:8080";
		assert.equal(radiusGateway(), "http://127.0.0.1:8080");
		for (const refused of ["http://radius.example.com", "file:///etc/passwd", "not a url"]) {
			process.env.KNOLO_ROAM_RADIUS_GATEWAY = refused;
			assert.throws(() => radiusGateway(), /KNOLO_ROAM_RADIUS_GATEWAY/, `${refused} is refused`);
		}
	});
});

describe("the shell", () => {
	it("is Radius's own for the default gateway, else KNOLO_ROAM_RADIUS_SHELL when it is an origin, else none", () => {
		assert.equal(shellOf(DEFAULT_GATEWAY), "https://radius.knolo.example");
		assert.equal(shellOf("http://127.0.0.1:8080"), undefined);
		process.env.KNOLO_ROAM_RADIUS_SHELL = "http://127.0.0.1:9090";
		assert.equal(shellOf("http://127.0.0.1:8080"), "http://127.0.0.1:9090");
		process.env.KNOLO_ROAM_RADIUS_SHELL = "http://127.0.0.1:9090/path";
		assert.throws(() => shellOf("http://127.0.0.1:8080"), /KNOLO_ROAM_RADIUS_SHELL/);
	});
});
