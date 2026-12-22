// knolo-ai's built-in providers for a session's worker and the server, each loaded on its first use.
// A process holds only the providers it uses: all of them at once cost about 12 MiB more per worker than one (slayer,
// Node 26, 2026-11-26). So the dynamic imports are the point (the one place Knolo Roam imports late).
// knolo-ai's OAuth flows and Bedrock's request code load late too, by literal imports registered here: without them knolo-ai
// loads them by a path next to its own module, which a release's bundle (its chunks) does not have.

import type { OAuthCredential, Provider } from "@knolo/ai";
import { registerLazyBedrockProvider } from "@knolo/ai/lazy-bedrock-provider";
import { registerLazyOAuthFlows } from "@knolo/ai/lazy-oauth";

registerLazyOAuthFlows();
registerLazyBedrockProvider();

/** Built-in provider `id`, loaded and made on first use; `undefined` for an id knolo-ai has no provider of. */
export async function loadProvider(id: string): Promise<Provider | undefined> {
	return Object.hasOwn(BUILT_IN, id) ? BUILT_IN[id]!() : undefined;
}

/** knolo-ai's default Radius gateway (`DEFAULT_RADIUS_GATEWAY`). */
const DEFAULT_RADIUS_GATEWAY = "https://radius.example.invalid";

/** The host names that are this machine. */
const LOOPBACK = new Set(["127.0.0.1", "localhost", "[::1]"]);

/**
 * The Radius gateway this Knolo uses, one rule for knolo-ai's Radius provider and the Radius plugin:
 * `KNOLO_ROAM_RADIUS_GATEWAY`'s origin when set (another Radius, a test's stand-in), `https:` unless it is this machine (a
 * stand-in on a loopback address); else Radius's own. Any other value throws, naming the variable.
 */
export function radiusGateway(): string {
	return configuredOrigin("KNOLO_ROAM_RADIUS_GATEWAY", DEFAULT_RADIUS_GATEWAY);
}

/** Knolo Agents, where live model catalogs come from unless `KNOLO_ROAM_MODEL_CATALOG` names another origin. */
const KNOLO_DEV = "https://github.com/HiveForensics-AI/Knolo-Agents";

/**
 * Where this Knolo's server fetches live model catalogs (`ServerRuntime.modelCatalogOrigin`), by `radiusGateway`'s rule:
 * `KNOLO_ROAM_MODEL_CATALOG`'s origin when set, else Knolo Agents. Any other value throws, naming the variable.
 */
export function modelCatalogOrigin(): string {
	return configuredOrigin("KNOLO_ROAM_MODEL_CATALOG", KNOLO_DEV);
}

/**
 * The origin environment variable `variable` names (a trust boundary: the server's environment), `https:` unless it is
 * this machine; `fallback` when it is unset or empty. Any other value throws, naming the variable.
 */
function configuredOrigin(variable: string, fallback: string): string {
	const configured = process.env[variable];
	if (configured === undefined || configured === "") return fallback;
	const url = URL.canParse(configured) ? new URL(configured) : undefined;
	const loopback = url !== undefined && LOOPBACK.has(url.hostname);
	if (url === undefined || (url.protocol !== "https:" && !(url.protocol === "http:" && loopback))) {
		throw new Error(`knolo-roam: ${variable} must be an https: origin, not ${configured}`);
	}
	return url.origin;
}

/**
 * Radius `provider` reading an OAuth credential that records no gateway as the default gateway's. knolo-ai records the
 * issuing gateway in a Radius credential (`gateway`) and refuses another gateway's, but passes one without (it cannot
 * know where it came from). In Knolo Roam each such credential came from the default gateway (the base passed none to
 * knolo-ai's Radius provider then), so with `KNOLO_ROAM_RADIUS_GATEWAY` set it is refused (sign in again) instead of sent
 * there.
 */
function withDefaultIssuer(provider: Provider): Provider {
	const oauth = provider.auth.oauth;
	const refreshModels = provider.refreshModels;
	if (oauth === undefined) return provider;
	const issued = (credential: OAuthCredential): OAuthCredential =>
		credential.gateway === undefined ? { ...credential, gateway: DEFAULT_RADIUS_GATEWAY } : credential;
	return {
		...provider,
		auth: {
			...provider.auth,
			oauth: {
				...oauth,
				refresh: (credential, signal) => oauth.refresh(issued(credential), signal),
				toAuth: (credential) => oauth.toAuth(issued(credential)),
			},
		},
		// The catalog refresh sends the credential's token to the gateway too.
		...(refreshModels === undefined
			? {}
			: {
					refreshModels: (context) =>
						refreshModels({
							...context,
							credential: context.credential?.type === "oauth" ? issued(context.credential) : context.credential,
						}),
				}),
	};
}

/** Each built-in provider's module, by provider id (the module's name), and its factory. */
const BUILT_IN: Readonly<Record<string, () => Promise<Provider>>> = {
	"amazon-bedrock": async () => (await import("@knolo/ai/providers/amazon-bedrock")).amazonBedrockProvider(),
	"ant-ling": async () => (await import("@knolo/ai/providers/ant-ling")).antLingProvider(),
	// Tools keep their names under a Claude subscription too: renamed to Claude Code's (`read` as `Read`), the model
	// names them so where Knolo Roam compares names exactly, e.g. a subagent's tool allowlist.
	anthropic: async () =>
		(await import("@knolo/ai/providers/anthropic")).anthropicProvider({ claudeCodeToolNames: false }),
	azure: async () => (await import("@knolo/ai/providers/azure")).azureProvider(),
	baseten: async () => (await import("@knolo/ai/providers/baseten")).basetenProvider(),
	cerebras: async () => (await import("@knolo/ai/providers/cerebras")).cerebrasProvider(),
	"cloudflare-ai-gateway": async () =>
		(await import("@knolo/ai/providers/cloudflare-ai-gateway")).cloudflareAIGatewayProvider(),
	"cloudflare-workers-ai": async () =>
		(await import("@knolo/ai/providers/cloudflare-workers-ai")).cloudflareWorkersAIProvider(),
	deepseek: async () => (await import("@knolo/ai/providers/deepseek")).deepseekProvider(),
	fireworks: async () => (await import("@knolo/ai/providers/fireworks")).fireworksProvider(),
	"github-copilot": async () => (await import("@knolo/ai/providers/github-copilot")).githubCopilotProvider(),
	google: async () => (await import("@knolo/ai/providers/google")).googleProvider(),
	"google-vertex": async () => (await import("@knolo/ai/providers/google-vertex")).googleVertexProvider(),
	groq: async () => (await import("@knolo/ai/providers/groq")).groqProvider(),
	huggingface: async () => (await import("@knolo/ai/providers/huggingface")).huggingfaceProvider(),
	"kimi-coding": async () => (await import("@knolo/ai/providers/kimi-coding")).kimiCodingProvider(),
	meta: async () => (await import("@knolo/ai/providers/meta")).metaProvider(),
	minimax: async () => (await import("@knolo/ai/providers/minimax")).minimaxProvider(),
	"minimax-cn": async () => (await import("@knolo/ai/providers/minimax-cn")).minimaxCnProvider(),
	mistral: async () => (await import("@knolo/ai/providers/mistral")).mistralProvider(),
	moonshotai: async () => (await import("@knolo/ai/providers/moonshotai")).moonshotaiProvider(),
	"moonshotai-cn": async () => (await import("@knolo/ai/providers/moonshotai-cn")).moonshotaiCnProvider(),
	nvidia: async () => (await import("@knolo/ai/providers/nvidia")).nvidiaProvider(),
	openai: async () => (await import("@knolo/ai/providers/openai")).openaiProvider(),
	"openai-codex": async () => (await import("@knolo/ai/providers/openai-codex")).openaiCodexProvider(),
	opencode: async () => (await import("@knolo/ai/providers/opencode")).opencodeProvider(),
	"opencode-go": async () => (await import("@knolo/ai/providers/opencode-go")).opencodeGoProvider(),
	openrouter: async () => (await import("@knolo/ai/providers/openrouter")).openrouterProvider(),
	"qwen-token-plan": async () => (await import("@knolo/ai/providers/qwen-token-plan")).qwenTokenPlanProvider(),
	"qwen-token-plan-cn": async () => (await import("@knolo/ai/providers/qwen-token-plan-cn")).qwenTokenPlanCnProvider(),
	"qwen-token-plan-individual": async () =>
		(await import("@knolo/ai/providers/qwen-token-plan-individual")).qwenTokenPlanIndividualProvider(),
	"qwen-token-plan-individual-cn": async () =>
		(await import("@knolo/ai/providers/qwen-token-plan-individual-cn")).qwenTokenPlanIndividualCnProvider(),
	// The gateway this Knolo uses (`radiusGateway`): the same one the Radius plugin connects through. Its sign-ins name
	// Knolo Roam, so Radius sends a new account straight back here instead of offering it a membership first.
	radius: async () =>
		withDefaultIssuer(
			(await import("@knolo/ai/providers/radius")).radiusProvider({
				gateway: radiusGateway(),
				product: "knolo-roam",
			}),
		),
	together: async () => (await import("@knolo/ai/providers/together")).togetherProvider(),
	typesafe: async () => (await import("@knolo/ai/providers/typesafe")).typesafeProvider(),
	"vercel-ai-gateway": async () => (await import("@knolo/ai/providers/vercel-ai-gateway")).vercelAIGatewayProvider(),
	xai: async () => (await import("@knolo/ai/providers/xai")).xaiProvider(),
	xiaomi: async () => (await import("@knolo/ai/providers/xiaomi")).xiaomiProvider(),
	"xiaomi-token-plan-ams": async () =>
		(await import("@knolo/ai/providers/xiaomi-token-plan-ams")).xiaomiTokenPlanAmsProvider(),
	"xiaomi-token-plan-cn": async () =>
		(await import("@knolo/ai/providers/xiaomi-token-plan-cn")).xiaomiTokenPlanCnProvider(),
	"xiaomi-token-plan-sgp": async () =>
		(await import("@knolo/ai/providers/xiaomi-token-plan-sgp")).xiaomiTokenPlanSgpProvider(),
	zai: async () => (await import("@knolo/ai/providers/zai")).zaiProvider(),
	"zai-coding-cn": async () => (await import("@knolo/ai/providers/zai-coding-cn")).zaiCodingCnProvider(),
};
