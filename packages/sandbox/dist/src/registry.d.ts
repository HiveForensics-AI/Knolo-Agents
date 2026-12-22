/**
 * Shared helpers for the builtin JSON registries (images, sandbox helpers,
 * trufflehog).
 *
 * All registries share the same shape: a `schema` version, a `builds` map of
 * build id to downloadable source, and a `refs` map of `name:tag` to a
 * per-key (architecture or platform) build id.
 */
export declare function normalizeSha256(value: unknown, label: string): string;
/**
 * Parse a (possibly relative) registry url field against the registry url.
 */
export declare function parseRegistryUrl(value: unknown, where: string, baseUrl: URL): string;
/** Parsed `refs`/`builds` portion of a builtin registry */
export type KeyedRegistry<K extends string, S> = {
    /** canonical refs mapped by key (arch or platform) to build ids */
    refs: Record<string, Partial<Record<K, string>>>;
    /** build-id keyed sources */
    builds: Record<string, S>;
};
export type KeyedRegistryParseOptions<K extends string, S> = {
    /** human readable registry name used in error messages */
    label: string;
    /** expected `schema` value */
    schema: number;
    /** name of the per-ref key used in error messages (e.g. `arch`) */
    keyName: string;
    /** normalize a ref key, returning `null` if unsupported */
    normalizeKey: (key: string) => K | null;
    /** validate and canonicalize a build id (throws on invalid input) */
    normalizeBuildId: (buildId: string) => string;
    /** validate a ref and return its canonical form (throws on invalid input) */
    canonicalRef: (reference: string) => string;
    /** parse a single build entry */
    parseBuild: (raw: unknown, where: string, baseUrl: URL) => S;
    /** key a build is restricted to, if any */
    buildKey: (build: S) => K | undefined;
};
/**
 * Parse and validate a builtin registry document.
 */
export declare function parseKeyedRegistry<K extends string, S>(raw: unknown, sourceUrl: string, options: KeyedRegistryParseOptions<K, S>): KeyedRegistry<K, S>;
/**
 * Pick the build id for `key` from a per-key ref map.
 *
 * If `allowSingleFallback` is set and there is no exact match but exactly one
 * entry, that entry is returned instead.
 */
export declare function selectKeyedEntry<K extends string>(entries: Partial<Record<K, string>>, key: K, allowSingleFallback?: boolean): {
    key: K;
    buildId: string;
} | null;
/** Comma separated list of keys present in a per-key ref map */
export declare function describeAvailableKeys<K extends string>(entries: Partial<Record<K, string>>): string;
/**
 * Resolve a canonical ref to a registry build for `key`.
 */
export declare function resolveKeyedRegistryRef<K extends string, S>(registry: KeyedRegistry<K, S>, canonicalRef: string, key: K, options: {
    /** ref kind used in error messages (e.g. `image`) */
    label: string;
    /** use the only available entry if there is no exact match */
    allowSingleFallback?: boolean;
}): {
    buildId: string;
    key: K;
    build: S;
};
export declare function fetchCachedJsonRegistry<T>(options: {
    url: string;
    storeDir: string;
    cacheFileName: string;
    userAgent: string;
    parse: (raw: unknown, sourceUrl: string) => T;
    label: string;
}): Promise<T>;
