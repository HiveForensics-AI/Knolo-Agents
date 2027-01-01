/** KnowledgeRun-compatible tool-value digests. Not a Spawn JSON root and not a runlog salted commitment. */

import { canonicalCbor as localCanonicalCbor } from "../dependencies/cbor.js";
import type { CoreV5Module } from "../core-v5/load.js";
import { sha256Bytes } from "./hash.js";

export const TOOL_DIGEST_ALGORITHM = "knolo-digest-domain-v1" as const;
export const TOOL_DIGEST_DOMAIN = "run-tool-value" as const;

type DigestCore = CoreV5Module & {
  canonicalCbor: (value: unknown) => Uint8Array;
  digestDomain: (domain: string, payload: Uint8Array) => string;
  knowledgeRunToolValueDigestV1?: (value: unknown) => string;
};

export async function digestRunToolValue(value: unknown, core?: DigestCore | null): Promise<string> {
  const canonical = canonicalizeToolValue(value);
  const loaded = core === undefined ? await loadDigestCore() : core;
  if (loaded && typeof loaded.knowledgeRunToolValueDigestV1 === "function") {
    return loaded.knowledgeRunToolValueDigestV1(canonical);
  }
  if (loaded && typeof loaded.canonicalCbor === "function" && typeof loaded.digestDomain === "function") {
    return loaded.digestDomain(TOOL_DIGEST_DOMAIN, loaded.canonicalCbor(canonical));
  }
  return localDigestDomain(TOOL_DIGEST_DOMAIN, localCanonicalCbor(canonical));
}

export function canonicalizeToolValue(value: unknown): unknown {
  if (value === undefined) return null;
  if (value === null || typeof value === "boolean" || typeof value === "string") return value;
  if (typeof value === "bigint") return value.toString();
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

async function loadDigestCore(): Promise<DigestCore | null> {
  try {
    return (await import("@knolo/core")) as unknown as DigestCore;
  } catch {
    return null;
  }
}

async function localDigestDomain(domain: string, payload: Uint8Array): Promise<string> {
  const prefix = new TextEncoder().encode(`knolo:${domain}:v1\0`);
  const framed = new Uint8Array(prefix.length + payload.length);
  framed.set(prefix, 0);
  framed.set(payload, prefix.length);
  return `sha256-${await sha256Bytes(framed)}`;
}
