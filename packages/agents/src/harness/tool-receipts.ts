/** Collect structured tool receipts across one harness run, including recovery attempts. */

import { digestRunToolValue, TOOL_DIGEST_ALGORITHM, TOOL_DIGEST_DOMAIN } from "./tool-digest.js";
import type { HarnessToolReceiptStatusV2, HarnessToolReceiptV2 } from "./types.js";

interface PendingCall {
  readonly callId: string;
  readonly toolId: string;
  readonly sequence: number;
  readonly inputDigest: string;
}

export class ToolReceiptRecorder {
  private sequence = 0;
  private generated = 0;
  private readonly pending = new Map<string, PendingCall>();
  private readonly pendingByTool = new Map<string, string[]>();
  private readonly usedCallIds = new Set<string>();
  readonly receipts: HarnessToolReceiptV2[] = [];

  constructor(private readonly runId: string) {}

  async before(toolId: string, payload: unknown, callId?: string): Promise<string> {
    const id = this.allocateCallId(callId);
    const pending: PendingCall = {
      callId: id,
      toolId,
      sequence: ++this.sequence,
      inputDigest: await digestRunToolValue(snapshotToolValue(payload ?? null)),
    };
    this.pending.set(id, pending);
    this.usedCallIds.add(id);
    const stack = this.pendingByTool.get(toolId) ?? [];
    stack.push(id);
    this.pendingByTool.set(toolId, stack);
    return id;
  }

  async finish(phase: "after" | "error", toolId: string, payload: unknown, callId?: string): Promise<void> {
    if (callId && this.usedCallIds.has(callId) && !this.pending.has(callId)) return;
    const pending = this.takePending(toolId, callId);
    const status = phase === "after" ? "ok" : blockedStatus(payload);
    const output = phase === "after" ? snapshotToolValue(payload ?? null) : errorValue(payload);
    this.receipts.push({
      callId: pending.callId,
      toolId: pending.toolId,
      sequence: pending.sequence,
      inputDigest: pending.inputDigest || await digestRunToolValue(null),
      outputDigest: await digestRunToolValue(output),
      status,
      digestAlgorithm: TOOL_DIGEST_ALGORITHM,
      digestDomain: TOOL_DIGEST_DOMAIN,
    });
  }

  async closeUnfinished(error: string): Promise<void> {
    const leftover = [...this.pending.values()].sort((left, right) => left.sequence - right.sequence);
    for (const pending of leftover) {
      await this.finish("error", pending.toolId, { error }, pending.callId);
    }
  }

  toolIds(): string[] {
    return this.receipts.map(item => item.toolId);
  }

  private allocateCallId(callId?: string): string {
    const requested = callId && callId.trim() ? callId : "";
    if (requested && !this.usedCallIds.has(requested) && !this.pending.has(requested)) return requested;
    let id = `${this.runId}:tool:${++this.generated}`;
    while (this.usedCallIds.has(id) || this.pending.has(id)) id = `${this.runId}:tool:${++this.generated}`;
    return id;
  }

  private takePending(toolId: string, callId?: string): PendingCall {
    if (callId && this.pending.has(callId)) {
      const pending = this.pending.get(callId)!;
      this.pending.delete(callId);
      const stack = this.pendingByTool.get(pending.toolId) ?? [];
      this.pendingByTool.set(pending.toolId, stack.filter(id => id !== callId));
      return pending;
    }
    const stack = this.pendingByTool.get(toolId) ?? [];
    const id = stack.pop();
    this.pendingByTool.set(toolId, stack);
    if (id && this.pending.has(id)) {
      const pending = this.pending.get(id)!;
      this.pending.delete(id);
      return pending;
    }
    return {
      callId: callId && callId.trim() ? callId : `${this.runId}:tool:${++this.generated}`,
      toolId,
      sequence: ++this.sequence,
      inputDigest: "",
    };
  }
}

function snapshotToolValue(value: unknown): unknown {
  if (value === undefined) return null;
  try {
    return structuredClone(value);
  } catch {
    return value;
  }
}

function blockedStatus(payload: unknown): HarnessToolReceiptStatusV2 {
  if (payload && typeof payload === "object" && !Array.isArray(payload) && (payload as { blocked?: unknown }).blocked === true) {
    return "blocked";
  }
  return "error";
}

function errorValue(payload: unknown): unknown {
  if (payload && typeof payload === "object" && !Array.isArray(payload)) {
    const record = payload as { error?: unknown; blocked?: unknown };
    if (typeof record.error === "string") {
      return record.blocked === true ? { blocked: true, error: record.error } : { error: record.error };
    }
  }
  if (typeof payload === "string") return { error: payload };
  return payload ?? { error: "tool failed" };
}
