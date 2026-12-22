// Traditional Chinese catalog for knolo.preferences.

import type { MessagesOf, Translation } from "@knolo/roam/v1";
import type { messages } from "@knolo/roam/v1/preferences";

export const catalog = {
	namespace: "knolo.preferences",
	locale: "zh-Hant",
	messages: {
		saveFailed: "無法儲存您的偏好設定。請再試一次。",
	} satisfies Partial<MessagesOf<typeof messages>>,
} satisfies Translation;
