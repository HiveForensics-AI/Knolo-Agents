import type { Architecture } from "./config.js";
export declare function alpineBuildCacheDirectory(): string;
export declare function inspectAlpineBuildCache(cacheDir?: string): {
    cacheDir: string;
    minirootfs: Array<{
        version: string;
        arch: Architecture;
        modifiedAt: string;
    }>;
    indexes: Array<{
        file: string;
        modifiedAt: string;
        kernelPackages: Array<{
            name: string;
            version: string;
        }>;
    }>;
    packageArchiveCount: number;
    sizeBytes: number;
};
export declare function removeAlpineBuildCache(cacheDir?: string): {
    removedEntries: number;
    removedBytes: number;
};
export declare function updateAlpineBuildCache(options: {
    arch: Architecture;
    version: string;
    branch?: string;
    mirror?: string;
    cacheDir?: string;
}): Promise<string[]>;
