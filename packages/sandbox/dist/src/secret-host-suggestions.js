import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { ensureTrufflehogBinary, ensureTrufflehogSourceDir, } from "./build/trufflehog.js";
import { errorMessage } from "./utils/error.js";
const URL_RE = /https?:\/\/[^\s"'`<>]+/gi;
const DETECTOR_SOURCE_SKIP_FILE_RE = /(?:^|\/)(?:[^/]+_test|[^/]+_integration_test)\.go$/;
function extractUrlHosts(snippet) {
    const hosts = new Set();
    for (const match of snippet.matchAll(URL_RE)) {
        try {
            const hostname = new URL(match[0]).hostname.toLowerCase();
            if (hostname)
                hosts.add(hostname);
        }
        catch {
            // ignore invalid urls
        }
    }
    return [...hosts];
}
function parseTrufflehogJsonLines(stdout) {
    const findings = [];
    for (const line of stdout.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed)
            continue;
        try {
            findings.push(JSON.parse(trimmed));
        }
        catch (error) {
            throw new Error(`failed to parse trufflehog json line: ${errorMessage(error)}`);
        }
    }
    return findings;
}
async function runTrufflehogSecretDetection(secretValue) {
    const binaryPath = await ensureTrufflehogBinary();
    const tmpRoot = fs.mkdtempSync(path.join(process.env.TMPDIR ?? "/tmp", "sandbox-secret-detect-"));
    const filePath = path.join(tmpRoot, "secret.txt");
    try {
        fs.writeFileSync(filePath, `${secretValue}\n`, { mode: 0o600 });
        const result = await new Promise((resolve, reject) => {
            const child = spawn(binaryPath, [
                "filesystem",
                filePath,
                "--json",
                "--no-update",
                "--no-verification",
                "--results=verified,unknown,unverified",
            ], {
                cwd: tmpRoot,
                stdio: ["ignore", "pipe", "pipe"],
            });
            let stdout = "";
            let stderr = "";
            child.stdout.setEncoding("utf8");
            child.stderr.setEncoding("utf8");
            child.stdout.on("data", (chunk) => {
                stdout += chunk;
            });
            child.stderr.on("data", (chunk) => {
                stderr += chunk;
            });
            child.on("error", reject);
            child.on("close", (code) => {
                if (code === 0 || code === 183) {
                    resolve({ stdout, stderr });
                    return;
                }
                reject(new Error(`trufflehog secret detection failed with exit code ${code ?? "unknown"}${stderr ? `: ${stderr.trim()}` : ""}`));
            });
        });
        return parseTrufflehogJsonLines(result.stdout);
    }
    finally {
        fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
}
function collectDetectorSourceFiles(detectorsDir, detectorName) {
    const files = [];
    const needle = `DetectorType_${detectorName}`;
    const stack = [detectorsDir];
    while (stack.length > 0) {
        const current = stack.pop();
        for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
            const fullPath = path.join(current, entry.name);
            if (entry.isDirectory()) {
                stack.push(fullPath);
                continue;
            }
            if (!entry.isFile() || !entry.name.endsWith(".go"))
                continue;
            const content = fs.readFileSync(fullPath, "utf8");
            if (content.includes(needle)) {
                files.push(fullPath);
                const dir = path.dirname(fullPath);
                for (const sibling of fs.readdirSync(dir)) {
                    const siblingPath = path.join(dir, sibling);
                    if (siblingPath !== fullPath &&
                        sibling.endsWith(".go") &&
                        fs.statSync(siblingPath).isFile()) {
                        files.push(siblingPath);
                    }
                }
            }
        }
    }
    return [...new Set(files)];
}
function normalizeSuggestedHost(host) {
    const trimmed = host.trim().toLowerCase();
    if (!trimmed)
        return null;
    if (trimmed === "localhost")
        return null;
    if (!trimmed.includes("."))
        return null;
    return trimmed;
}
function collectSuggestionsFromDetectorSource(sourceRoot, detectorName) {
    const detectorsDir = path.join(sourceRoot, "pkg", "detectors");
    if (!fs.existsSync(detectorsDir)) {
        return [];
    }
    const sourceFiles = collectDetectorSourceFiles(detectorsDir, detectorName);
    const suggestions = [];
    for (const filePath of sourceFiles) {
        if (DETECTOR_SOURCE_SKIP_FILE_RE.test(filePath)) {
            continue;
        }
        const lines = fs.readFileSync(filePath, "utf8").split(/\r?\n/);
        for (let i = 0; i < lines.length; i++) {
            const hosts = extractUrlHosts(lines[i]);
            for (const host of hosts) {
                const normalized = normalizeSuggestedHost(host);
                if (!normalized)
                    continue;
                suggestions.push({
                    host: normalized,
                    file: path.relative(sourceRoot, filePath),
                    line: i + 1,
                    snippet: lines[i].trim().slice(0, 160),
                    count: 1,
                });
            }
        }
    }
    return suggestions;
}
function mergeSuggestions(suggestions) {
    const merged = new Map();
    for (const suggestion of suggestions) {
        const existing = merged.get(suggestion.host);
        if (!existing) {
            merged.set(suggestion.host, suggestion);
            continue;
        }
        existing.count += suggestion.count;
    }
    return [...merged.values()].sort((a, b) => b.count - a.count || a.host.localeCompare(b.host));
}
export async function suggestHostsForSecret(options) {
    if (!options.secretValue) {
        return [];
    }
    const findings = await runTrufflehogSecretDetection(options.secretValue);
    const detectorSuggestions = [];
    const detectorNames = new Set();
    const sourceRoot = findings.some((finding) => finding.DetectorName)
        ? await ensureTrufflehogSourceDir()
        : null;
    for (const finding of findings) {
        if (finding.DetectorName &&
            sourceRoot &&
            !detectorNames.has(finding.DetectorName)) {
            detectorNames.add(finding.DetectorName);
            detectorSuggestions.push(...collectSuggestionsFromDetectorSource(sourceRoot, finding.DetectorName));
        }
        if (!finding.DetectorName)
            continue;
        for (const value of Object.values(finding.ExtraData ?? {})) {
            for (const host of extractUrlHosts(value)) {
                const normalized = normalizeSuggestedHost(host);
                if (!normalized)
                    continue;
                detectorSuggestions.push({
                    host: normalized,
                    file: `detector:${finding.DetectorName}`,
                    line: 0,
                    snippet: value.slice(0, 160),
                    count: 1,
                });
            }
        }
    }
    return mergeSuggestions(detectorSuggestions);
}
export const __test = {
    extractUrlHosts,
    parseTrufflehogJsonLines,
    collectSuggestionsFromDetectorSource,
    mergeSuggestions,
};
