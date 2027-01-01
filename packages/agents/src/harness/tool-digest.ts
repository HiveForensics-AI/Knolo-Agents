/** KnowledgeRun-compatible tool-value digests. Not a Spawn JSON root and not a runlog salted commitment. */

import { loadCoreV5, type CoreV5Module } from "../core-v5/load.js";

export const TOOL_DIGEST_ALGORITHM = "knolo-digest-domain-v1" as const;
export const TOOL_DIGEST_DOMAIN = "run-tool-value" as const;

type DigestCore = CoreV5Module & {
  canonicalCbor: (value: unknown) => Uint8Array;
  digestDomain: (domain: string, payload: Uint8Array) => string;
  knowledgeRunToolValueDigestV1?: (value: unknown) => string;
};

export async function digestRunToolValue(value: unknown, core?: DigestCore): Promise<string> {
  const loaded = (core ?? ((await loadCoreV5()) as DigestCore));
  const canonical = canonicalizeToolValue(value);
  if (typeof loaded.knowledgeRunToolValueDigestV1 === "function") {
    return loaded.knowledgeRunToolValueDigestV1(canonical);
  }
  if (typeof loaded.canonicalCbor !== "function" || typeof loaded.digestDomain !== "function") {
    throw new Error("Core digestDomain and canonicalCbor are required for tool-value digests");
  }
  return loaded.digestDomain(TOOL_DIGEST_DOMAIN, loaded.canonicalCbor(canonical));
}

export function canonicalizeToolValue(value: unknown): unknown {
  if (value === undefined) return null;
  if (value === null || typeof value === "boolean" || typeof value === "string") return value;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new Error("canonical CBOR numbers must be finite");
    // KnowledgeRun CBOR accepts safe integers only. Keep those unchanged so
    // fixture digests match staging knowledgeRunToolValueDigestV1. Encode other
    // finite JSON numbers as decimal strings so receipt recording cannot fail a
    // previously successful tool call.
    if (Number.isSafeInteger(value)) return value;
    return String(value);
  }
  if (Array.isArray(value)) return value.map(item => canonicalizeToolValue(item));
  if (typeof value === "object") {
    const record = value as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(record)) {
      if (record[key] === undefined) continue;
      out[key] = canonicalizeToolValue(record[key]);
    }
    return out;
  }
  throw new Error(`unsupported canonical CBOR value: ${typeof value}`);
}
