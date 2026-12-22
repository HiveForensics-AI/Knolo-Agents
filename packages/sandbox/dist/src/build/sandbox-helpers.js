import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { extractTarGz } from "../alpine/tar.js";
import { normalizeArchitecture } from "../host/arch.js";
import { fetchCachedJsonRegistry, normalizeSha256, parseKeyedRegistry, parseRegistryUrl, resolveKeyedRegistryRef, } from "../registry.js";
import { digestToUuidV5 } from "../utils/uuid.js";
import { cacheBaseDir, computeFileHash, downloadToBuffer } from "./helpers.js";
const SANDBOX_HELPER_REGISTRY_SCHEMA = 1;
const SANDBOX_HELPER_MANIFEST_SCHEMA = 1;
const SANDBOX_HELPER_KIND = "sandbox-helpers";
const DEFAULT_SANDBOX_HELPER_REGISTRY_URL = pathToFileURL(path.join(import.meta.dirname, "../../../registries/builtin-sandbox-helper-registry.json")).href;
const HELPER_BUILD_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const HELPER_REF_NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._/-]*$/;
const HELPER_REF_NAME_SEGMENT_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const HELPER_REF_TAG_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._+-]*$/;
export const SANDBOX_HELPER_BINARY_NAMES = [
    "sandboxd",
    "sandboxfs",
    "sandboxssh",
    "sandboxingress",
];
export function getSandboxHelperStoreDirectory() {
    return (process.env.SANDBOX_HELPER_STORE ??
        path.join(cacheBaseDir(), "sandbox", "sandbox-helpers"));
}
function sandboxHelperRegistryUrl(value) {
    const envValue = process.env.SANDBOX_HELPER_REGISTRY_URL?.trim();
    const explicit = value?.trim();
    if (explicit && explicit.length > 0)
        return explicit;
    if (envValue && envValue.length > 0)
        return envValue;
    return DEFAULT_SANDBOX_HELPER_REGISTRY_URL;
}
function helperObjectRootDir(storeDir) {
    return path.join(storeDir, "objects");
}
function helperObjectDir(storeDir, buildId) {
    return path.join(helperObjectRootDir(storeDir), normalizeHelperBuildId(buildId));
}
function normalizeHelperBuildId(value) {
    const lower = value.toLowerCase();
    if (!HELPER_BUILD_ID_PATTERN.test(lower)) {
        throw new Error(`invalid sandbox helper build id: ${value}`);
    }
    return lower;
}
export function computeSandboxHelperBuildId(input) {
    const parts = ["sandbox-helper-build", `arch=${input.arch}`];
    for (const name of SANDBOX_HELPER_BINARY_NAMES) {
        parts.push(`${name}=${normalizeSha256(input.checksums[name], name)}`);
    }
    return digestToUuidV5(createHash("sha256").update(parts.join("\n")).digest());
}
function hasValidRefNameSegments(name) {
    const segments = name.split("/");
    if (segments.length === 0)
        return false;
    for (const segment of segments) {
        if (segment.length === 0 || segment === "." || segment === "..") {
            return false;
        }
        if (!HELPER_REF_NAME_SEGMENT_PATTERN.test(segment)) {
            return false;
        }
    }
    return true;
}
function parseSandboxHelperRef(reference) {
    const trimmed = reference.trim();
    const colon = trimmed.lastIndexOf(":");
    if (colon <= 0 || colon >= trimmed.length - 1) {
        throw new Error(`invalid sandbox helper ref: ${reference}`);
    }
    const name = trimmed.slice(0, colon);
    const tag = trimmed.slice(colon + 1);
    if (!HELPER_REF_NAME_PATTERN.test(name) || !hasValidRefNameSegments(name)) {
        throw new Error(`invalid sandbox helper ref name: ${name}`);
    }
    if (!HELPER_REF_TAG_PATTERN.test(tag)) {
        throw new Error(`invalid sandbox helper ref tag: ${tag}`);
    }
    return { name, tag, canonical: `${name}:${tag}` };
}
export function sandboxHelperRefForVersion(version) {
    const normalized = version.trim().replace(/^v/, "");
    return parseSandboxHelperRef(`sandbox:${normalized}`).canonical;
}
function resolveHostPackageVersion() {
    let dir = import.meta.dirname;
    for (let i = 0; i < 8; i++) {
        const pkgPath = path.join(dir, "package.json");
        if (fs.existsSync(pkgPath)) {
            try {
                const parsed = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
                if (parsed.name === "@knolo/sandbox" && parsed.version) {
                    return parsed.version;
                }
            }
            catch {
                // Ignore malformed package metadata while walking upward.
            }
        }
        const parent = path.dirname(dir);
        if (parent === dir)
            break;
        dir = parent;
    }
    return "0.0.0";
}
function parseRegistrySource(raw, where, baseUrl) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
        throw new Error(`invalid ${where}: expected object`);
    }
    const rec = raw;
    const source = {
        url: parseRegistryUrl(rec.url, `${where}.url`, baseUrl),
    };
    if (rec.sha256 !== undefined) {
        source.sha256 = normalizeSha256(rec.sha256, `${where}.sha256`);
    }
    if (rec.arch !== undefined) {
        if (typeof rec.arch !== "string") {
            throw new Error(`invalid ${where}.arch: expected string`);
        }
        const arch = normalizeArchitecture(rec.arch);
        if (!arch) {
            throw new Error(`invalid ${where}.arch: ${rec.arch}`);
        }
        source.arch = arch;
    }
    if (rec.sandboxVersion !== undefined) {
        if (typeof rec.sandboxVersion !== "string" || !rec.sandboxVersion) {
            throw new Error(`invalid ${where}.sandboxVersion: expected string`);
        }
        source.sandboxVersion = rec.sandboxVersion;
    }
    if (rec.target !== undefined) {
        if (typeof rec.target !== "string" || !rec.target) {
            throw new Error(`invalid ${where}.target: expected string`);
        }
        source.target = rec.target;
    }
    if (rec.zigVersion !== undefined) {
        if (typeof rec.zigVersion !== "string" || !rec.zigVersion) {
            throw new Error(`invalid ${where}.zigVersion: expected string`);
        }
        source.zigVersion = rec.zigVersion;
    }
    return source;
}
function parseBuiltinSandboxHelperRegistry(raw, sourceUrl) {
    const { refs, builds } = parseKeyedRegistry(raw, sourceUrl, {
        label: "builtin sandbox helper registry",
        schema: SANDBOX_HELPER_REGISTRY_SCHEMA,
        keyName: "arch",
        normalizeKey: normalizeArchitecture,
        normalizeBuildId: normalizeHelperBuildId,
        canonicalRef: (reference) => parseSandboxHelperRef(reference).canonical,
        parseBuild: parseRegistrySource,
        buildKey: (source) => source.arch,
    });
    return { schema: SANDBOX_HELPER_REGISTRY_SCHEMA, refs, builds };
}
async function fetchBuiltinSandboxHelperRegistry(options) {
    const storeDir = options.storeDir ?? getSandboxHelperStoreDirectory();
    const url = sandboxHelperRegistryUrl(options.registryUrl);
    return await fetchCachedJsonRegistry({
        url,
        storeDir,
        cacheFileName: "builtin-sandbox-helper-registry-cache.json",
        userAgent: "sandbox-helper-registry",
        parse: parseBuiltinSandboxHelperRegistry,
        label: "builtin sandbox helper registry",
    });
}
function parseSandboxHelperManifest(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
        throw new Error("invalid sandbox helper manifest: expected object");
    }
    const rec = raw;
    if (rec.schema !== SANDBOX_HELPER_MANIFEST_SCHEMA) {
        throw new Error(`invalid sandbox helper manifest schema: expected ${SANDBOX_HELPER_MANIFEST_SCHEMA}`);
    }
    if (rec.kind !== SANDBOX_HELPER_KIND) {
        throw new Error(`invalid sandbox helper manifest kind: ${String(rec.kind)}`);
    }
    if (typeof rec.sandboxVersion !== "string" || !rec.sandboxVersion) {
        throw new Error("invalid sandbox helper manifest sandboxVersion");
    }
    if (typeof rec.arch !== "string") {
        throw new Error("invalid sandbox helper manifest arch");
    }
    const arch = normalizeArchitecture(rec.arch);
    if (!arch) {
        throw new Error(`invalid sandbox helper manifest arch: ${rec.arch}`);
    }
    if (!rec.checksums ||
        typeof rec.checksums !== "object" ||
        Array.isArray(rec.checksums)) {
        throw new Error("invalid sandbox helper manifest checksums");
    }
    const rawChecksums = rec.checksums;
    const checksums = {};
    for (const name of SANDBOX_HELPER_BINARY_NAMES) {
        checksums[name] = normalizeSha256(rawChecksums[name], `sandbox helper manifest checksums.${name}`);
    }
    const manifest = {
        schema: SANDBOX_HELPER_MANIFEST_SCHEMA,
        kind: SANDBOX_HELPER_KIND,
        sandboxVersion: rec.sandboxVersion,
        arch,
        checksums,
    };
    if (rec.sourceRef !== undefined) {
        if (typeof rec.sourceRef !== "string" || !rec.sourceRef) {
            throw new Error("invalid sandbox helper manifest sourceRef");
        }
        manifest.sourceRef = rec.sourceRef;
    }
    if (rec.target !== undefined) {
        if (typeof rec.target !== "string" || !rec.target) {
            throw new Error("invalid sandbox helper manifest target");
        }
        manifest.target = rec.target;
    }
    if (rec.zigVersion !== undefined) {
        if (typeof rec.zigVersion !== "string" || !rec.zigVersion) {
            throw new Error("invalid sandbox helper manifest zigVersion");
        }
        manifest.zigVersion = rec.zigVersion;
    }
    return manifest;
}
export function loadSandboxHelperManifest(helperDir) {
    const manifestPath = path.join(helperDir, "manifest.json");
    if (!fs.existsSync(manifestPath))
        return null;
    const raw = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    return parseSandboxHelperManifest(raw);
}
function helperBinDir(helperDir) {
    const nested = path.join(helperDir, "bin");
    if (fs.existsSync(path.join(nested, "sandboxd"))) {
        return nested;
    }
    return helperDir;
}
function buildHelperPaths(binDir) {
    return {
        sandboxdPath: path.join(binDir, "sandboxd"),
        sandboxfsPath: path.join(binDir, "sandboxfs"),
        sandboxsshPath: path.join(binDir, "sandboxssh"),
        sandboxingressPath: path.join(binDir, "sandboxingress"),
    };
}
function pathForHelperName(paths, name) {
    switch (name) {
        case "sandboxd":
            return paths.sandboxdPath;
        case "sandboxfs":
            return paths.sandboxfsPath;
        case "sandboxssh":
            return paths.sandboxsshPath;
        case "sandboxingress":
            return paths.sandboxingressPath;
    }
}
function assertExecutableFiles(paths) {
    for (const name of SANDBOX_HELPER_BINARY_NAMES) {
        const filePath = pathForHelperName(paths, name);
        let stat;
        try {
            stat = fs.lstatSync(filePath);
        }
        catch {
            throw new Error(`sandbox helper binary not found: ${filePath}`);
        }
        if (!stat.isFile()) {
            throw new Error(`sandbox helper binary is not a regular file: ${filePath}`);
        }
    }
}
function computeHelperChecksums(paths) {
    const checksums = {};
    for (const name of SANDBOX_HELPER_BINARY_NAMES) {
        checksums[name] = computeFileHash(pathForHelperName(paths, name));
    }
    return checksums;
}
function verifyManifestChecksums(manifest, paths) {
    const actual = computeHelperChecksums(paths);
    for (const name of SANDBOX_HELPER_BINARY_NAMES) {
        const expected = manifest.checksums[name];
        if (actual[name] !== expected) {
            throw new Error(`sandbox helper checksum mismatch for ${name}\n  expected: ${expected}\n  got:      ${actual[name]}`);
        }
    }
}
function resolveSandboxHelperDirectory(helperDir, options) {
    const resolvedDir = path.resolve(helperDir);
    const manifest = loadSandboxHelperManifest(resolvedDir);
    const paths = buildHelperPaths(helperBinDir(resolvedDir));
    assertExecutableFiles(paths);
    let arch = options.expectedArch;
    let buildId;
    if (manifest) {
        verifyManifestChecksums(manifest, paths);
        arch = manifest.arch;
        buildId = computeSandboxHelperBuildId({
            arch: manifest.arch,
            checksums: manifest.checksums,
        });
        if (options.expectedArch && manifest.arch !== options.expectedArch) {
            throw new Error(`sandbox helper arch mismatch\n  expected: ${options.expectedArch}\n  got:      ${manifest.arch}`);
        }
        if (options.expectedSandboxVersion &&
            manifest.sandboxVersion !== options.expectedSandboxVersion) {
            throw new Error(`sandbox helper sandboxVersion mismatch\n  expected: ${options.expectedSandboxVersion}\n  got:      ${manifest.sandboxVersion}`);
        }
        if (options.expectedBuildId && buildId !== options.expectedBuildId) {
            throw new Error(`sandbox helper buildId mismatch\n  expected: ${options.expectedBuildId}\n  got:      ${buildId}\n  dir:      ${resolvedDir}`);
        }
    }
    else if (!arch) {
        throw new Error(`sandbox helper manifest not found: ${path.join(resolvedDir, "manifest.json")}`);
    }
    return {
        source: options.source,
        buildId,
        arch,
        manifest: manifest ?? undefined,
        paths,
    };
}
async function importSandboxHelpersFromSource(source, expectedBuildId, storeDir) {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "sandbox-helpers-"));
    const archivePath = path.join(tmpRoot, "helpers.tar.gz");
    const extractDir = path.join(tmpRoot, "extract");
    try {
        fs.writeFileSync(archivePath, await downloadToBuffer(source.url, source.sha256, "sandbox-helper-fetch", {
            downloadLabel: "sandbox helper archive",
            checksumLabel: "downloaded sandbox helper",
        }));
        fs.mkdirSync(extractDir, { recursive: true });
        await extractTarGz(archivePath, extractDir);
        const extracted = resolveSandboxHelperDirectory(extractDir, {
            expectedArch: source.arch,
            expectedSandboxVersion: source.sandboxVersion,
            source: "cache",
        });
        if (!extracted.manifest) {
            throw new Error("downloaded sandbox helper archive is missing manifest.json");
        }
        if (extracted.buildId !== expectedBuildId) {
            throw new Error(`downloaded sandbox helper buildId mismatch\n  expected: ${expectedBuildId}\n  got:      ${extracted.buildId ?? "unknown"}\n  source:   ${source.url}`);
        }
        const objectDir = helperObjectDir(storeDir, expectedBuildId);
        const objectsRoot = path.dirname(objectDir);
        fs.mkdirSync(objectsRoot, { recursive: true });
        if (!fs.existsSync(objectDir)) {
            const tmpObjectDir = `${objectDir}.tmp-${randomUUID().slice(0, 8)}`;
            try {
                fs.cpSync(extractDir, tmpObjectDir, { recursive: true });
                for (const name of SANDBOX_HELPER_BINARY_NAMES) {
                    fs.chmodSync(path.join(tmpObjectDir, "bin", name), 0o755);
                }
                fs.renameSync(tmpObjectDir, objectDir);
            }
            catch (error) {
                fs.rmSync(tmpObjectDir, { recursive: true, force: true });
                if (fs.existsSync(objectDir)) {
                    return {
                        ...resolveSandboxHelperDirectory(objectDir, {
                            expectedArch: source.arch,
                            expectedBuildId,
                            source: "cache",
                        }),
                        source: "download",
                    };
                }
                throw error;
            }
        }
        const resolved = resolveSandboxHelperDirectory(objectDir, {
            expectedArch: source.arch,
            expectedBuildId,
            source: "cache",
        });
        return { ...resolved, source: "download" };
    }
    finally {
        fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
}
export async function ensureSandboxHelperBinaries(options) {
    const sandboxVersion = options.sandboxVersion ?? resolveHostPackageVersion();
    const explicitHelpersDir = options.helpersDir ?? process.env.SANDBOX_HELPERS_DIR;
    if (explicitHelpersDir && explicitHelpersDir.trim().length > 0) {
        return resolveSandboxHelperDirectory(explicitHelpersDir, {
            expectedArch: options.arch,
            expectedSandboxVersion: sandboxVersion,
            source: "directory",
        });
    }
    const storeDir = options.storeDir ?? getSandboxHelperStoreDirectory();
    const registry = await fetchBuiltinSandboxHelperRegistry(options);
    const ref = options.ref ?? sandboxHelperRefForVersion(sandboxVersion);
    const { buildId, build: source } = resolveKeyedRegistryRef(registry, parseSandboxHelperRef(ref).canonical, options.arch, { label: "sandbox helper" });
    const objectDir = helperObjectDir(storeDir, buildId);
    if (fs.existsSync(objectDir)) {
        // Build ids are content-addressed and the registry maps several releases
        // to the same build when helper binaries are unchanged.  The cached
        // manifest records whichever release was downloaded first, so verify the
        // content instead of the release version.
        return resolveSandboxHelperDirectory(objectDir, {
            expectedArch: options.arch,
            expectedBuildId: buildId,
            source: "cache",
        });
    }
    options.log?.(`Downloading sandbox helpers for ${options.arch} (${ref})`);
    return importSandboxHelpersFromSource(source, buildId, storeDir);
}
export const __test = {
    parseBuiltinSandboxHelperRegistry,
    parseSandboxHelperManifest,
    parseSandboxHelperRef,
    normalizeArchitecture,
    normalizeHelperBuildId,
};
