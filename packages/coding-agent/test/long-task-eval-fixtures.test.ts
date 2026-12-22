import { PassThrough } from "node:stream";
import { describe, expect, it } from "vitest";
import { attachJsonlLineReader, serializeJsonLine } from "../src/modes/rpc/jsonl.ts";

describe("long-task deterministic eval fixtures", () => {
	it("round-trips the multilingual JSONL sample at every interior split", async () => {
		const payload = { text: "a😀b你好é\u2028\u2029" };
		const encoded = Buffer.from(serializeJsonLine(payload));
		for (let split = 1; split < encoded.length; split++) {
			const lines: string[] = [];
			const stream = new PassThrough();
			const done = new Promise<void>((resolve) => {
				stream.on("end", resolve);
			});
			attachJsonlLineReader(stream, (line) => {
				lines.push(line);
			});
			stream.write(encoded.subarray(0, split));
			stream.end(encoded.subarray(split));
			await done;
			expect(lines).toHaveLength(1);
			expect(JSON.parse(lines[0]!)).toEqual(payload);
		}
	});
});
