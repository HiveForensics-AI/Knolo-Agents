// Spanish catalog for knolo.git.

import type { MessagesOf, Translation } from "@knolo/roam/v1";
import type { messages } from "@knolo/roam/v1/git";

export const catalog = {
	namespace: "knolo.git",
	locale: "es",
	messages: {
		failed: (words: string) => `Error de Git: ${words}`,
		badRevision: "Este rango ya no forma parte de las revisiones del repositorio: actualiza.",
	} satisfies Partial<MessagesOf<typeof messages>>,
} satisfies Translation;
