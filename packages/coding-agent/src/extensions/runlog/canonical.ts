const SECRET_KEY =
	/^(authorization|api[-_]?key|access[-_]?token|refresh[-_]?token|id[-_]?token|password|secret|credential|cookie|set-cookie|x-api-key)$/i;

export function isSecretKey(key: string): boolean {
	return SECRET_KEY.test(key);
}

/** Convert a runtime value into a canonical run-log value. */
export function canonicalizeRunLogValue(value: unknown, redactKeys: ReadonlySet<string> = new Set()): unknown {
	return walk(value, redactKeys, new WeakSet<object>());
}

function walk(value: unknown, redactKeys: ReadonlySet<string>, seen: WeakSet<object>): unknown {
	if (value === null || typeof value === "boolean" || typeof value === "string") {
		return value;
	}
	if (typeof value === "number") {
		if (Number.isSafeInteger(value) && !Object.is(value, -0)) return value;
		if (Number.isFinite(value)) return String(value);
		return String(value);
	}
	if (typeof value === "bigint") return value.toString();
	if (typeof value === "undefined") return null;
	if (typeof value === "function" || typeof value === "symbol") return `[${typeof value}]`;
	if (typeof value !== "object") return String(value);
	if (seen.has(value)) return { circular: true };
	seen.add(value);
	try {
		if (value instanceof Uint8Array) {
			return Buffer.from(value).toString("hex");
		}
		if (Array.isArray(value)) {
			return value.map((item) => (item === undefined ? null : walk(item, redactKeys, seen)));
		}
		const proto = Object.getPrototypeOf(value);
		if (proto !== Object.prototype && proto !== null) {
			return walk(JSON.parse(JSON.stringify(value, jsonReplacer)), redactKeys, seen);
		}
		const out: Record<string, unknown> = {};
		for (const key of Object.keys(value)) {
			if (isSecretKey(key) || redactKeys.has(key)) continue;
			const item = (value as Record<string, unknown>)[key];
			if (item === undefined) continue;
			out[key] = walk(item, redactKeys, seen);
		}
		return out;
	} finally {
		seen.delete(value);
	}
}

function jsonReplacer(_key: string, value: unknown): unknown {
	if (typeof value === "bigint") return value.toString();
	if (typeof value === "number" && !Number.isSafeInteger(value)) return String(value);
	return value;
}

export function utf8Bytes(value: unknown): Uint8Array {
	return new TextEncoder().encode(typeof value === "string" ? value : JSON.stringify(value));
}

export function modelParamsFromPayload(payload: unknown, redactKeys: ReadonlySet<string>): Record<string, unknown> {
	const canonical = canonicalizeRunLogValue(payload, redactKeys);
	if (!canonical || typeof canonical !== "object" || Array.isArray(canonical)) {
		return {};
	}
	const source = canonical as Record<string, unknown>;
	const params: Record<string, unknown> = {};
	for (const key of ["temperature", "top_p", "topP", "max_tokens", "maxTokens", "max_output_tokens", "reasoning"]) {
		if (source[key] !== undefined) params[key] = source[key];
	}
	if (typeof source.temperature === "number") params.temperature = String(source.temperature);
	return params;
}
