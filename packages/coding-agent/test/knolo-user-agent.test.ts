import { describe, expect, it } from "vitest";
import { getKnoloUserAgent } from "../src/utils/knolo-user-agent.ts";

describe("getKnoloUserAgent", () => {
	it("formats the user agent expected by Knolo Agents", () => {
		const runtime = process.versions.bun ? `bun/${process.versions.bun}` : `node/${process.version}`;
		const userAgent = getKnoloUserAgent("1.2.3");

		expect(userAgent).toBe(`knolo/1.2.3 (${process.platform}; ${runtime}; ${process.arch}) knolo-agent`);
		expect(userAgent).toMatch(/^knolo\/[^\s()]+ \([^;()]+;\s*[^;()]+;\s*[^()]+\) knolo-agent$/);
	});
});
