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
      try {
        const value = await options.invoke(input, ctx, tools);
        const result = normalizeInvocation(value);
        return { ...result, toolCalls: [...(result.toolCalls ?? []), ...toolCalls] };
      } finally {
        while (inflight.size > 0) await Promise.allSettled([...inflight]);
      }
    },
  };
}
