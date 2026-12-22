import { describe, expect, it, vi } from "vitest";
import {
	buildContextEntries,
	buildSessionContext,
	buildSessionProjection,
	type FileEntry,
	type SessionEntry,
	SessionManager,
	type SessionMessageEntry,
} from "../src/core/session-manager.ts";

function userEntry(id: string, parentId: string | null, text: string): SessionMessageEntry {
	return {
		type: "message",
		id,
		parentId,
		timestamp: "2026-01-01T00:00:00Z",
		message: { role: "user", content: text, timestamp: 1 },
	};
}

function linearChain(count: number): SessionMessageEntry[] {
	const entries: SessionMessageEntry[] = [];
	let parentId: string | null = null;
	for (let i = 0; i < count; i++) {
		const id = `e${i}`;
		entries.push(userEntry(id, parentId, `m${i}`));
		parentId = id;
	}
	return entries;
}

class CountingMap extends Map<string, SessionEntry> {
	gets = 0;
	override get(key: string): SessionEntry | undefined {
		this.gets++;
		return super.get(key);
	}
}

function indexOf(entries: SessionEntry[]): CountingMap {
	const index = new CountingMap();
	for (const entry of entries) index.set(entry.id, entry);
	index.gets = 0;
	return index;
}

describe("session projection performance", () => {
	it.each([100, 1_000, 10_000])("reads each active-path entry once for a %i-entry chain", (count) => {
		const entries = linearChain(count);
		const byId = indexOf(entries);
		const leafId = entries[entries.length - 1]!.id;
		const projection = buildSessionProjection(entries, leafId, byId);
		expect(byId.gets).toBe(count);
		expect(projection.messages).toHaveLength(count);
		expect(buildContextEntries(entries, leafId, byId)).toHaveLength(count);
		expect(buildSessionContext(entries, leafId, byId).messages).toEqual(projection.messages);
	});

	it("keeps explicit null leaves empty and unknown leaves on the last entry", () => {
		const entries = linearChain(3);
		expect(buildSessionProjection(entries, null).messages).toEqual([]);
		expect(buildSessionProjection(entries, "missing").messages).toHaveLength(3);
		expect(buildSessionProjection(entries).messages).toHaveLength(3);
	});

	it("reports cyclic parent chains instead of looping", () => {
		const a = userEntry("a", "b", "a");
		const b = userEntry("b", "a", "b");
		expect(() => buildSessionProjection([a, b], "a")).toThrow(/Cyclic session parent chain/);
	});

	it("projects a manager session without scanning unrelated entries", () => {
		const header: FileEntry = {
			type: "session",
			version: 3,
			id: "sess",
			timestamp: "2026-01-01T00:00:00Z",
			cwd: "/project",
		};
		const unrelated: SessionEntry[] = [];
		for (let i = 0; i < 99_900; i++) {
			unrelated.push(userEntry(`u${i}`, i === 0 ? null : `u${i - 1}`, `u${i}`));
		}
		const active = linearChain(100);
		const session = SessionManager.inMemory("/project", undefined, [header, ...unrelated, ...active]);
		session.branch(active[active.length - 1]!.id);

		const getEntries = vi.spyOn(session, "getEntries");
		const projection = session.buildSessionProjection();
		expect(getEntries).not.toHaveBeenCalled();
		expect(projection.messages).toHaveLength(100);
		expect(session.buildContextEntries()).toHaveLength(100);

		session.resetLeaf();
		expect(session.buildSessionProjection().messages).toEqual([]);
		expect(session.getBranch()).toEqual([]);
	});
});
