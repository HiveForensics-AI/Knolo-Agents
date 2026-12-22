export { cacheBaseDir } from "../cache.js";
export declare function computeFileHash(filePath: string): string;
export declare function downloadToBuffer(url: string, expectedSha256: string | undefined, userAgent: string, options?: {
    downloadLabel?: string;
    checksumLabel?: string;
}): Promise<Buffer>;
