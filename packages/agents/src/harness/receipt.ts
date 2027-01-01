/** Read HarnessRunReceiptV1 and HarnessRunReceiptV2. Unknown versions fail closed. */

import { digestRunToolValue } from "./tool-digest.js";
import type { HarnessRunReceipt, HarnessRunReceiptV1, HarnessRunReceiptV2, HarnessToolReceiptV2 } from "./types.js";
import { HarnessError } from "./types.js";

export function parseHarnessRunReceipt(value: unknown): HarnessRunReceipt {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new HarnessError("harness run receipt must be an object");
  }
  const receipt = value as { version?: unknown; toolReceipts?: unknown };
  if (receipt.version === 1) {
    if (!Array.isArray(receipt.toolReceipts) || receipt.toolReceipts.some(item => typeof item !== "string")) {
      throw new HarnessError("HarnessRunReceiptV1.toolReceipts must be tool id strings");
    }
    return value as HarnessRunReceiptV1;
  }
  if (receipt.version === 2) {
    if (!Array.isArray(receipt.toolReceipts) || receipt.toolReceipts.some(item => !isToolReceiptV2(item))) {
      throw new HarnessError("HarnessRunReceiptV2.toolReceipts must be structured tool receipts");
    }
    return value as HarnessRunReceiptV2;
  }
  throw new HarnessError("harness run receipt version must be 1 or 2");
}

export function toolReceiptIds(receipt: HarnessRunReceipt): readonly string[] {
  if (receipt.version === 1) return receipt.toolReceipts;
  return receipt.toolReceipts.map(item => item.toolId);
}

export async function verifyHarnessToolReceiptV2(
  receipt: HarnessToolReceiptV2,
  values: { readonly input: unknown; readonly output: unknown },
): Promise<boolean> {
  if (receipt.digestAlgorithm !== "knolo-digest-domain-v1" || receipt.digestDomain !== "run-tool-value") return false;
  const inputDigest = await digestRunToolValue(values.input);
  const outputDigest = await digestRunToolValue(values.output);
  return receipt.inputDigest === inputDigest && receipt.outputDigest === outputDigest;
}

function isToolReceiptV2(value: unknown): value is HarnessToolReceiptV2 {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const receipt = value as HarnessToolReceiptV2;
  return typeof receipt.callId === "string"
    && typeof receipt.toolId === "string"
    && typeof receipt.sequence === "number"
    && typeof receipt.inputDigest === "string"
    && (receipt.outputDigest === null || typeof receipt.outputDigest === "string")
    && (receipt.status === "ok" || receipt.status === "error" || receipt.status === "blocked")
    && receipt.digestAlgorithm === "knolo-digest-domain-v1"
    && receipt.digestDomain === "run-tool-value";
}
