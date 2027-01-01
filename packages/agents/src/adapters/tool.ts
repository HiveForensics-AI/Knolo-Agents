import type { JsonValue } from "../contracts/index.js";
import { HarnessError, type AgentAdapter, type AgentInvocationResultV1, type HarnessContextV1 } from "../harness/types.js";
import { normalizeInvocation } from "./callable.js";

export type ToolHandler = (args: JsonValue, ctx: HarnessContextV1) => unknown | Promise<unknown>;

export interface ToolAwareInvoke<I = unknown, O = unknown> {
  (input: I, ctx: HarnessContextV1, tools: ToolBridge): O | AgentInvocationResultV1<O> | Promise<O | AgentInvocationResultV1<O>>;
}

export interface ToolBridge {
  call(toolId: string, args?: JsonValue): Promise<unknown>;
}

export interface ToolAwareAgentOptions<I = unknown, O = unknown> {
  readonly invoke: ToolAwareInvoke<I, O>;
  readonly tools: Readonly<Record<string, ToolHandler>>;
  readonly id?: string;
  readonly name?: string;
}

export function toolAwareAgent<I = unknown, O = unknown>(options: ToolAwareAgentOptions<I, O>): AgentAdapter<I, O> {
  const id = options.id ?? "tool-aware";
  const allowed = new Set(Object.keys(options.tools));
  return {
    descriptor: () => ({ version: 1, id, name: options.name ?? id, level: "L1" }),
    capabilities: () => ({
      version: 1,
      level: "L1",
      tools: true,
      resume: false,
      observe: false,
      interrupt: false,
      limitations: ["tool calls are intercepted; model internals are not"],
    }),
    async invoke(input, ctx) {
      const toolCalls: string[] = [];
      const inflight = new Set<Promise<unknown>>();
      let callSeq = 0;
      const tools: ToolBridge = {
        async call(toolId, args = null) {
          const run = (async () => {
            const requested = `${ctx.runId}:${toolId}:${++callSeq}`;
            const start = async () => (await ctx.emitTool?.("before", toolId, args, requested)) || requested;
            if (!allowed.has(toolId)) {
              const error = `tool is not registered: ${toolId}`;
              const callId = await start();
              await ctx.emitTool?.("error", toolId, { blocked: true, error }, callId);
              throw new HarnessError(error);
            }
            const prohibited = ctx.task.prohibitedActions ?? [];
            if (prohibited.includes(toolId)) {
              const error = `tool is prohibited by task policy: ${toolId}`;
              const callId = await start();
              await ctx.emitTool?.("error", toolId, { blocked: true, error }, callId);
              throw new HarnessError(error);
            }
            const callId = await start();
            try {
              const result = await options.tools[toolId]!(args, ctx);
              toolCalls.push(toolId);
              await ctx.emitTool?.("after", toolId, result as JsonValue, callId);
              return result;
            } catch (caught) {
              const error = caught instanceof Error ? caught.message : String(caught);
              await ctx.emitTool?.("error", toolId, { error }, callId);
              throw caught;
            }
          })();
          inflight.add(run);
          try {
            return await run;
          } finally {
            inflight.delete(run);
          }
        },
      };
      let timedOut = false;
      try {
        const value = await options.invoke(input, ctx, tools);
        const result = normalizeInvocation(value);
        timedOut = result.status === "failed" && isTimeoutError(result.error ?? "");
        return { ...result, toolCalls: [...(result.toolCalls ?? []), ...toolCalls] };
      } catch (error) {
        timedOut = isTimeoutError(error);
        throw error;
      } finally {
        // Wait for handlers that will settle so concurrent receipts stay paired.
        // A timeout, thrown or returned, must still return when a handler never settles.
        // Other completions wait only for a bounded cleanup so a hung sibling cannot block the result.
        if (!timedOut) await drainInflight(inflight, ctx.signal, drainMs(ctx));
      }
    },
  };
}

const DEFAULT_DRAIN_MS = 1000;

function drainMs(ctx: HarnessContextV1): number {
  const timeoutMs = ctx.envelope.budget.timeoutMs ?? ctx.task.budget?.timeoutMs;
  return timeoutMs !== undefined && timeoutMs > 0 ? timeoutMs : DEFAULT_DRAIN_MS;
}

async function drainInflight(inflight: Set<Promise<unknown>>, signal?: AbortSignal, timeoutMs?: number): Promise<void> {
  const deadline = timeoutMs === undefined ? undefined : Date.now() + timeoutMs;
  while (inflight.size > 0) {
    if (signal?.aborted) return;
    if (deadline !== undefined && Date.now() >= deadline) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const abort = abortWait(signal);
    const waits: Promise<unknown>[] = [
      Promise.allSettled([...inflight]),
      abort.promise,
    ];
    if (deadline !== undefined) {
      waits.push(new Promise(resolve => {
        timer = setTimeout(resolve, Math.max(0, deadline - Date.now()));
      }));
    }
    try {
      await Promise.race(waits);
    } finally {
      abort.cancel();
      if (timer !== undefined) clearTimeout(timer);
    }
  }
}

function isTimeoutError(error: unknown): boolean {
  const text = error instanceof Error ? error.message : String(error);
  return /timeout|etimedout|timed out|tool_timeout/i.test(text);
}

function abortWait(signal?: AbortSignal): { promise: Promise<void>; cancel: () => void } {
  if (!signal) return { promise: new Promise(() => {}), cancel: () => {} };
  if (signal.aborted) return { promise: Promise.resolve(), cancel: () => {} };
  let onAbort: (() => void) | undefined;
  const promise = new Promise<void>(resolve => {
    onAbort = () => resolve();
    signal.addEventListener("abort", onAbort, { once: true });
  });
  return {
    promise,
    cancel: () => {
      if (onAbort) signal.removeEventListener("abort", onAbort);
    },
  };
}
