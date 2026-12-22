declare const TRUFFLEHOG_REGISTRY_SCHEMA: 1;
type SupportedPlatform = "darwin-arm64" | "darwin-x64" | "linux-arm64" | "linux-x64";
type TrufflehogRegistryBuild = {
    /** tool version */
    version: string;
    /** target platform */
    platform: SupportedPlatform;
    /** binary archive url */
    url: string;
    /** binary archive checksum */
    sha256?: string;
    /** source archive url */
    sourceUrl?: string;
    /** source archive checksum */
    sourceSha256?: string;
};
type BuiltinTrufflehogRegistry = {
    /** registry schema version */
    schema: typeof TRUFFLEHOG_REGISTRY_SCHEMA;
    /** named refs mapped by platform to build ids */
    refs: Record<string, Partial<Record<SupportedPlatform, string>>>;
    /** build-id keyed sources */
    builds: Record<string, TrufflehogRegistryBuild>;
};
export interface EnsureTrufflehogOptions {
    /** explicit cache/store directory */
    storeDir?: string;
    /** optional logger */
    log?: (msg: string) => void;
}
export interface TrufflehogStatus {
    /** helper ref */
    ref: string;
    /** helper version */
    version: string;
    /** resolved platform key */
    platform: SupportedPlatform;
    /** managed install path */
    managedPath: string;
    /** whether a managed binary already exists */
    installed: boolean;
    /** download url for this platform */
    downloadUrl: string;
    /** build id */
    buildId: string;
}
export declare function getTrufflehogStoreDirectory(): string;
declare function installedBinaryPath(storeDir: string, buildId: string): string;
declare function installedSourcePath(storeDir: string, buildId: string): string;
declare function resolveSupportedPlatform(platform?: string, arch?: string): SupportedPlatform;
declare function parseBuiltinTrufflehogRegistry(raw: unknown, sourceUrl: string): BuiltinTrufflehogRegistry;
export declare function ensureTrufflehogSourceDir(options?: Omit<EnsureTrufflehogOptions, "binaryPath">): Promise<string>;
export declare function ensureTrufflehogBinary(options?: EnsureTrufflehogOptions): Promise<string>;
export declare function getTrufflehogStatus(options?: Omit<EnsureTrufflehogOptions, "log">): Promise<TrufflehogStatus>;
export declare const __test: {
    resolveSupportedPlatform: typeof resolveSupportedPlatform;
    installedBinaryPath: typeof installedBinaryPath;
    installedSourcePath: typeof installedSourcePath;
    parseBuiltinTrufflehogRegistry: typeof parseBuiltinTrufflehogRegistry;
};
export {};
