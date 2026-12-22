// The `@knolo/images` processor on the installed package's WebAssembly, for the Node entry and its worker
// thread: nothing of the library loads before the first image; then its wasm is read and compiled, and the compiled
// module is kept for the next bursts.
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { compileImages } from "@knolo/images";
import type { ImageProcessor } from "../../tools/image-processor.ts";
import { type InstanceLifetime, WasmImages } from "./processor.ts";

/**
 * A processor on the installed package's wasm, keeping its instance for `lifetime` (`onDropped` as `createWasmImages`
 * takes it), loaded on its first image.
 */
export function installedWasmImages(lifetime: InstanceLifetime, onDropped?: () => void): ImageProcessor {
	let images: ImageProcessor | undefined;
	return {
		prepare(bytes, mimeType, limits) {
			if (images === undefined) {
				const path = createRequire(import.meta.url).resolve("@knolo/images/images.wasm");
				images = new WasmImages(
					readFile(path).then((wasm) => compileImages(wasm)),
					lifetime,
					onDropped,
				);
			}
			return images.prepare(bytes, mimeType, limits);
		},
	};
}
