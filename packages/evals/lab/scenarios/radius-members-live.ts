// The same prompt against the real Radius MCP server of ~/.knolo-agent/agent/mcp.json and its signed-in account (read-only
// calls). The check only asks for a plausible member list of the knolo org.

import type { Scenario } from "../scenario.ts";

export default {
	description: "list the members of the knolo Radius org through the real Radius MCP server",
	prompt: "please list all members in the radius knolo org",
	check: (answer) => {
		const emails = new Set(answer.match(/[\w.+-]+@knolo\.com/g) ?? []);
		return emails.size >= 10 || `only ${emails.size} @knolo.example addresses`;
	},
} satisfies Scenario;
