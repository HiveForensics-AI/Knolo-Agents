// German catalog for knolo.search.

import { formatNumber, type MessagesOf, type Translation } from "@knolo/roam/v1";
import type { messages } from "@knolo/roam/v1/search";

export const catalog = {
	namespace: "knolo.search",
	locale: "de",
	messages: {
		searchMessages: "Nachrichten suchen…",
		searchMessagesFor: (query: string) => `Nachrichten nach „${query}“ durchsuchen`,
		messagePlaceholder: "Wort oder Wortgruppe eingeben…",
		messageSearchIdle: "Nachrichten in allen Sitzungen suchen",
		messageTooLong: (limit: number) => `Gib höchstens ${formatNumber(limit)} Zeichen ein.`,
		searching: "Wird gesucht…",
		messageSearchEmpty: "Keine passenden Nachrichten.",
		searchMatches: (count: number) => (count === 1 ? "1 Ergebnis" : `${formatNumber(count)} Ergebnisse angezeigt`),
		searchUnavailable: "Die Nachrichtensuche ist nicht verfügbar.",
		searchRetry: "Erneut versuchen",
		sessionName: "Sitzung",
	} satisfies Partial<MessagesOf<typeof messages>>,
} satisfies Translation;
