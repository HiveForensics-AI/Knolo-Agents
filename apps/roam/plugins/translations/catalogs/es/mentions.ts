// Spanish catalog for knolo.mentions.

import type { MessagesOf, Translation } from "@knolo/roam/v1";
import type { messages } from "@knolo/roam/v1/mentions";

export const catalog = {
	namespace: "knolo.mentions",
	locale: "es",
	messages: {
		peopleAndAgents: "Personas y agentes",
		thingsHere: "Elementos de aquí",
		thingFrom: (kind: string, place: string) => `${kind} · de ${place}`,
		partyPerson: "persona",
		partyAgent: "agente",
		mentionedPerson: (name: string) => `${name} · persona`,
		mentionedAgent: (name: string) => `${name} · agente`,
		workspaces: "Espacios de trabajo",
		workspaceMention: "espacio de trabajo",
	} satisfies Partial<MessagesOf<typeof messages>>,
} satisfies Translation;
