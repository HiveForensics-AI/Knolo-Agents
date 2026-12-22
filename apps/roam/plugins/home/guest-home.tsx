// The guest Home (`GuestHome`): Home for a person not present at Knolo, a guest of places below it (a session or project
// shared with them) or signed in with no role anywhere. Everything the first run and the returning Home draw is about
// running the Knolo (Global's things, model providers, Session defaults, Radius), none of which such a reader may read; so
// they get the greeting and the page's apps (the chrome's `AppTiles`: every listed app, each opening at Knolo, where its
// app finds the reader's places: the coding app's rail shows the path down to them). With no role anywhere, a line says
// nothing is shared with them instead.

import { useMessages } from "@knolo/roam/v1/web";
import { AppTiles } from "@knolo/roam/v1/web/chrome";
import { Text } from "@knolo/ui";
import { Greeting } from "./greeting.tsx";
import styles from "./guest-home.module.css";
import { messages } from "./messages.ts";

/** Whether the guest has a role somewhere below Knolo (`places`: Knolo held inert) or nowhere (`none`: Knolo refused). */
export type GuestReach = "places" | "none";

/** The guest Home (see the file's head). */
export function GuestHome({ reach }: { readonly reach: GuestReach }) {
	const { t } = useMessages(messages);
	return (
		<div className={styles.guest} data-home-app="" data-home-guest={reach}>
			<Greeting />
			{reach === "places" ? (
				<div className={styles.apps}>
					<Text className={styles.lead} render={<p />}>
						{t("guestLead")}
					</Text>
					<AppTiles />
				</div>
			) : (
				<Text className={styles.lead} render={<p />}>
					{t("guestNothing")}
				</Text>
			)}
		</div>
	);
}
