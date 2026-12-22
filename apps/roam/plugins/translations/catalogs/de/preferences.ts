// German catalog for knolo.preferences.

import type { MessagesOf, Translation } from "@knolo/roam/v1";
import type { messages } from "@knolo/roam/v1/preferences";

export const catalog = {
	namespace: "knolo.preferences",
	locale: "de",
	messages: {
		saveFailed: "Deine Präferenz konnte nicht gespeichert werden. Versuche es erneut.",
	} satisfies Partial<MessagesOf<typeof messages>>,
} satisfies Translation;
