import * as bundledKnoloAgentCore from "@knolo/agent-core";
import * as bundledKnoloAiModels from "@knolo/ai/models";
import * as bundledKnoloAiOauth from "@knolo/ai/oauth";
import * as bundledKnoloAiProviders from "@knolo/ai/providers/all";
import * as bundledKnoloTui from "@knolo/tui";
import * as bundledTypebox from "typebox";
import * as bundledTypeboxCompile from "typebox/compile";
import * as bundledTypeboxValue from "typebox/value";
// This import is safe because loader.ts exports are not re-exported from index.ts.
// Extensions can therefore import from @knolo/agent.
import * as bundledKnoloCodingAgent from "../../index.ts";
import * as bundledKnoloAiExtensionView from "./knolo-ai-extension-view.ts";

/** Modules available to extensions in source and compiled binary runtimes. */
export const VIRTUAL_MODULES: Record<string, unknown> = {
	typebox: bundledTypebox,
	"typebox/compile": bundledTypeboxCompile,
	"typebox/value": bundledTypeboxValue,
	"@sinclair/typebox": bundledTypebox,
	"@sinclair/typebox/compile": bundledTypeboxCompile,
	"@sinclair/typebox/value": bundledTypeboxValue,
	"@knolo/agent-core": bundledKnoloAgentCore,
	"@knolo/tui": bundledKnoloTui,
	// Extensions resolve the knolo-ai root to the compat entrypoint (a strict
	// superset of the core entrypoint) plus TypeBox's Type, Static and TSchema:
	// existing extensions using the old global API and knolo-ai's former TypeBox
	// re-exports keep working.
	"@knolo/ai": bundledKnoloAiExtensionView,
	"@knolo/ai/compat": bundledKnoloAiExtensionView,
	"@knolo/ai/models": bundledKnoloAiModels,
	"@knolo/ai/oauth": bundledKnoloAiOauth,
	"@knolo/ai/providers/all": bundledKnoloAiProviders,
	"@knolo/agent": bundledKnoloCodingAgent,
};
