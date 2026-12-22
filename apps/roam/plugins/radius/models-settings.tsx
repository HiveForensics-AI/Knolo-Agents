// Radius's models in Knolo on their Settings face: the status line under the name and the Settings part: its models,
// when the gateway's list was last fetched with Refresh models for Manage (`ModelsRefreshedRow`; neither without a usable
// sign-in: `modelsRefreshedAt` is `none` then), and its prompt cache settings.
// The provider has no sign-in of its own: an owner signs the Knolo in under Global → Radius. Everyone let in on the
// provider sees the same, except for Manage actions and the link to the account (requires access).

import { KNOLO_WORKSPACE, type WorkspaceId } from "@knolo/roam/v1";
import {
	ErrorLine,
	RowList,
	type ThingSettingsProps,
	useAction,
	useLinks,
	useMessages,
	useThings,
	useWorkspace,
	ValueRow,
} from "@knolo/roam/v1/web";
import { ModelsRefreshedRow, ModelsRow, PromptCacheSettings } from "@knolo/roam/v1/web/providers";
import { Stack, Text } from "@knolo/ui";
import { RadiusAccount, type RadiusModels } from "./contract.ts";
import { messages } from "./messages.ts";
import { SETTINGS } from "./own.ts";
import { ProblemNotice } from "./problem-notice.tsx";
import styles from "./settings.module.css";

/** What the status line reads: the provider's `info`, plain (never drawn again for a model). */
export const STATUS_READ = ["info"] as const;

/** What the Settings part reads: also its models, when they were refreshed and its prompt cache settings. */
export const SETTINGS_READ = ["info", "models", "modelsRefreshedAt", "promptCache"] as const;

/** The status line: see the file's head. */
export function RadiusModelsStatus({ held }: ThingSettingsProps<typeof RadiusModels, typeof STATUS_READ>) {
	const { t } = useMessages(messages);
	const { status } = held.data.info;
	return (
		<Text data-radius-models-status={status}>
			<span className={styles.dot} data-ok={status === "signedIn" ? "" : undefined} />
			{t(status === "signedIn" ? "modelsSignedIn" : "modelsSignedOut")}
		</Text>
	);
}

/** The Settings part: see the file's head. */
export function RadiusModelsSettings({
	thing,
	held,
	readOnly,
}: ThingSettingsProps<typeof RadiusModels, typeof SETTINGS_READ>) {
	const { info, models, modelsRefreshedAt: refreshed, promptCache } = held.data;
	const refresh = readOnly ? undefined : held.can.manage?.refreshModels;
	const refreshing = useAction(held.can.manage);
	return (
		<Stack align="stretch" gap="small">
			<RowList data={{ "data-radius-models-settings": "" }}>
				<ModelsRow models={models.rows} providerName={info.providerName} />
				<ModelsRefreshedRow
					refresh={
						refresh === undefined
							? undefined
							: { run: () => void refreshing.run((ctx) => refresh({}, ctx)), pending: refreshing.pending }
					}
					refreshedAt={refreshed}
				/>
				<GlobalRadius />
			</RowList>
			<ErrorLine text={refreshing.error} />
			{info.catalog.kind === "failed" ? <ProblemNotice problem={info.catalog} /> : null}
			<PromptCacheSettings
				promptCache={promptCache}
				provider={thing}
				set={readOnly ? undefined : held.can.manage?.setPromptCache}
			/>
		</Stack>
	);
}

/** Global → Radius's row, for a reader present in Global (the provider may be shared where they aren't). */
function GlobalRadius() {
	const hold = useWorkspace(KNOLO_WORKSPACE, ["info"]);
	const info = hold.kind === "ready" ? hold.held.data.info : undefined;
	return info?.present === true ? <OpenRadius knolo={info.workspace} /> : null;
}

/** The row opening the Radius thing's Settings: listed only to readers let in on it. */
function OpenRadius({ knolo }: { readonly knolo: WorkspaceId }) {
	const { t } = useMessages(messages);
	const links = useLinks();
	const accounts = useThings(knolo, { kind: RadiusAccount });
	const account = accounts.kind === "ready" ? accounts.rows[0] : undefined;
	return account === undefined ? null : (
		<ValueRow
			data={{ "data-radius-open-account": "" }}
			label={t("openSettings")}
			href={links.href({ kind: "thing", workspace: knolo, thing: account.thing }, SETTINGS)}
		/>
	);
}
