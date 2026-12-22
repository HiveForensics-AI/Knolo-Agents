// The entry of a code-mode script's worker thread in the release (`dist/codemode-worker.js`): knolo-codemode's worker.
// A bundle of its own: bundled, knolo-codemode would look for its worker file next to the bundle that holds it, which is
// the session worker itself; from source it finds its own.
import "@knolo/codemode/worker";
