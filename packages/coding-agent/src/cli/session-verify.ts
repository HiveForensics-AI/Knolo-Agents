import { verifySessionRunLog } from "../core/session-runlog.ts";
import { resolvePath } from "../utils/paths.ts";

export async function runSessionCommand(args: string[]): Promise<number> {
	if (args[0] !== "verify" || args.includes("--help") || args.includes("-h")) {
		console.log(`Usage: knolo-agent session verify <session> [--run-log <dir>]`);
		return args[0] === "verify" || args[0] === "--help" || args[0] === "-h" || args.length === 0 ? 0 : 1;
	}
	const sessionArg = args[1];
	if (!sessionArg || sessionArg.startsWith("-")) {
		console.error("Error: session verify requires a session file path.");
		return 1;
	}
	const runLogs: string[] = [];
	for (let index = 2; index < args.length; index++) {
		if (args[index] === "--run-log" && args[index + 1]) {
			runLogs.push(resolvePath(args[++index]!));
			continue;
		}
		console.error(`Error: unknown session verify argument: ${args[index]}`);
		return 1;
	}
	const result = await verifySessionRunLog({
		sessionFile: resolvePath(sessionArg),
		runLogs,
	});
	console.log(JSON.stringify(result, null, 2));
	return result.status === "failed" ? 1 : 0;
}
