/** Options for a single guest tmpfs mount */
export type GuestTmpfsMountOptions = {
    /** max size (`bytes`, or `k`/`m`/`g` suffix, or `%` of guest memory; default: half of guest memory) */
    size?: string | number;
    /** octal permission mode of the mount root (default: "1777") */
    mode?: string;
};
/**
 * Guest tmpfs mounts created by `/init` (guest path -> options)
 *
 * Replaces the built-in set entirely.  An empty object disables all scratch
 * tmpfs mounts so those paths are backed by the root disk instead.
 */
export type GuestTmpfsMounts = Record<string, GuestTmpfsMountOptions>;
/** Built-in tmpfs mounts used by `/init` when no `tmpfs` option is given */
export declare const DEFAULT_GUEST_TMPFS: Readonly<GuestTmpfsMounts>;
/** Kernel cmdline parameter carrying the tmpfs mount list to `/init` */
export declare const TMPFS_CMDLINE_PARAM = "sandbox.tmpfs";
/**
 * Validate and normalize a tmpfs mount map
 *
 * Paths end up on the kernel cmdline and are word-split by `/init`, so
 * characters that would split the argument or the encoded list (whitespace,
 * `,`, `:`, quotes, `\`) or glob are rejected.
 */
export declare function normalizeGuestTmpfs(value: GuestTmpfsMounts): GuestTmpfsMounts;
/**
 * Build the `sandbox.tmpfs=` kernel cmdline argument
 *
 * Format: `sandbox.tmpfs=/path[:opt=value...][,/path...]`, or
 * `sandbox.tmpfs=none` when no tmpfs mounts are wanted.
 */
export declare function buildTmpfsAppend(tmpfs: GuestTmpfsMounts): string;
