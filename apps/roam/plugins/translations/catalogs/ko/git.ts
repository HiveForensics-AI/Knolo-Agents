// Korean catalog for knolo.git.

import type { MessagesOf, Translation } from "@knolo/roam/v1";
import type { messages } from "@knolo/roam/v1/git";

export const catalog = {
	namespace: "knolo.git",
	locale: "ko",
	messages: {
		failed: (words: string) => `Git 실패: ${words}`,
		badRevision: "이 범위는 이제 저장소의 리비전에 속하지 않습니다. 새로 고침하세요.",
	} satisfies Partial<MessagesOf<typeof messages>>,
} satisfies Translation;
