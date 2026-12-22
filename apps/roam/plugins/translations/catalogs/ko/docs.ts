// Korean catalog for knolo.docs.

import type { MessagesOf, Translation } from "@knolo/roam/v1";
import type { messages } from "@knolo/roam/v1/docs";

export const catalog = {
	namespace: "knolo.docs",
	locale: "ko",
	messages: {
		kindTitle: "Knolo Roam 문서",
		toolsNote: "에이전트가 Knolo Roam과 플러그인의 문서를 찾아볼 수 있습니다.",
		toolsHidden: "여기서 비활성화됨: 여기와 그 아래의 에이전트에게는 문서 도구가 제공되지 않습니다.",
		toolList: "문서 및 요약 목록 보기",
		toolRead: "문서 및 섹션 읽기",
	} satisfies MessagesOf<typeof messages>,
} satisfies Translation;
