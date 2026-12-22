// Simplified Chinese catalog for knolo.preferences.

import type { MessagesOf, Translation } from "@knolo/roam/v1";
import type { messages } from "@knolo/roam/v1/preferences";

export const catalog = {
	namespace: "knolo.preferences",
	locale: "zh-Hans",
	messages: {
		saveFailed: "无法保存你的偏好设置。请重试。",
	} satisfies Partial<MessagesOf<typeof messages>>,
} satisfies Translation;
