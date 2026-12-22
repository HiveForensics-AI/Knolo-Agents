import type { ProviderImages } from "../types.ts";

export const knoloImageApi = (): ProviderImages => ({
	generateImages: async (model, context, options) =>
		(await import("./knolo-image.ts")).generateImages(model, context, options),
});
