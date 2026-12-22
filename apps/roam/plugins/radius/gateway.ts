// The Radius shell that frames this Knolo's page at a gateway (`shellOf`), and the Knolo's page there (`shellPageOf`). Which
// gateway this Knolo uses is the base's one rule (`radiusGateway`, `/v1/server`), shared with knolo-ai's Radius provider.

/** Radius's own gateway, whose shell is Radius's own (`DEFAULT_SHELL`). */
export const DEFAULT_GATEWAY = "https://radius.example.invalid";

/** The Radius shell of the default gateway: the origin that frames a Knolo's page there (cortex's `RADIUS_UI_ORIGIN`). */
const DEFAULT_SHELL = "https://radius.knolo.example";

/**
 * The origin of the Radius shell that frames this Knolo's page when it is connected through `gateway`: Radius's own for
 * the default gateway, else `KNOLO_ROAM_RADIUS_SHELL` when set (another Radius, a test's stand-in); `undefined` when
 * unknown, so nothing may frame the page. Radius names no shell of a gateway, so the Knolo knows it this way.
 */
export function shellOf(gateway: string): string | undefined {
	if (gateway === DEFAULT_GATEWAY) return DEFAULT_SHELL;
	// A trust boundary: the server's environment.
	const configured = process.env.KNOLO_ROAM_RADIUS_SHELL;
	if (configured === undefined || configured === "") return undefined;
	if (!URL.canParse(configured) || new URL(configured).origin !== configured) {
		throw new Error(`radius: KNOLO_ROAM_RADIUS_SHELL must be an origin, not ${configured}`);
	}
	return configured;
}

/**
 * The Knolo's page in Radius shell `shell`: server `server` of organization `organization` (the shell resolves an
 * organization's id as its slug); a page's path after it opens that page there.
 */
export function shellPageOf(shell: string, organization: string, server: string): string {
	return `${shell}/knolo/${encodeURIComponent(organization)}/${server}`;
}
