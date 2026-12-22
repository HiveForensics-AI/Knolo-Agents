// The words around Knolo UI's `Message` that every message row shows alike.

import { useMessages } from "@knolo/roam/v1/web";
import { useMemo } from "react";
import { messages } from "./messages.ts";

/**
 * `you` names the reader's own message (`Message.Root`'s `aria-label`: it has no sender line to name it), `role` is a
 * message's `aria-roledescription`, `showMore` and `showLess` are `Message.Text`'s labels, `queued(mode)` is the note
 * below a run of queued messages, `chat` the note below a chat message (said to the people here, chat mode).
 */
type MessageLabels = {
	readonly you: string;
	readonly role: string;
	readonly showMore: string;
	readonly showLess: string;
	readonly queued: (mode: "steer" | "followUp") => string;
	readonly chat: string;
};

/** The words for Knolo UI's `Message` and the queued messages' note, in the reader's language. */
export function useMessageLabels(): MessageLabels {
	const { t } = useMessages(messages);
	return useMemo(
		() => ({
			you: t("you"),
			role: t("messageRole"),
			showMore: t("showMore"),
			showLess: t("showLess"),
			queued: (mode) => (mode === "steer" ? t("queuedSteer") : t("queuedFollowUp")),
			chat: t("chatMessage"),
		}),
		[t],
	);
}
