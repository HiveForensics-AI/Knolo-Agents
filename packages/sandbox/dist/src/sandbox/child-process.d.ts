import type { EventEmitter } from "node:events";
import type { ChildProcess } from "node:child_process";
/** SIGKILL all tracked child processes (best-effort) */
export declare function killActiveChildren(): void;
/** Number of currently tracked child processes */
export declare function getActiveChildrenCount(): number;
/** Track a child so it is killed when the host process exits */
export declare function trackChild(child: ChildProcess): void;
/** Re-emit child stdout/stderr chunks as `log` events on `emitter` */
export declare function forwardChildLogs(emitter: EventEmitter, child: ChildProcess): void;
/**
 * Best-effort shutdown of a VMM child process.
 *
 * - SIGTERM first
 * - SIGKILL after a short grace period
 * - never hang forever waiting on an "exit" event
 *
 * CI runners (notably Linux/KVM) have occasionally exhibited situations where
 * the VMM does not terminate promptly and keeps Node alive via its stdio
 * pipes. In that case we fall back to destroying the pipes + unref'ing the
 * child so the process can still exit.
 */
export declare function terminateChild(child: ChildProcess, options?: {
    /** hard cap on waiting for exit in `ms` */
    closeTimeoutMs?: number;
    /** delay between SIGTERM and SIGKILL in `ms` */
    sigkillAfterMs?: number;
}): Promise<void>;
