/**
 * Shared helpers for the builtin JSON registries (images, sandbox helpers,
 * trufflehog).
 *
 * All registries share the same shape: a `schema` version, a `builds` map of
 * build id to downloadable source, and a `refs` map of `name:tag` to a
 * per-key (architecture or platform) build id.
 */
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { errorMessage } from "./utils/error.js";
export function filePathFromUrl(url) {
    if (typeof url === "string" && url.startsWith("file:")) {
        return fileURLToPath(url);
    }
    return null;
}
export function normalizeSha256(value, label) {
    if (typeof value !== "string" || !/^[0-9a-f]{64}$/i.test(value)) {
        throw new Error(`invalid ${label}: expected sha256 hex string`);
    }
    return value.toLowerCase();
}
/**
 * Parse a (possibly relative) registry url field against the registry url.
 */
export function parseRegistryUrl(value, where, baseUrl) {
    if (typeof value !== "string" || value.trim().length === 0) {
        throw new Error(`invalid ${where}: expected string`);
    }
    try {
        return new URL(value, baseUrl).toString();
    }
    catch {
        throw new Error(`invalid ${where}: ${value}`);
    }
}
function expectRecord(value, message) {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
        throw new Error(message);
    }
    return value;
}
/**
 * Parse and validate a builtin registry document.
 */
export function parseKeyedRegistry(raw, sourceUrl, options) {
    const { label, keyName } = options;
    const rec = expectRecord(raw, `invalid ${label}: expected object`);
    if (rec.schema !== options.schema) {
        throw new Error(`invalid ${label} schema: expected ${options.schema}`);
    }
    const baseUrl = new URL(sourceUrl);
    const rawBuilds = expectRecord(rec.builds, `invalid ${label}: builds must be an object`);
    const builds = {};
    for (const [buildId, value] of Object.entries(rawBuilds)) {
        builds[options.normalizeBuildId(buildId)] = options.parseBuild(value, `builds['${buildId}']`, baseUrl);
    }
    const rawRefs = expectRecord(rec.refs, `invalid ${label}: refs must be an object`);
    const refs = {};
    for (const [reference, keyMap] of Object.entries(rawRefs)) {
        const canonical = options.canonicalRef(reference);
        if (canonical !== reference) {
            throw new Error(`invalid ${label} ref key: ${reference}`);
        }
        const entries = expectRecord(keyMap, `invalid registry ref '${reference}': expected object`);
        const mapped = {};
        for (const [rawKey, value] of Object.entries(entries)) {
            const where = `refs['${reference}']['${rawKey}']`;
            const key = options.normalizeKey(rawKey);
            if (!key) {
                throw new Error(`invalid registry ref '${reference}' ${keyName} key: ${rawKey}`);
            }
            if (typeof value !== "string") {
                throw new Error(`invalid ${where}: expected build id string`);
            }
            const buildId = options.normalizeBuildId(value);
            const build = builds[buildId];
            if (!build) {
                throw new Error(`invalid ${where}: unknown build id ${buildId}`);
            }
            const buildKey = options.buildKey(build);
            if (buildKey && buildKey !== key) {
                throw new Error(`invalid ${where}: ${keyName} ${key} does not match build ${keyName} ${buildKey}`);
            }
            mapped[key] = buildId;
        }
        refs[canonical] = mapped;
    }
    return { refs, builds };
}
/**
 * Pick the build id for `key` from a per-key ref map.
 *
 * If `allowSingleFallback` is set and there is no exact match but exactly one
 * entry, that entry is returned instead.
 */
export function selectKeyedEntry(entries, key, allowSingleFallback = false) {
    const exact = entries[key];
    if (exact)
        return { key, buildId: exact };
    if (allowSingleFallback) {
        const available = Object.entries(entries).filter((pair) => typeof pair[1] === "string");
        if (available.length === 1) {
            const [fallbackKey, buildId] = available[0];
            return { key: fallbackKey, buildId };
        }
    }
    return null;
}
/** Comma separated list of keys present in a per-key ref map */
export function describeAvailableKeys(entries) {
    return (Object.entries(entries)
        .filter(([, value]) => typeof value === "string")
        .map(([name]) => name)
        .join(", ") || "none");
}
/**
 * Resolve a canonical ref to a registry build for `key`.
 */
export function resolveKeyedRegistryRef(registry, canonicalRef, key, options) {
    const entries = registry.refs[canonicalRef];
    if (!entries) {
        throw new Error(`${options.label} ref not found in builtin registry: ${canonicalRef}`);
    }
    const selected = selectKeyedEntry(entries, key, options.allowSingleFallback ?? false);
    if (!selected) {
        throw new Error(`${options.label} ref '${canonicalRef}' has no registry source for ${key} (available: ${describeAvailableKeys(entries)})`);
    }
    const build = registry.builds[selected.buildId];
    if (!build) {
        throw new Error(`${options.label} ref '${canonicalRef}' points to unknown registry build id: ${selected.buildId}`);
    }
    return { buildId: selected.buildId, key: selected.key, build };
}
function loadRegistryCache(url, storeDir, cacheFileName, parse) {
    const cachePath = path.join(storeDir, cacheFileName);
    if (!fs.existsSync(cachePath))
        return null;
    try {
        const parsed = JSON.parse(fs.readFileSync(cachePath, "utf8"));
        if (!parsed || typeof parsed !== "object")
            return null;
        if (parsed.url !== url)
            return null;
        return {
            url,
            etag: typeof parsed.etag === "string" ? parsed.etag : undefined,
            registry: parse(parsed.registry, url),
        };
    }
    catch {
        return null;
    }
}
function saveRegistryCache(cache, storeDir, cacheFileName) {
    fs.mkdirSync(storeDir, { recursive: true });
    const cachePath = path.join(storeDir, cacheFileName);
    const tmpPath = `${cachePath}.tmp-${randomUUID().slice(0, 8)}`;
    fs.writeFileSync(tmpPath, JSON.stringify(cache, null, 2));
    fs.renameSync(tmpPath, cachePath);
}
export async function fetchCachedJsonRegistry(options) {
    const cached = loadRegistryCache(options.url, options.storeDir, options.cacheFileName, options.parse);
    const localPath = filePathFromUrl(options.url);
    if (localPath) {
        let text;
        try {
            text = fs.readFileSync(localPath, "utf8");
        }
        catch (error) {
            if (cached)
                return cached.registry;
            throw new Error(`failed to fetch ${options.label} from ${options.url}: ${errorMessage(error)}`);
        }
        let raw;
        try {
            raw = JSON.parse(text);
        }
        catch (error) {
            throw new Error(`failed to parse ${options.label} json from ${options.url}: ${errorMessage(error)}`);
        }
        const registry = options.parse(raw, options.url);
        saveRegistryCache({
            url: options.url,
            registry,
        }, options.storeDir, options.cacheFileName);
        return registry;
    }
    const headers = {
        "User-Agent": options.userAgent,
    };
    if (cached?.etag) {
        headers["If-None-Match"] = cached.etag;
    }
    let response;
    try {
        response = await fetch(options.url, { headers });
    }
    catch (error) {
        if (cached)
            return cached.registry;
        throw new Error(`failed to fetch ${options.label} from ${options.url}: ${errorMessage(error)}`);
    }
    if (response.status === 304 && cached) {
        return cached.registry;
    }
    if (!response.ok) {
        if (cached)
            return cached.registry;
        throw new Error(`failed to fetch ${options.label}: ${response.status} ${response.statusText} (${options.url})`);
    }
    const text = await response.text();
    let raw;
    try {
        raw = JSON.parse(text);
    }
    catch (error) {
        throw new Error(`failed to parse ${options.label} json from ${options.url}: ${errorMessage(error)}`);
    }
    const registry = options.parse(raw, options.url);
    saveRegistryCache({
        url: options.url,
        etag: response.headers.get("etag") ?? undefined,
        registry,
    }, options.storeDir, options.cacheFileName);
    return registry;
}
