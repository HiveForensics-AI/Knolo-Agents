import { formatUserAgent } from "@knolo/ai";

/** knolo's `User-Agent` for its own network requests; the same detailed form knolo-ai sends to providers. */
export function getKnoloUserAgent(version: string): string {
	return formatUserAgent({ userAgent: "detailed", version, client: "knolo-agent" });
}
