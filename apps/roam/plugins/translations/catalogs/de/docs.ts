// German catalog for knolo.docs.

import type { MessagesOf, Translation } from "@knolo/roam/v1";
import type { messages } from "@knolo/roam/v1/docs";

export const catalog = {
	namespace: "knolo.docs",
	locale: "de",
	messages: {
		kindTitle: "Dokumentation",
		toolsNote: "Agenten können die Dokumentation zu Knolo Roam und seinen Plugins nachschlagen.",
		toolsHidden: "Hier deaktiviert: Agenten hier und darunter erhalten keine Dokumentationswerkzeuge.",
		toolList: "Dokumentation und Zusammenfassungen auflisten",
		toolRead: "Dokumentation und Abschnitte lesen",
	} satisfies MessagesOf<typeof messages>,
} satisfies Translation;
