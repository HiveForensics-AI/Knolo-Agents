// Traditional Chinese catalog for knolo.docs.

import type { MessagesOf, Translation } from "@knolo/roam/v1";
import type { messages } from "@knolo/roam/v1/docs";

export const catalog = {
	namespace: "knolo.docs",
	locale: "zh-Hant",
	messages: {
		kindTitle: "說明文件",
		toolsNote: "Agent 可以查閱 Knolo Roam 及其外掛程式的說明文件。",
		toolsHidden: "此處已停用：此處及下層的 Agent 不會取得說明文件工具。",
		toolList: "列出說明文件與摘要",
		toolRead: "閱讀說明文件與章節",
	} satisfies MessagesOf<typeof messages>,
} satisfies Translation;
