// French catalog for knolo.git.

import type { MessagesOf, Translation } from "@knolo/roam/v1";
import type { messages } from "@knolo/roam/v1/git";

export const catalog = {
	namespace: "knolo.git",
	locale: "fr",
	messages: {
		failed: (words: string) => `Échec de Git : ${words}`,
		badRevision: "Cette plage ne fait plus partie des révisions du dépôt : actualisez.",
	} satisfies Partial<MessagesOf<typeof messages>>,
} satisfies Translation;
