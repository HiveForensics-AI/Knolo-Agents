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
  return canonicalize(value, new WeakSet());
}

function canonicalize(value: unknown, visiting: WeakSet<object>): unknown {
  if (value === undefined) return null;
  if (value === null || typeof value === "boolean" || typeof value === "string") return value;
  if (typeof value === "bigint") return value.toString();
  if (typeof value === "function") return "[Function]";
  if (typeof value === "symbol") return value.toString();
  if (typeof value === "number") {
    // KnowledgeRun CBOR accepts safe integers only. Keep those unchanged so
    // fixture digests match staging knowledgeRunToolValueDigestV1. Encode other
    // numbers as strings so receipt recording cannot fail a previously
    // successful tool call, including NaN and infinities.
    if (Number.isSafeInteger(value)) return value;
    return String(value);
  }
  if (Array.isArray(value) || (typeof value === "object" && value !== null)) {
    // ToolHandler may return cyclic objects. Replace back-references so
    // receipt recording cannot fail a previously successful tool call.
    if (visiting.has(value)) return "[Circular]";
    visiting.add(value);
    try {
      if (Array.isArray(value)) {
        // Array.map skips holes. Normalize sparse entries to null so receipt
        // recording cannot fail a previously successful tool call.
        return Array.from({ length: value.length }, (_, index) => canonicalize(value[index], visiting));
      }
      const record = value as Record<string, unknown>;
      const out: Record<string, unknown> = {};
      for (const key of Object.keys(record)) {
        if (record[key] === undefined) continue;
        out[key] = canonicalize(record[key], visiting);
      }
      return out;
    } finally {
      visiting.delete(value);
    }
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
