/**
 * Check whether `candidate` is `root` itself or located below it.
 *
 * Both paths are resolved first; symlinks are not followed.
 */
export declare function isPathWithin(root: string, candidate: string): boolean;
