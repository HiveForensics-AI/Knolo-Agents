// A chip in every session's header (`SessionParts`, slot `header`: the coding app shows it after the gear).

import { useMessages } from "@knolo/roam/v1/web";
import type { SessionPartProps } from "@knolo/roam/v1/web/transcript";
import { Text } from "@knolo/ui";
import { messages } from "./messages.ts";

/** The chip for session `session`: the team plugin's mark on it. */
export function SessionChip({ session }: SessionPartProps) {
	const { t } = useMessages(messages);
	return <Text data-team-chip={session}>{t("chip")}</Text>;
}
