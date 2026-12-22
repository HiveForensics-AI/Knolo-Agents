import type { ProviderClassifier } from "../types.ts";

export const knoloDecisionApi = (): ProviderClassifier => ({
	classify: async (model, context, options) => (await import("./knolo-decision.ts")).classify(model, context, options),
});
