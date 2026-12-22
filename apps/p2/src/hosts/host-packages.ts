// The host packages of p2's facets: the modules a facet shares with its host as instances, by specifier. Apart from
// plugins.ts (the server's plugin component, which builds with esbuild) so the worker entry imports only these: a
// worker loads neither esbuild nor the server's API.
import * as knoloAi from "@knolo/ai";
import * as anthropicMessages from "@knolo/ai/api/anthropic-messages.lazy";
import * as googleGenerativeAi from "@knolo/ai/api/google-generative-ai.lazy";
import * as openaiCompletions from "@knolo/ai/api/openai-completions.lazy";
import * as openaiResponses from "@knolo/ai/api/openai-responses.lazy";
import * as knoloAiModels from "@knolo/ai/models";
import * as allProviders from "@knolo/ai/providers/all";
import * as fauxProvider from "@knolo/ai/providers/faux";
import * as radiusProvider from "@knolo/ai/providers/radius";
import * as radiusConfig from "@knolo/ai/providers/radius-config";
import * as knoloCodemode from "@knolo/codemode";
import * as knoloDurable from "@knolo/durable";
import * as durableCodemode from "@knolo/durable/codemode";
import * as durableEnv from "@knolo/durable/env";
import * as durableEnvNode from "@knolo/durable/env/node";
import * as durableImagesFit from "@knolo/durable/images/fit";
import * as durableToolSearch from "@knolo/durable/tool-search";
import * as durableTools from "@knolo/durable/tools";
import * as knoloEnv from "@knolo/env";
import * as knoloMcp from "@knolo/mcp-client";
import * as knoloMcpOauth from "@knolo/mcp-client/oauth";
import * as knoloSchema from "@knolo/schema";
import * as schemaFormats from "@knolo/schema/formats";
import * as knoloTui from "@knolo/tui";
import * as ws from "ws";
import * as yaml from "yaml";
import * as api from "../api/v1/index.ts";
import * as apiNode from "../api/v1/node.ts";
import * as apiWorker from "../api/v1/worker.ts";

/** The packages a facet shares with its host as instances (never bundled into a plugin's script), by specifier. */
export const SHARED_PACKAGES = {
	"@knolo/ai": knoloAi,
	"@knolo/ai/api/anthropic-messages.lazy": anthropicMessages,
	"@knolo/ai/api/google-generative-ai.lazy": googleGenerativeAi,
	"@knolo/ai/api/openai-completions.lazy": openaiCompletions,
	"@knolo/ai/api/openai-responses.lazy": openaiResponses,
	"@knolo/ai/models": knoloAiModels,
	"@knolo/ai/providers/all": allProviders,
	"@knolo/ai/providers/faux": fauxProvider,
	"@knolo/ai/providers/radius": radiusProvider,
	"@knolo/ai/providers/radius-config": radiusConfig,
	"@knolo/codemode": knoloCodemode,
	"@knolo/durable": knoloDurable,
	"@knolo/durable/codemode": durableCodemode,
	"@knolo/durable/env": durableEnv,
	"@knolo/durable/env/node": durableEnvNode,
	"@knolo/durable/tool-search": durableToolSearch,
	"@knolo/durable/tools": durableTools,
	"@knolo/env": knoloEnv,
	"@knolo/mcp-client": knoloMcp,
	"@knolo/mcp-client/oauth": knoloMcpOauth,
	"@knolo/schema": knoloSchema,
	"@knolo/schema/formats": schemaFormats,
	ws,
	yaml,
};

/**
 * The host packages of worker facets (knolo-tui too: file completion ranks as knolo-tui's autocomplete does; Durable's image
 * fitting, with the worker's processor `WorkerParts.images`).
 */
export const WORKER_PACKAGES = {
	"@p2/app/v1": api,
	"@p2/app/v1/node": apiNode,
	"@p2/app/v1/worker": apiWorker,
	"@knolo/durable/images/fit": durableImagesFit,
	"@knolo/tui": knoloTui,
	...SHARED_PACKAGES,
};
