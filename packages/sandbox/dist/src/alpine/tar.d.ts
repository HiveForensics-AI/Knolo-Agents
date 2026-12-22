import type { TarEntry } from "./types.js";
export declare const TAR_TYPE_PAX_LOCAL = 120;
export declare const TAR_TYPE_PAX_GLOBAL = 103;
export declare const TAR_TYPE_GNU_LONGNAME = 76;
export declare const TAR_TYPE_GNU_LONGLINK = 75;
/** Parse a raw tar archive buffer into entries */
export declare function parseTar(buf: Buffer): TarEntry[];
/** Parse PAX extended header records into a key/value map */
export declare function parsePaxHeaders(content: Buffer | null): Record<string, string>;
/** Read a GNU long name/link payload, stripping trailing NULs/newlines */
export declare function readLongTarString(content: Buffer | null): string;
/** Read a NUL-terminated string field from a tar header */
export declare function readTarString(buf: Buffer, offset: number, length: number): string;
/** Decompress a .tar.gz file and return the raw tar buffer */
export declare function decompressTarGz(filePath: string): Promise<Buffer>;
/** Extract a .tar.gz file into a directory (safe against symlink traversal) */
export declare function extractTarGz(tarGzPath: string, destDir: string): Promise<void>;
/** Extract tar entries into a directory with symlink-safety checks */
export declare function extractEntries(entries: TarEntry[], destDir: string): void;
