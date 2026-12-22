import { type Static, Type } from "typebox";
import type { AgentSession } from "../../core/agent-session.ts";
import type { ToolDefinition } from "../../core/extensions/types.ts";

const CriterionParam = Type.Object({
	id: Type.String(),
	requirement: Type.String(),
	required: Type.Boolean(),
});

const DelegateParams = Type.Object({
	role: Type.Union([Type.Literal("scout"), Type.Literal("planner"), Type.Literal("reviewer")]),
	question: Type.String(),
	criteria: Type.Array(CriterionParam),
	scope: Type.Array(Type.String()),
});

const CollectParams = Type.Object({
	ids: Type.Optional(Type.Array(Type.String())),
});

const EvidenceParams = Type.Object({
	taskId: Type.String(),
	readId: Type.String(),
});

export function createManagedSubagentTools(session: AgentSession): ToolDefinition[] {
	const delegate: ToolDefinition<typeof DelegateParams> = {
		name: "delegate",
		label: "Delegate",
		description: "Admit a managed read-only scout, planner, or reviewer and return a handle promptly.",
		parameters: DelegateParams,
		execute: async (toolCallId, params: Static<typeof DelegateParams>) => {
			const handle = await session.delegateSubagent({
				callId: toolCallId,
				role: params.role,
				question: params.question,
				criteria: params.criteria,
				scope: params.scope,
			});
			return {
				content: [{ type: "text", text: JSON.stringify(handle) }],
				details: handle,
			};
		},
	};
	const collect: ToolDefinition<typeof CollectParams> = {
		name: "collect_subagents",
		label: "Collect subagents",
		description: "Return a bounded status snapshot. Pending IDs return immediately.",
		parameters: CollectParams,
		execute: async (_toolCallId, params: Static<typeof CollectParams>) => {
			const statuses = session.collectSubagents(params.ids);
			return {
				content: [{ type: "text", text: JSON.stringify(statuses) }],
				details: { statuses, deliveryIds: session.claimReadyDeliveries("collect") },
			};
		},
	};
	const evidence: ToolDefinition<typeof EvidenceParams> = {
		name: "read_evidence",
		label: "Read evidence",
		description: "Read one authorized snapshot reference from a managed attempt.",
		parameters: EvidenceParams,
		execute: async (_toolCallId, params: Static<typeof EvidenceParams>) => {
			const found = session.readSubagentEvidence(params.taskId, params.readId);
			return {
				content: [{ type: "text", text: found.text }],
				details: found,
			};
		},
	};
	return [delegate, collect, evidence];
}

export const MANAGED_SUBAGENT_TOOL_NAMES = ["delegate", "collect_subagents", "read_evidence"] as const;
