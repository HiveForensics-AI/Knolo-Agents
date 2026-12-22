/** Skeleton contracts for Knolo Spawn. Runtime issue/close lives in `@knolo/agents`. */

export type JsonValue = null | boolean | number | string | readonly JsonValue[] | { readonly [key: string]: JsonValue };

export type AssuranceLevelV1 = "L0" | "L1" | "L2" | "L3" | "platform";

export type InvocationStatusV1 = "succeeded" | "partial" | "failed" | "suspended";

export interface AgentDescriptorV1 {
	readonly version: 1;
	readonly id: string;
	readonly name?: string;
	readonly level: AssuranceLevelV1;
}

export interface HarnessBudgetV1 {
	readonly maxSteps?: number;
	readonly maxTokens?: number;
	readonly maxCostMicros?: number;
	readonly timeoutMs?: number;
}

export interface ConstraintV1 {
	readonly id: string;
	readonly description: string;
}

export interface TaskV1 {
	readonly id?: string;
	readonly objective: string;
	readonly inputs?: JsonValue;
	readonly constraints?: readonly ConstraintV1[];
	readonly successCriteria: readonly string[];
	readonly requiredCapabilities?: readonly string[];
	readonly preferredSkills?: readonly string[];
	readonly prohibitedActions?: readonly string[];
	readonly budget?: HarnessBudgetV1;
	readonly deadlineMs?: number;
	readonly outputSchema?: JsonValue;
	readonly evidenceRequirements?: readonly string[];
}

export interface SpawnAuthorityV1 {
	readonly capabilities: readonly string[];
	readonly tools: readonly string[];
	readonly namespaces: readonly string[];
	readonly maxSteps: number;
	readonly maxCostMicros: number;
}

export interface SpawnPackV1 {
	readonly name: string;
	readonly version: string;
	readonly sha256: string;
	readonly authority: SpawnAuthorityV1;
}

export interface SpawnEnvelopeV1 {
	readonly version: 1;
	readonly parent: AgentDescriptorV1;
	readonly task: TaskV1;
	readonly taskRoot: string;
	readonly authority: SpawnAuthorityV1;
	readonly contextRoot: string;
	readonly dependencyRoot: string;
	readonly skillSelectionReceipt: string | null;
	readonly evidenceReceipts: readonly string[];
	readonly knowledgeStateRoots: readonly string[];
	readonly returnContract: string;
	readonly expiryMs?: number;
	readonly envelopeRoot: string;
}

export interface EvaluationCheckV1 {
	readonly phase: "contract" | "artifact" | "task" | "judge";
	readonly id: string;
	readonly passed: boolean;
	readonly detail?: string;
}

export interface EvaluationReceiptV1 {
	readonly status: InvocationStatusV1;
	readonly passed: boolean;
	readonly checks: readonly EvaluationCheckV1[];
}

export interface SpawnReceiptV1 {
	readonly version: 1;
	readonly envelopeRoot: string;
	readonly outputRoot: string;
	readonly evaluation: EvaluationReceiptV1;
	readonly skillSelectionReceipt: string | null;
	readonly evidenceReceipts: readonly string[];
	readonly knowledgeStateRoots: readonly string[];
	readonly finalStatus: InvocationStatusV1;
	readonly output: JsonValue;
}

export interface IssuedSpawn {
	readonly envelope: SpawnEnvelopeV1;
}

export const SPAWN_RUNTIME_PACKAGE = "@knolo/agents";

export function describeSpawnSkeleton(): string {
	return "Use @knolo/agents to issue and close spawn envelopes. This package publishes the shared types only.";
}
