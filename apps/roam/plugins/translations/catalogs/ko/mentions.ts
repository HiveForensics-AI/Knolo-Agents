// Korean catalog for knolo.mentions.

import type { MessagesOf, Translation } from "@knolo/roam/v1";
import type { messages } from "@knolo/roam/v1/mentions";

export const catalog = {
	namespace: "knolo.mentions",
	locale: "ko",
	messages: {
		peopleAndAgents: "사용자 및 에이전트",
		thingsHere: "여기 있는 항목",
		thingFrom: (kind: string, place: string) => `${kind} · ${place}에서`,
		partyPerson: "사용자",
		partyAgent: "에이전트",
		mentionedPerson: (name: string) => `${name} · 사용자`,
		mentionedAgent: (name: string) => `${name} · 에이전트`,
		workspaces: "워크스페이스",
		workspaceMention: "워크스페이스",
	} satisfies Partial<MessagesOf<typeof messages>>,
} satisfies Translation;
