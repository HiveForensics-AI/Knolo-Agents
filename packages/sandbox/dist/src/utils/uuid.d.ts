/** Format the first 16 bytes of a buffer as a canonical UUID string */
export declare function bytesToUuid(bytes: Uint8Array): string;
/**
 * Turn a hash digest into a UUID with version 5 / RFC 4122 variant bits set.
 *
 * Only the first 16 bytes of the digest are used.
 */
export declare function digestToUuidV5(digest: Uint8Array): string;
/** Compute an RFC 4122 version 5 (SHA-1, name-based) UUID */
export declare function uuidv5(name: string, namespace: string): string;
