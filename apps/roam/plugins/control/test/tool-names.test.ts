// The control plugin's agent tools' installed names (`tool-names.ts`): its inventory, under `knolo__control__plugins`.
// A name changing here changes what scripts call: it is the agents' API.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	APPLY_TOOL,
	CHECK_UPDATES_TOOL,
	CONFIG_TOOL,
	CONTROL_TOOLS,
	ERRORS_TOOL,
	INSTALL_TOOL,
	NEW_TOOL,
	REMOVE_TOOL,
	RESTART_TOOL,
	RETRY_TOOL,
	SOURCES_TOOL,
	UPDATE_TOOL,
} from "../tool-names.ts";

describe("the control plugin's tools", () => {
	it("are apply, restart, config, errors, the six plugin source tools and new, under knolo__control__plugins", () => {
		assert.equal(CONTROL_TOOLS, "knolo__control__plugins");
		assert.deepEqual(
			[
				APPLY_TOOL,
				RESTART_TOOL,
				CONFIG_TOOL,
				ERRORS_TOOL,
				SOURCES_TOOL,
				INSTALL_TOOL,
				REMOVE_TOOL,
				UPDATE_TOOL,
				RETRY_TOOL,
				CHECK_UPDATES_TOOL,
				NEW_TOOL,
			],
			[
				"knolo__control__plugins__apply",
				"knolo__control__plugins__restart",
				"knolo__control__plugins__config",
				"knolo__control__plugins__errors",
				"knolo__control__plugins__sources",
				"knolo__control__plugins__install",
				"knolo__control__plugins__remove",
				"knolo__control__plugins__update",
				"knolo__control__plugins__retry",
				"knolo__control__plugins__check_updates",
				"knolo__control__plugins__new",
			],
		);
	});
});
