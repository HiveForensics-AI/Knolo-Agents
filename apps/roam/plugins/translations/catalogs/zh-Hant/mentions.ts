// Traditional Chinese catalog for knolo.mentions.

import type { MessagesOf, Translation } from "@knolo/roam/v1";
import type { messages } from "@knolo/roam/v1/mentions";
import { afterHan } from "./spacing.ts";

export const catalog = {
	namespace: "knolo.mentions",
	locale: "zh-Hant",
	messages: {
		peopleAndAgents: "使用者與 Agent",
		thingsHere: "此處的項目",
		thingFrom: (kind: string, place: string) => `${kind} · 來自${afterHan(place)}`,
		partyPerson: "使用者",
		partyAgent: "Agent",
		mentionedPerson: (name: string) => `${name} · 使用者`,
		mentionedAgent: (name: string) => `${name} · Agent`,
		workspaces: "工作區",
		workspaceMention: "工作區",
	} satisfies Partial<MessagesOf<typeof messages>>,
} satisfies Translation;
