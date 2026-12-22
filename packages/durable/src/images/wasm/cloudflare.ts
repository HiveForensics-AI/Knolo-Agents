// `@knolo/durable/images/wasm/cloudflare`. Wrangler's default `CompiledWasm` rule turns this import
// into a `WebAssembly.Module`; Workers cannot compile WebAssembly from bytes at runtime. Other bundlers do not support
// it: use `createWasmImages()` there.
import knoloImagesWasm from "@knolo/images/images.wasm";
import type { ImageProcessor } from "../../tools/image-processor.ts";
import { createWasmImages } from "./index.ts";

/**
 * `createWasmImages()` for Cloudflare Workers and Durable Objects, built with Wrangler. The instance goes at the next
 * macrotask after the last image (`idleMs: 0`): Durable arms no timer that only frees memory in Workers, where a
 * pending one keeps a Durable Object from hibernating; a 0 ms timer fires at once.
 */
export function createCloudflareWasmImages(): ImageProcessor {
	return createWasmImages(knoloImagesWasm, { idleMs: 0 });
}
