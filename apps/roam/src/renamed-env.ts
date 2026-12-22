// The environment variables people set, by their names before the rename to Knolo Roam: no longer read, each still set
// says so once at the server's start (`bin.ts`), naming the variable that took its place. Only whether one is set is
// asked, never its value.

/** Each old name and the name read in its place. */
const RENAMED = [
	["P4_RADIUS_GATEWAY", "KNOLO_ROAM_RADIUS_GATEWAY"],
	["P4_RADIUS_SHELL", "KNOLO_ROAM_RADIUS_SHELL"],
	["P4_MODEL_CATALOG", "KNOLO_ROAM_MODEL_CATALOG"],
	["P4_LOCAL_PI_ENV", "KNOLO_ROAM_LOCAL_KNOLO_ENV"],
	["P4_KNOLO_ENV_DAEMONS", "KNOLO_ROAM_KNOLO_ENV_DAEMONS"],
] as const;

/** A warning line for each old name set in `env`, in `RENAMED`'s order. */
export function renamedEnvWarnings(env: NodeJS.ProcessEnv): string[] {
	return RENAMED.filter(([old]) => Object.hasOwn(env, old)).map(
		([old, now]) => `knolo-roam: ${old} is no longer read; set ${now}`,
	);
}
