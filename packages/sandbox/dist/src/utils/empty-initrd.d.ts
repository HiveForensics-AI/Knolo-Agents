/**
 * A valid but empty initrd: a newc cpio archive holding only the `TRAILER!!!`
 * entry, padded to `512` bytes.
 *
 * libkrun places the initrd at the end of guest RAM; a 0-byte initrd ends up
 * one byte past the end of RAM and fails with `InvalidGuestAddress`.
 */
export declare function createEmptyInitrd(): Buffer;
/** Shared on-disk location of the generated empty initrd */
export declare function getDefaultKrunInitrdPath(): string;
/** Write the empty initrd to `initrdPath` unless it already has the expected contents */
export declare function ensureEmptyInitrdFile(initrdPath: string): boolean;
/**
 * Return an initrd path libkrun can load.  Images built before this fix ship
 * a 0-byte `krun-empty-initrd`, which is replaced with the generated one.
 */
export declare function resolveUsableKrunInitrd(initrdPath: string): string;
