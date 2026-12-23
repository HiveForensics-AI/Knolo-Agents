import fs from "node:fs";

const task = process.argv.find((arg) => arg.startsWith("Task: "))?.slice(6) ?? "success";
const requestedModelIndex = process.argv.indexOf("--model");
const requestedModel = requestedModelIndex >= 0 ? process.argv[requestedModelIndex + 1] : "fixture-model";

const zeroUsage = () => ({
	input: 0,
	output: 0,
	cacheRead: 0,
	cacheWrite: 0,
	totalTokens: 0,
	cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
});

const assistant = (text, options = {}) => ({
	role: "assistant",
	content: options.toolOnly
		? [{ type: "toolCall", id: "call-1", name: "read", arguments: { path: "README.md" } }]
		: options.blocks
			? options.blocks
			: options.toolCall
				? [
						{ type: "text", text },
						{ type: "toolCall", id: "call-1", name: "read", arguments: { path: "README.md" } },
					]
				: [{ type: "text", text }],
	api: "anthropic-messages",
	provider: "fixture",
	model: options.model ?? requestedModel,
	usage: options.usage ?? zeroUsage(),
	stopReason: options.stopReason ?? "stop",
	...(options.errorMessage ? { errorMessage: options.errorMessage } : {}),
	timestamp: Date.now(),
});

const emit = (event, onWritten) => process.stdout.write(`${JSON.stringify(event)}\n`, onWritten);
const emitMessage = (message, onWritten) => emit({ type: "message_end", message }, onWritten);

if (task.startsWith("record-argv:")) {
	fs.writeFileSync(task.slice("record-argv:".length), JSON.stringify(process.argv));
	emitMessage(assistant("done"));
} else if (task.startsWith("record-invocation:")) {
	fs.writeFileSync(
		task.slice("record-invocation:".length),
		JSON.stringify({ argv: process.argv, cwd: process.cwd() }),
	);
	emitMessage(assistant("done"));
} else if (task === "tool-then-final") {
	emitMessage(assistant("working", { stopReason: "toolUse", toolCall: true }));
	setTimeout(() => emitMessage(assistant("finished")), 150);
} else if (task.startsWith("tool-wait:")) {
	const releaseFile = task.slice("tool-wait:".length);
	emitMessage(assistant("working", { stopReason: "toolUse", toolCall: true }));
	const timer = setInterval(() => {
		if (!fs.existsSync(releaseFile)) return;
		clearInterval(timer);
		emitMessage(assistant("finished"));
	}, 10);
} else if (task === "signal") {
	process.kill(process.pid, "SIGTERM");
} else if (task === "error" || task === "model-error") {
	process.stderr.write("stderr evidence\n");
	emitMessage(
		assistant("assistant evidence", {
			stopReason: "error",
			errorMessage: "provider evidence",
		}),
	);
	if (task === "error") process.exitCode = 1;
} else if (task.startsWith("large")) {
	emitMessage(assistant(`${"x".repeat(60 * 1024)}\n${"line\n".repeat(2100)}`));
} else if (task.startsWith("ignore-sigterm:")) {
	process.on("SIGTERM", () => {});
	// The pid file tells the test to abort, so write it only once SIGTERM is ignored and the partial
	// message has reached the pipe. Earlier, a signal could kill the child before it sent the message.
	emitMessage(assistant("partial", { stopReason: "toolUse" }), () => {
		fs.writeFileSync(task.slice("ignore-sigterm:".length), String(process.pid));
	});
	setInterval(() => {}, 1000);
} else if (task.startsWith("hold:")) {
	fs.appendFileSync(task.slice("hold:".length), `${process.pid}\n`);
	setInterval(() => {}, 1000);
} else if (task === "two-text-blocks") {
	emitMessage(
		assistant("", {
			blocks: [
				{ type: "text", text: "summary" },
				{ type: "text", text: "evidence" },
			],
		}),
	);
} else if (task === "older-then-tool-only") {
	emitMessage(assistant("older answer"));
	emitMessage(assistant("", { toolOnly: true, stopReason: "toolUse" }));
} else if (task === "dollar-output") {
	emitMessage(assistant("cost $$ and $&"));
} else if (task.includes("record-task:")) {
	const outputFile = task.slice(task.indexOf("record-task:") + "record-task:".length).split(/\s/)[0];
	fs.writeFileSync(outputFile, task);
	emitMessage(assistant("recorded"));
} else if (task === "error-then-retry") {
	emitMessage(
		assistant("assistant evidence", {
			stopReason: "error",
			errorMessage: "provider evidence",
		}),
	);
	emitMessage(assistant("retry succeeded"));
} else if (task === "truncated") {
	emitMessage(assistant("partial answer", { stopReason: "length" }));
} else if (task === "malformed-only") {
	process.stdout.write("this is not json\n");
} else if (task === "invalid-json-between") {
	emitMessage(assistant("before"));
	process.stdout.write("{not json\n");
	emitMessage(assistant("after"));
} else if (task === "unterminated-final") {
	process.stdout.write(JSON.stringify({ type: "message_end", message: assistant("unterminated answer") }));
} else if (task === "progress-only") {
	emit({ type: "message_update", usage: zeroUsage(), assistantMessageEvent: { type: "text_delta", delta: "tick" } });
} else if (task === "empty-text") {
	emitMessage(assistant(""));
} else if (task === "utf8-split") {
	const line = `${JSON.stringify({ type: "message_end", message: assistant("a😀b你好é\u2028\u2029") })}\n`;
	const encoded = Buffer.from(line);
	const emoji = encoded.indexOf(Buffer.from("😀"));
	process.stdout.write(encoded.subarray(0, emoji + 1));
	process.stdout.write(encoded.subarray(emoji + 1));
} else if (task === "unknown-event") {
	emit({ type: "future_event", payload: true });
	emitMessage(assistant("known answer"));
} else {
	process.stderr.write(`Unknown fixture task: ${task}\n`);
	process.exitCode = 2;
}
