// Japanese catalog for knolo.git.

import type { MessagesOf, Translation } from "@knolo/roam/v1";
import type { messages } from "@knolo/roam/v1/git";

export const catalog = {
	namespace: "knolo.git",
	locale: "ja",
	messages: {
		failed: (words: string) => `Gitの実行に失敗しました：${words}`,
		badRevision: "この範囲は現在リポジトリのリビジョンに含まれていません。再読み込みしてください。",
	} satisfies Partial<MessagesOf<typeof messages>>,
} satisfies Translation;
