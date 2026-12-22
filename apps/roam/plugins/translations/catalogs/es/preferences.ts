// Spanish catalog for knolo.preferences.

import type { MessagesOf, Translation } from "@knolo/roam/v1";
import type { messages } from "@knolo/roam/v1/preferences";

export const catalog = {
	namespace: "knolo.preferences",
	locale: "es",
	messages: {
		saveFailed: "No se pudo guardar tu preferencia. Vuelve a intentarlo.",
	} satisfies Partial<MessagesOf<typeof messages>>,
} satisfies Translation;
