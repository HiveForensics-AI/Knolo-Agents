// The address's numbers (KNOLO-1254, KNOLO-1409, target §21): a navigation as the page makes it, the address parsed
// into a route (`routeOf`) and its target's address formatted back (`targetPath`), over the addresses of target §21's
// table (home, a workspace, a thing, a person and a group at their full paths, each with an app or a view, with and
// without a piece, a Settings face, an app's piece two levels deep, an app's tab key, an escaped id, a modal route over
// a page, an unknown path). Measured: navigations per second (each sample 100,000 navigations, the first sample apart
// as cold) and the JS heap allocated per navigation. Pure functions in one process: no server, nothing launched. Run
// from apps/roam with Node 26, on an otherwise idle machine (or `bench:compare`):   node --conditions=source
// --disable-warning=ExperimentalWarning bench/route.ts

import { performance } from "node:perf_hooks";
import { routeOf, targetPath } from "../src/api/v1/web/route.ts";
import { benchResults } from "./support/result.ts";

/** The addresses a navigation goes to, as target §21's table has them. */
const ADDRESSES: readonly string[] = [
	"/",
	"/?app=knolo.home.app&modal=knolo.chrome.me/sign-ins",
	"/w/knolo-0a1e/ws-7b1c",
	"/w/knolo-0a1e/ws-7b1c?app=acme.board.app",
	"/w/knolo-0a1e/ws-7b1c/settings",
	"/w/knolo-0a1e/ws-7b1c/t/th-3f2a?view=knolo.markdown-documents.document",
	"/w/knolo-0a1e/ws-7b1c/t/th-3f2a/settings",
	"/w/knolo-0a1e/ws-7b1c/p/anna?view=people.person",
	"/w/knolo-0a1e/ws-7b1c/g/ops?view=people.group",
	"/w/knolo-0a1e/coding/p3/deploy-fix?app=knolo.coding.app",
	"/w/knolo-0a1e/coding/p3/deploy-fix/-/checklist/item-4?app=knolo.coding.app",
	"/w/knolo-0a1e/ws-7b1c/-/w.p3~settings/t.ws-7b1c.th-3f2a~v.markdown-documents.document?app=acme.board.app",
	"/w/knolo-0a1e/ws%207b1c/t/th%2F3f2a?view=knolo.markdown-documents.document",
	"/elsewhere/entirely",
];

/** One navigation as the page makes it: the address parsed, then its target's address formatted back. */
function navigate(at: string): string {
	const route = routeOf(at);
	return route.kind === "target" ? targetPath(route.path, route.target, route.face, route.piece) : at;
}

/** How many navigations one sample times. */
const PER_SAMPLE = 100_000;

/** Times `PER_SAMPLE` navigations over the addresses in turn: navigations per second. */
function sample(): number {
	let kept = 0;
	const start = performance.now();
	for (let i = 0; i < PER_SAMPLE; i++) kept += navigate(ADDRESSES[i % ADDRESSES.length]!).length;
	const elapsed = performance.now() - start;
	// The formatted lengths are kept, so no navigation is optimized away.
	if (kept === 0) throw new Error("bench: no address formatted");
	return (PER_SAMPLE / elapsed) * 1000;
}

const results = benchResults("route");
const RUNS = results.runs(20, 10);
const cold = sample();
results.opsPerSecond(
	"route: a navigation (parse and format)",
	Array.from({ length: RUNS }, () => sample()),
	{ cold },
);
let next = 0;
results.allocated(
	"route: a navigation (parse and format), allocated",
	() => {
		navigate(ADDRESSES[next++ % ADDRESSES.length]!);
	},
	PER_SAMPLE,
);
await results.write();
