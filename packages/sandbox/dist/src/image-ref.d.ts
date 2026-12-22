export type ParsedImageRef = {
    /** image name (may contain `/` separated segments) */
    name: string;
    /** image tag (`latest` if omitted) */
    tag: string;
    /** canonical `name:tag` form */
    canonical: string;
};
/** Root directory of the local image store */
export declare function getImageStoreDirectory(): string;
/** Check whether a value is a content-derived image build id */
export declare function isImageBuildId(value: string): boolean;
/**
 * Parse an image reference (`name[:tag]`).
 *
 * Throws a descriptive error if the reference is invalid.
 */
export declare function parseImageRef(reference: string): ParsedImageRef;
/** Like {@link parseImageRef} but returns `null` for invalid references */
export declare function tryParseImageRef(reference: string): ParsedImageRef | null;
