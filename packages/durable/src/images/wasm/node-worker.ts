// The worker thread of `createNodeWasmImages()`: @knolo/images prepares images here, off the caller's event loop. The
// instance stays as long as the thread: the host's idle exit is the one clock, so no timer of the thread's own drops
// it between images the host still sends.
import { serveImages } from "../thread.ts";
import { installedWasmImages } from "./installed.ts";

serveImages(installedWasmImages({ kind: "thread" }));
