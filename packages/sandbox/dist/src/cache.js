import os from "node:os";
import path from "node:path";
export function cacheBaseDir() {
    return process.env.XDG_CACHE_HOME ?? path.join(os.homedir(), ".cache");
}
export function sandboxCacheDir(...paths) {
    return path.join(cacheBaseDir(), "sandbox", ...paths);
}
