// A file mention dragged out of the page (`file-drag.ts`): its file's name is the path's last name by the machine's
// rules, a Windows path's too; a folder's mention carries no file.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { WorkspaceId } from "@knolo/roam/v1";
import type { MachineId } from "@knolo/roam/v1/environments";
import { fileDragFile } from "../file-drag.ts";

const MACHINE = "machine-1" as MachineId;
const KNOLO = "knolo" as WorkspaceId;

describe("a dragged file mention", () => {
	it("names its file by the path's last name, on either system; a folder's carries none", () => {
		assert.equal(
			fileDragFile({ machine: MACHINE, path: "/home/anna/notes.md" }, "notes.md", KNOLO)?.name,
			"notes.md",
		);
		assert.equal(fileDragFile({ machine: MACHINE, path: "C:\\Work\\A.md" }, "A.md", KNOLO)?.name, "A.md");
		assert.equal(fileDragFile({ machine: MACHINE, path: "C:\\Work" }, "Work/", KNOLO), undefined);
	});
});
