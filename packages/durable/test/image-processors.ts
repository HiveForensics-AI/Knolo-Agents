// The image processors Durable's image tests run against, each through its Node entry: Photon and @knolo/images.
import { createNodePhotonImages } from "@knolo/durable/images/node";
import { createNodeWasmImages } from "@knolo/durable/images/wasm/node";
import type { ImageProcessor } from "../src/tools/image-processor.ts";

/** A processor's Node entry, by its name in test titles. */
export type ProcessorEntry = {
	readonly name: string;
	create(options?: { readonly worker?: boolean; readonly idleMs?: number }): Promise<ImageProcessor>;
};

export const PROCESSORS: readonly ProcessorEntry[] = [
	{ name: "Photon", create: createNodePhotonImages },
	{ name: "wasm-images", create: createNodeWasmImages },
];
