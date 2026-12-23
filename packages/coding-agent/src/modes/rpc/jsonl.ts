import type { Readable } from "node:stream";
import { StringDecoder } from "node:string_decoder";

/**
 * Serialize a single strict JSONL record.
 *
 * Framing is LF-only. Payload strings may contain other Unicode separators such as
 * U+2028 and U+2029. Clients must split records on `\n` only.
 */
export function serializeJsonLine(value: unknown): string {
	return `${JSON.stringify(value)}\n`;
}

export interface AttachJsonlLineReaderOptions {
	/** Maximum UTF-8 bytes retained for an unfinished line. Unlimited when omitted. */
	maxPendingBytes?: number;
	/** Called when a pending line exceeds `maxPendingBytes` or framing otherwise fails. */
	onFramingError?: (error: Error) => void;
}

export type JsonlLineReader = (() => void) & {
	/** Flush the decoder and emit a final unterminated line, if any. */
	flush: () => void;
};

/**
 * Attach an LF-only JSONL reader to a stream.
 *
 * This intentionally does not use Node readline. Readline splits on additional
 * Unicode separators that are valid inside JSON strings and therefore does not
 * implement strict JSONL framing.
 *
 * Callers that omit options keep the historical RPC behavior: unbounded pending
 * lines, CRLF trimming, and a final line emitted at stream end.
 */
export function attachJsonlLineReader(
	stream: Readable,
	onLine: (line: string) => void,
	options: AttachJsonlLineReaderOptions = {},
): JsonlLineReader {
	const decoder = new StringDecoder("utf8");
	let buffer = "";
	let failed = false;
	let flushed = false;

	const emitLine = (line: string) => {
		onLine(line.endsWith("\r") ? line.slice(0, -1) : line);
	};

	const fail = (error: Error) => {
		if (failed) return;
		failed = true;
		buffer = "";
		options.onFramingError?.(error);
	};

	const pendingWouldExceed = (extraBytes: number): boolean => {
		if (options.maxPendingBytes === undefined) return false;
		return Buffer.byteLength(buffer, "utf8") + extraBytes > options.maxPendingBytes;
	};

	const onData = (chunk: string | Buffer) => {
		if (failed) return;
		const text = typeof chunk === "string" ? chunk : decoder.write(chunk);
		let start = 0;
		for (let newlineIndex = text.indexOf("\n"); newlineIndex !== -1; newlineIndex = text.indexOf("\n", start)) {
			const piece = text.slice(start, newlineIndex);
			if (pendingWouldExceed(Buffer.byteLength(piece, "utf8"))) {
				fail(new Error(`JSONL line exceeded ${options.maxPendingBytes} bytes`));
				return;
			}
			const line = buffer + piece;
			buffer = "";
			start = newlineIndex + 1;
			emitLine(line);
		}
		const rest = text.slice(start);
		if (pendingWouldExceed(Buffer.byteLength(rest, "utf8"))) {
			fail(new Error(`JSONL line exceeded ${options.maxPendingBytes} bytes`));
			return;
		}
		buffer += rest;
	};

	const flush = () => {
		if (failed || flushed) return;
		flushed = true;
		const line = buffer + decoder.end();
		buffer = "";
		if (options.maxPendingBytes !== undefined && Buffer.byteLength(line, "utf8") > options.maxPendingBytes) {
			fail(new Error(`JSONL line exceeded ${options.maxPendingBytes} bytes`));
			return;
		}
		if (line.length > 0) emitLine(line);
	};

	const onEnd = () => {
		flush();
	};

	stream.on("data", onData);
	stream.on("end", onEnd);

	const detach = (() => {
		stream.off("data", onData);
		stream.off("end", onEnd);
	}) as JsonlLineReader;
	detach.flush = flush;
	return detach;
}
