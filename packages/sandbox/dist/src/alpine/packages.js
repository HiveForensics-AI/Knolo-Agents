import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { DownloadFileError, downloadFile } from "./utils.js";
import { decompressTarGz, extractEntries, parseTar } from "./tar.js";
import { pathEntryExists } from "./rootfs.js";
/**
 * Maximum age of a cached APKINDEX before builds refresh it in `ms`
 *
 * Alpine ships security fixes as package updates within a release branch, so
 * an index that is never refreshed silently pins builds to outdated packages.
 */
export const APK_INDEX_MAX_AGE_MS = 24 * 60 * 60 * 1000;
/** Parse an APKINDEX file into package metadata records */
export function parseApkIndex(content) {
    const packages = [];
    let current = {};
    for (const raw of content.split("\n")) {
        const line = raw.trimEnd();
        if (!line) {
            if (current.P) {
                packages.push(current);
            }
            current = {};
            continue;
        }
        const colonIdx = line.indexOf(":");
        if (colonIdx === -1)
            continue;
        current[line.slice(0, colonIdx)] = line.slice(colonIdx + 1);
    }
    if (current.P) {
        packages.push(current);
    }
    return packages;
}
/** Install Alpine packages with dependency resolution */
export async function installPackages(targetDir, packages, arch, cacheDir, log) {
    const reposFile = path.join(targetDir, "etc/apk/repositories");
    if (!fs.existsSync(reposFile)) {
        throw new Error(`Cannot install APK packages into ${targetDir}: missing ${reposFile}`);
    }
    const repos = fs
        .readFileSync(reposFile, "utf8")
        .split("\n")
        .map((l) => l.trim())
        .filter((l) => l && !l.startsWith("#"));
    let downloads;
    try {
        downloads = await resolveAndDownload(repos, packages, arch, cacheDir, log, false);
    }
    catch (err) {
        // A cached APKINDEX goes stale once Alpine publishes package updates and
        // drops the old versions from the mirror; refresh the indexes once.
        if (!(err instanceof DownloadFileError) || err.status !== 404)
            throw err;
        log("Package download returned 404; refreshing cached APKINDEX files...");
        downloads = await resolveAndDownload(repos, packages, arch, cacheDir, log, true);
    }
    for (const apkPath of downloads) {
        const raw = await decompressTarGz(apkPath);
        const entries = parseTar(raw);
        extractEntries(entries, targetDir);
    }
}
/** Resolve packages and their dependencies and download them into the cache */
async function resolveAndDownload(repos, packages, arch, cacheDir, log, refreshIndexes) {
    const pkgMeta = new Map();
    const pkgRepo = new Map();
    const provides = new Map();
    for (const repo of repos) {
        const { indexPath } = packageIndexCachePaths(repo, arch, cacheDir);
        if (refreshIndexes || !fs.existsSync(indexPath)) {
            await refreshPackageIndex(repo, arch, cacheDir);
        }
        else if (isPackageIndexStale(indexPath)) {
            try {
                await refreshPackageIndex(repo, arch, cacheDir);
            }
            catch (err) {
                // Keep offline builds working with the cached index
                log(`warning: failed to refresh stale APKINDEX for ${repo}, using cached copy: ${err instanceof Error ? err.message : String(err)}`);
            }
        }
        const content = fs.readFileSync(indexPath, "utf8");
        const pkgs = parseApkIndex(content);
        for (const pkg of pkgs) {
            if (pkgMeta.has(pkg.P))
                continue;
            pkgMeta.set(pkg.P, pkg);
            pkgRepo.set(pkg.P, repo);
            if (pkg.p) {
                for (const token of pkg.p.split(" ")) {
                    const name = token.split("=")[0];
                    if (!provides.has(name)) {
                        provides.set(name, pkg.P);
                    }
                }
            }
        }
    }
    const resolvePkg = (dep) => pkgMeta.has(dep) ? dep : provides.get(dep);
    const normalizeDep = (dep) => dep.replace(/^!/, "").split(/[<>=~]/)[0];
    const needed = [];
    const seen = new Set();
    const queue = [...packages];
    while (queue.length > 0) {
        const raw = queue.shift();
        const dep = normalizeDep(raw);
        if (!dep)
            continue;
        const pkgName = resolvePkg(dep);
        if (!pkgName) {
            log(`warning: unable to resolve dependency '${dep}'`);
            continue;
        }
        if (seen.has(pkgName))
            continue;
        seen.add(pkgName);
        needed.push(pkgName);
        const meta = pkgMeta.get(pkgName);
        if (meta.D) {
            for (const token of meta.D.split(" ")) {
                if (token)
                    queue.push(token);
            }
        }
    }
    const downloads = [];
    for (const pkgName of needed) {
        const meta = pkgMeta.get(pkgName);
        const repo = pkgRepo.get(pkgName);
        const apkFilename = `${pkgName}-${meta.V}.apk`;
        const apkPath = path.join(cacheDir, `${arch}-${apkFilename}`);
        if (!fs.existsSync(apkPath)) {
            const url = `${repo}/${arch}/${apkFilename}`;
            await downloadFile(url, apkPath);
        }
        downloads.push(apkPath);
    }
    return downloads;
}
function isPackageIndexStale(indexPath, now = Date.now()) {
    return now - fs.statSync(indexPath).mtimeMs > APK_INDEX_MAX_AGE_MS;
}
function packageIndexCachePaths(repo, arch, cacheDir) {
    const safeName = repo.replace(/[^A-Za-z0-9]+/g, "_");
    const indexPath = path.join(cacheDir, `APKINDEX-${safeName}-${arch}`);
    return { indexPath, tarPath: `${indexPath}.tar.gz` };
}
async function refreshPackageIndex(repo, arch, cacheDir) {
    fs.mkdirSync(cacheDir, { recursive: true });
    const { indexPath, tarPath } = packageIndexCachePaths(repo, arch, cacheDir);
    const nonce = `${process.pid}-${Date.now()}`;
    const temporaryTarPath = `${tarPath}.tmp-${nonce}`;
    const temporaryIndexPath = `${indexPath}.tmp-${nonce}`;
    const url = `${repo}/${arch}/APKINDEX.tar.gz`;
    try {
        await downloadFile(url, temporaryTarPath);
        const raw = await decompressTarGz(temporaryTarPath);
        const entries = parseTar(raw);
        const indexEntry = entries.find((entry) => entry.name === "APKINDEX" && entry.content);
        if (!indexEntry?.content) {
            throw new Error(`APKINDEX not found in ${url}`);
        }
        fs.writeFileSync(temporaryIndexPath, indexEntry.content);
        fs.renameSync(temporaryTarPath, tarPath);
        fs.renameSync(temporaryIndexPath, indexPath);
        return indexPath;
    }
    finally {
        fs.rmSync(temporaryTarPath, { force: true });
        fs.rmSync(temporaryIndexPath, { force: true });
    }
}
export async function refreshPackageIndexes(repos, arch, cacheDir) {
    const refreshed = [];
    for (const repo of repos) {
        refreshed.push(await refreshPackageIndex(repo, arch, cacheDir));
    }
    return refreshed;
}
export function runPostBuildCommands(rootfsDir, commands, targetArch, log) {
    if (process.platform !== "linux") {
        throw new Error("postBuild.commands requires a Linux build environment. Set container.force=true when building on macOS.");
    }
    const runtimeArch = detectRuntimeArch();
    if (runtimeArch !== targetArch) {
        throw new Error(`postBuild.commands cannot run for arch '${targetArch}' on runtime arch '${runtimeArch}'. ` +
            "Build with matching --arch or disable postBuild.commands.");
    }
    if (typeof process.getuid === "function" && process.getuid() !== 0) {
        throw new Error("postBuild.commands requires root privileges to chroot into the image. " +
            "Run inside a container (container.force=true) or as root.");
    }
    const root = path.resolve(rootfsDir);
    const shellPath = path.join(root, "bin/sh");
    if (!pathEntryExists(shellPath)) {
        throw new Error(`postBuild.commands requires ${shellPath}`);
    }
    const cleanupResolvConf = ensureResolvConf(root);
    let cleanupProc = () => { };
    let cleanupDev = () => { };
    try {
        cleanupProc = ensureProcMounted(root);
        cleanupDev = ensureDevMounted(root);
        for (let i = 0; i < commands.length; i += 1) {
            const command = commands[i];
            if (!command.trim()) {
                continue;
            }
            log(`[postBuild] (${i + 1}/${commands.length}) ${command}`);
            try {
                const stdout = execFileSync("chroot", [root, "/bin/sh", "-lc", command], {
                    encoding: "utf8",
                    stdio: ["ignore", "pipe", "pipe"],
                });
                if (stdout) {
                    process.stderr.write(stdout);
                }
            }
            catch (err) {
                const e = err;
                const stdout = typeof e.stdout === "string" ? e.stdout : "";
                const stderr = typeof e.stderr === "string" ? e.stderr : "";
                throw new Error(`postBuild command failed (${i + 1}/${commands.length}): ${command}\n` +
                    `exit: ${String(e.status ?? "?")}\n` +
                    (stdout || stderr ? `${stdout}${stderr}` : ""));
            }
        }
    }
    finally {
        try {
            cleanupDev();
            cleanupProc();
        }
        finally {
            cleanupResolvConf();
        }
    }
}
function detectRuntimeArch() {
    if (process.arch === "arm64") {
        return "aarch64";
    }
    if (process.arch === "x64") {
        return "x86_64";
    }
    throw new Error(`Unsupported runtime architecture for postBuild.commands: ${process.arch}`);
}
function ensureResolvConf(rootfsDir) {
    const rootfsResolv = path.join(rootfsDir, "etc/resolv.conf");
    if (pathEntryExists(rootfsResolv)) {
        return () => { };
    }
    const hostResolv = "/etc/resolv.conf";
    if (!fs.existsSync(hostResolv)) {
        return () => { };
    }
    fs.mkdirSync(path.dirname(rootfsResolv), { recursive: true });
    fs.copyFileSync(hostResolv, rootfsResolv);
    return () => {
        fs.rmSync(rootfsResolv, { force: true });
    };
}
function ensureProcMounted(rootfsDir) {
    return mountInRootfs(rootfsDir, "proc", ["-t", "proc", "proc"], "procfs");
}
/**
 * Bind-mount the build environment's `/dev` so commands can use `/dev/null`,
 * `/dev/urandom` and friends.  The minirootfs ships an empty `/dev`.
 */
function ensureDevMounted(rootfsDir) {
    return mountInRootfs(rootfsDir, "dev", ["-o", "bind", "/dev"], "/dev");
}
function mountInRootfs(rootfsDir, subdir, mountArgs, description) {
    const target = path.join(rootfsDir, subdir);
    fs.mkdirSync(target, { recursive: true });
    try {
        execFileSync("mount", [...mountArgs, target], {
            stdio: ["ignore", "pipe", "pipe"],
        });
    }
    catch (err) {
        const e = err;
        const stderr = typeof e.stderr === "string" ? e.stderr.trim() : "";
        const stdout = typeof e.stdout === "string" ? e.stdout.trim() : "";
        const detail = stderr || stdout;
        throw new Error(`postBuild.commands requires mounting ${description} in the chroot, but mounting '${target}' failed` +
            ` (exit ${String(e.status ?? "?")})` +
            (detail ? `: ${detail}` : "") +
            ". Ensure the build runs as root with mount permissions (native Linux root or privileged container).");
    }
    return () => {
        for (const args of [[target], ["-l", target]]) {
            try {
                execFileSync("umount", args, {
                    stdio: ["ignore", "pipe", "pipe"],
                });
                return;
            }
            catch {
                // retry with a lazy unmount
            }
        }
        // A leftover mount would leak build-host files into the image.
        throw new Error(`failed to unmount '${target}' after postBuild.commands`);
    };
}
