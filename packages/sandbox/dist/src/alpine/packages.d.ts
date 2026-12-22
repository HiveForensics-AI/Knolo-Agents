import type { Architecture } from "../build/config.js";
import type { ApkMeta } from "./types.js";
/**
 * Maximum age of a cached APKINDEX before builds refresh it in `ms`
 *
 * Alpine ships security fixes as package updates within a release branch, so
 * an index that is never refreshed silently pins builds to outdated packages.
 */
export declare const APK_INDEX_MAX_AGE_MS: number;
/** Parse an APKINDEX file into package metadata records */
export declare function parseApkIndex(content: string): ApkMeta[];
/** Install Alpine packages with dependency resolution */
export declare function installPackages(targetDir: string, packages: string[], arch: Architecture, cacheDir: string, log: (msg: string) => void): Promise<void>;
export declare function refreshPackageIndexes(repos: string[], arch: Architecture, cacheDir: string): Promise<string[]>;
export declare function runPostBuildCommands(rootfsDir: string, commands: string[], targetArch: Architecture, log: (msg: string) => void): void;
