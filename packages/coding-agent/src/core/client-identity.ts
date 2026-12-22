import { type ClientIdentity, KNOLO_ATTRIBUTION } from "@knolo/ai";
import type { GoogleAiUltraClient } from "@knolo/ai/providers/google-ai-ultra";
import { VERSION } from "../config.ts";

/**
 * Google AI Ultra sign-in stays disabled until a Knolo-owned OAuth client exists.
 * Set KNOLO_GOOGLE_AI_ULTRA_CLIENT_ID and KNOLO_GOOGLE_AI_ULTRA_CLIENT_SECRET to enable it.
 */
export function getGoogleAiUltraClient(): GoogleAiUltraClient | undefined {
	const clientId = process.env.KNOLO_GOOGLE_AI_ULTRA_CLIENT_ID?.trim();
	const clientSecret = process.env.KNOLO_GOOGLE_AI_ULTRA_CLIENT_SECRET?.trim();
	if (!clientId || !clientSecret) return undefined;
	return { clientId, clientSecret };
}

/**
 * How Knolo Agent requests identify themselves to providers: a detailed `User-Agent`
 * with this build's version, and attribution to Knolo Agent as a CLI agent.
 */
export function getClientIdentity(): ClientIdentity {
	return {
		userAgent: "detailed",
		version: VERSION,
		client: "knolo-agent",
		attribution: KNOLO_ATTRIBUTION,
	};
}
