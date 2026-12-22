// The sessions view on Knolo: the sessions right in it, newest first, a page at a time, each a link to it with its
// status mark, bold while unread for the reader.

import type { SelectionRow } from "@knolo/roam/v1";
import { ErrorLine, useAction, useLinks, useMessages, useSelection, type WorkspaceViewProps } from "@knolo/roam/v1/web";
import { markOf, reasonOf, SessionMark } from "@knolo/roam/v1/web/sessions";
import { Button, ButtonLink, Stack } from "@knolo/ui";
import { memo } from "react";
import { TeamSessions } from "./contract.ts";
import { messages } from "./messages.ts";
import styles from "./sessions.module.css";
import { Unavailable } from "./unavailable.tsx";

/** The sessions right in `workspace`, each with its marks: the list reads the read mark, it doesn't filter by it. */
export function Sessions({ workspace }: WorkspaceViewProps) {
	const rows = useSelection(TeamSessions, { workspace });
	const links = useLinks();
	const action = useAction();
	const { t } = useMessages(messages);
	if (rows.kind === "loading") return null;
	if (rows.kind === "unavailable") return <Unavailable why={rows.why} />;
	if (rows.kind === "failed") return <ErrorLine text={rows.error} />;
	return (
		<Stack gap="xSmall">
			{rows.rows.map((row) => (
				<SessionRow key={row.row} row={row} href={links.href({ kind: "workspace", workspace: row.row })} />
			))}
			{rows.moreAfter && (
				<Button hierarchy="tertiary" pending={action.pending} onClick={() => action.run((ctx) => rows.more(ctx))}>
					{t("more")}
				</Button>
			)}
			<ErrorLine text={action.error} />
		</Stack>
	);
}

/** One session: a link to it, its mark and name, bold while unread. */
const SessionRow = memo(function SessionRow({ row, href }: { readonly row: SelectionRow; readonly href: string }) {
	const status = markOf(row);
	return (
		<ButtonLink hierarchy="tertiary" className={status === "unread" ? styles.unread : undefined} href={href}>
			<SessionMark reason={reasonOf(row)} status={status} /> {row.name}
		</ButtonLink>
	);
});
