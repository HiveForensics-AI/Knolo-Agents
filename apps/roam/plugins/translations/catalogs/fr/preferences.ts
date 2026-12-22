// French catalog for knolo.preferences.

import type { MessagesOf, Translation } from "@knolo/roam/v1";
import type { messages } from "@knolo/roam/v1/preferences";

export const catalog = {
	namespace: "knolo.preferences",
	locale: "fr",
	messages: {
		saveFailed: "Impossible d’enregistrer votre préférence. Réessayez.",
	} satisfies Partial<MessagesOf<typeof messages>>,
} satisfies Translation;
