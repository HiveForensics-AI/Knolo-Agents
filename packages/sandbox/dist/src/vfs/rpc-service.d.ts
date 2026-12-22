import type { VirtualProvider } from "./node/index.js";
import type { FsRequest, FsResponse } from "../sandbox/virtio-protocol.js";
export declare const MAX_RPC_DATA: number;
export type FsRpcMetrics = {
    /** total request count */
    requests: number;
    /** total error count */
    errors: number;
    /** total bytes read in `bytes` */
    bytesRead: number;
    /** total bytes written in `bytes` */
    bytesWritten: number;
    /** per-op request counts */
    ops: Record<string, number>;
};
export type FsRpcServiceOptions = {
    /** optional log sink */
    logger?: (message: string) => void;
};
export declare class FsRpcService {
    private nextIno;
    private nextHandle;
    private readonly pathToIno;
    private readonly inoToPaths;
    private readonly handles;
    private readonly readdirCache;
    private readonly readdirInFlight;
    private readdirCacheVersion;
    /** tail of the request chain; requests run strictly one after another */
    private requestQueue;
    private readonly logger?;
    private readonly provider;
    readonly metrics: FsRpcMetrics;
    constructor(provider: VirtualProvider, options?: FsRpcServiceOptions);
    /**
     * Handle one fs-rpc request.
     *
     * Requests are processed strictly in arrival order, one at a time.  Path
     * based providers (notably `RealFSProvider`) validate a path and then use it
     * in a separate syscall; if a guest could pipeline a mutation (e.g. swapping
     * a directory for one containing a symlink) between those two steps, host
     * operations could escape the mount root.  `sandboxfs` only ever has one
     * request in flight, so serializing costs nothing for well-behaved guests.
     */
    handleRequest(message: FsRequest): Promise<FsResponse>;
    private handleRequestNow;
    close(): Promise<void>;
    private dispatch;
    private handleLookup;
    private handleGetattr;
    private handleReadlink;
    private handleReaddir;
    private handleOpen;
    private handleRead;
    private handleWrite;
    private handleCreate;
    private handleMkdir;
    private handleSymlink;
    private handleUnlink;
    private handleRmdir;
    private handleRename;
    private handleLink;
    private handleAccess;
    private handleTruncate;
    private handleChmod;
    private handleFallocate;
    private handleCopyFileRange;
    private handleRelease;
    private handleStatfs;
    private truncatePath;
    private record;
    private readCachedDirEntries;
    private setReaddirCacheEntry;
    private invalidateReaddirCacheEntries;
    private ensureIno;
    private requirePath;
    private allocateHandle;
    private getHandle;
    private removeMapping;
    private renameMapping;
}
