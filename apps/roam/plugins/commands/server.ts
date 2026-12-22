// The commands plugin on the server: the person's keys (the preference `knolo.commands.keys`), and the Knolo's and the device
// policy's `keybindings.json`, declared to the config reader (`own.server.ts`) and served (`knolo-keys-server.ts`).

import { defineFacet } from "@knolo/roam/v1";
import { ConfigFiles } from "@knolo/roam/v1/server";
import { Preferences } from "@knolo/roam/v1/server/preferences";
import { serveKnoloKeys } from "./knolo-keys-server.ts";
import { KeybindingsFile } from "./own.server.ts";
import { Keys } from "./own.ts";

export default defineFacet((host, self) => {
	self.contribute(Preferences, [Keys]);
	self.contribute(ConfigFiles, [KeybindingsFile]);
	serveKnoloKeys(host);
});
