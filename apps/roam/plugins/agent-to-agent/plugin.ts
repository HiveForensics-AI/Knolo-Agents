// The maker of the agent to agent plugin's names (target §2, "Names"): each is `knolo.agent-to-agent.<short>`.
// A module of its own that imports nothing of the plugin's, so every file declaring a name imports it without a cycle.

import { plugin } from "@knolo/roam/v1";

/** The maker of the plugin's names. */
export const agentToAgentPlugin = plugin("knolo.agent-to-agent");
