// The current Knolo's shared Start app setting, offered in Preferences to its owners.

import { DefaultApp, type ViewId } from "@knolo/roam/v1";
import {
	Apps,
	ErrorLine,
	RowHeading,
	RowList,
	useHeld,
	useMe,
	useMessages,
	useMessageText,
	useRegistry,
} from "@knolo/roam/v1/web";
import { PreferenceChoice } from "@knolo/roam/v1/web/preferences";
import styles from "./me-sections.module.css";
import { messages } from "./messages.ts";

/** The current Knolo's Start app row, only while the person has its live set tick. */
export function StartAppPreference() {
	const me = useMe();
	const hold = useHeld(DefaultApp, me?.kind === "person" && me.owner ? {} : undefined, APP);
	const apps = useRegistry(Apps);
	const { t } = useMessages(messages);
	const text = useMessageText();
	if (hold.kind === "failed") return <ErrorLine text={hold.error} />;
	if (hold.kind !== "ready") return null;
	const current = hold.held.data.app;
	const setter = hold.held.can.set;
	if (setter === undefined) return null;
	const options = [...(apps?.byId.values() ?? [])]
		.filter(({ value }) => value.listed)
		.map(({ value }) => ({ value: value.id, label: text(value.title) }));
	return (
		<section className={styles.group}>
			<RowHeading>{t("thisKnolo")}</RowHeading>
			<RowList>
				<PreferenceChoice<ViewId>
					data={{ "data-start-app": "" }}
					description={t("startAppLine")}
					label={t("startApp")}
					onPick={async (app, ctx) => {
						await setter.setApp({ app }, ctx);
					}}
					options={options}
					placeholder={t("chooseStartApp")}
					value={options.find(({ value }) => value === current)?.value ?? null}
				/>
			</RowList>
		</section>
	);
}

/** The setting's single value on the current Knolo. */
const APP = ["app"] as const;
