// Japanese catalog for knolo.docs.

import type { MessagesOf, Translation } from "@knolo/roam/v1";
import type { messages } from "@knolo/roam/v1/docs";

export const catalog = {
	namespace: "knolo.docs",
	locale: "ja",
	messages: {
		kindTitle: "ドキュメント",
		toolsNote: "エージェントはKnolo Roamとそのプラグインのドキュメントを参照できます。",
		toolsHidden: "ここでは無効：ここと下位のエージェントにはドキュメントツールが提供されません。",
		toolList: "ドキュメントと概要の一覧",
		toolRead: "ドキュメントとセクションの読み取り",
	} satisfies MessagesOf<typeof messages>,
} satisfies Translation;
