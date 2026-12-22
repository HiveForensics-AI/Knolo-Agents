// Simplified Chinese catalog for knolo.mentions.

import type { MessagesOf, Translation } from "@knolo/roam/v1";
import type { messages } from "@knolo/roam/v1/mentions";
import { afterHan } from "./spacing.ts";

export const catalog = {
	namespace: "knolo.mentions",
	locale: "zh-Hans",
	messages: {
		peopleAndAgents: "用户和 Agent",
		thingsHere: "此处的条目",
		thingFrom: (kind: string, place: string) => `${kind} · 来自${afterHan(place)}`,
		partyPerson: "用户",
		partyAgent: "Agent",
		mentionedPerson: (name: string) => `${name} · 用户`,
		mentionedAgent: (name: string) => `${name} · Agent`,
		workspaces: "工作区",
		workspaceMention: "工作区",
	} satisfies Partial<MessagesOf<typeof messages>>,
} satisfies Translation;
