// The version control plugin on a session's worker: the agents' review tools in the namespace `knolo__vcs__tools`, given through
// the review tools thing in effect, each while its switch is on (`switchedTools`), with the kind's own make, config and
// switch. A comment is placed where the calling conversation works, read from the open harness at the call.

import { contribute, defineFacet } from "@knolo/roam/v1";
import { conversationKey } from "@knolo/roam/v1/harness";
import { WorkerRuntime } from "@knolo/roam/v1/worker";
import { SessionHarness, switchedTools, switchesTools } from "@knolo/roam/v1/worker/harness";
import { REVIEW_SWITCHES, ReviewToolsKind } from "./contract.ts";
import { vcsPlugin } from "./plugin.ts";
import { reviewTools } from "./tools.ts";

export default defineFacet((host, self) => {
	switchesTools(self, ReviewToolsKind, {
		description:
			"Review comments on the diff people see in the Changes pane: read theirs, leave your own on lines of files, " +
			"reply and resolve. Their comments reach you as a <review-comments> message.",
		names: REVIEW_SWITCHES,
		seed: "Review tools",
	});
	// The tools read registries (the session, the open harness): a facet's setup only contributes, so they come from a
	// host-lifetime object of its own.
	contribute(host, vcsPlugin.id("agent"), (self) => {
		const session = self.registry(WorkerRuntime).value.session;
		const harness = self.registry(SessionHarness);
		switchedTools(
			self,
			ReviewToolsKind,
			reviewTools(session, async (conversation, context) =>
				harness.value?.location(conversationKey(conversation), context),
			),
		);
	});
});
