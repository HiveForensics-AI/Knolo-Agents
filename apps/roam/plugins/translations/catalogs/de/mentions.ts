// German catalog for knolo.mentions.

import type { MessagesOf, Translation } from "@knolo/roam/v1";
import type { messages } from "@knolo/roam/v1/mentions";

export const catalog = {
	namespace: "knolo.mentions",
	locale: "de",
	messages: {
		peopleAndAgents: "Personen und Agenten",
		thingsHere: "Dinge hier",
		thingFrom: (kind: string, place: string) => `${kind} · aus ${place}`,
		partyPerson: "Person",
		partyAgent: "Agent",
		mentionedPerson: (name: string) => `${name} · Person`,
		mentionedAgent: (name: string) => `${name} · Agent`,
		workspaces: "Arbeitsbereiche",
		workspaceMention: "Arbeitsbereich",
	} satisfies Partial<MessagesOf<typeof messages>>,
} satisfies Translation;
