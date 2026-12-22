// Korean catalog for knolo.preferences.

import type { MessagesOf, Translation } from "@knolo/roam/v1";
import type { messages } from "@knolo/roam/v1/preferences";

export const catalog = {
	namespace: "knolo.preferences",
	locale: "ko",
	messages: {
		saveFailed: "환경설정을 저장하지 못했습니다. 다시 시도하세요.",
	} satisfies Partial<MessagesOf<typeof messages>>,
} satisfies Translation;
