import type { Architecture } from "../build/config.js";
/**
 * Return the (cached) host node architecture.
 *
 * On Apple Silicon running under Rosetta, this will eventually become "arm64"
 * after a background sysctl probe completes.
 */
export declare function getHostNodeArchCached(): NodeJS.Architecture;
/**
 * Normalize an architecture alias (`arm64`, `amd64`, `x64`, ...) to the
 * canonical guest architecture name, or `null` if it is not recognized.
 */
export declare function normalizeArchitecture(value: string | undefined | null): Architecture | null;
export declare function detectHostArchitectureSync(): Architecture;
