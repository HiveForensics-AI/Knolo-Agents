// Japanese catalog for knolo.preferences.

import type { MessagesOf, Translation } from "@knolo/roam/v1";
import type { messages } from "@knolo/roam/v1/preferences";

export const catalog = {
	namespace: "knolo.preferences",
	locale: "ja",
	messages: {
		saveFailed: "環境設定を保存できませんでした。もう一度お試しください。",
	} satisfies Partial<MessagesOf<typeof messages>>,
} satisfies Translation;
