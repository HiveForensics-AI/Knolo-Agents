// Japanese catalog for knolo.mentions.

import type { MessagesOf, Translation } from "@knolo/roam/v1";
import type { messages } from "@knolo/roam/v1/mentions";

export const catalog = {
	namespace: "knolo.mentions",
	locale: "ja",
	messages: {
		peopleAndAgents: "ユーザーとエージェント",
		thingsHere: "この場所のアイテム",
		thingFrom: (kind: string, place: string) => `${kind} · ${place}から`,
		partyPerson: "ユーザー",
		partyAgent: "エージェント",
		mentionedPerson: (name: string) => `${name} · ユーザー`,
		mentionedAgent: (name: string) => `${name} · エージェント`,
		workspaces: "ワークスペース",
		workspaceMention: "ワークスペース",
	} satisfies Partial<MessagesOf<typeof messages>>,
} satisfies Translation;
