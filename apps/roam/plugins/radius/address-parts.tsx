// The Radius plugin's parts where a link would work only on this device (`PublicAddressParts`), for an owner (remote
// access opens the Knolo to its owner's Radius account): under an invite link, a link opening Global → Radius, where remote
// access is turned on (after a sign-in, when the Knolo has none); in "Sign in another device", while remote access is
// online, the Knolo's page in Radius (`remoteStatus`' `url`, "Open in Radius") to open on the other device and sign in
// with Radius there (a one-time link can't go through the relay, and the Knolo's own origin at the relay signs no one in
// outside Radius's page), else the same link. Nothing for anyone else, or while what they read loads.

import { idOf, KNOLO_WORKSPACE, type WorkspaceId } from "@knolo/roam/v1";
import { RowNote, useLinks, useMe, useMessages, useThing, useThings, useWatch, useWorkspace } from "@knolo/roam/v1/web";
import { QrCode } from "@knolo/roam/v1/web/things";
import { CopyButton, Input, Link, Stack } from "@knolo/ui";
import type { ReactNode } from "react";
import styles from "./address-parts.module.css";
import { RadiusAccount, type RadiusAccountId } from "./contract.ts";
import { messages } from "./messages.ts";
import { SETTINGS } from "./own.ts";

/** Under an invite link that works only on this device: an owner's link to turning remote access on. */
export function RemoteOffer() {
	return <InKnolo>{(at) => <ToSettings at={at} />}</InKnolo>;
}

/**
 * In "Sign in another device" while the Knolo has no host name: for an owner, the Knolo's page in Radius while remote access
 * is online, else the link to turning it on.
 */
export function RemoteDevicePart() {
	return <InKnolo>{(at) => <InRadius at={at} />}</InKnolo>;
}

/** Knolo's Radius thing: where its Settings are, and the thing itself. */
type At = { readonly knolo: WorkspaceId; readonly thing: RadiusAccountId };

/** `children` given Knolo's Radius thing, for an owner once Knolo lists it; nothing before or for anyone else. */
export function InKnolo({ children }: { readonly children: (at: At) => ReactNode }) {
	const me = useMe();
	const owner = me?.kind === "person" && me.owner;
	// Held for an owner only: anyone else holds nothing.
	const hold = useWorkspace(owner ? KNOLO_WORKSPACE : undefined, INFO);
	const knolo = hold.kind === "ready" && hold.held.data.info.present ? hold.held.data.info.workspace : undefined;
	return knolo === undefined ? null : <Listed knolo={knolo}>{children}</Listed>;
}

/** What the parts read of Knolo: its info (its id, once present). */
const INFO = ["info"] as const;

/** `children` given Knolo `knolo`'s Radius thing, once Knolo lists it. */
function Listed({ knolo, children }: { readonly knolo: WorkspaceId; readonly children: (at: At) => ReactNode }) {
	const listed = useThings(knolo, { kind: RadiusAccount });
	const thing =
		listed.kind === "ready"
			? listed.rows.map((row) => idOf(RadiusAccount, row)).find((id) => id !== undefined)
			: undefined;
	return thing === undefined ? null : children({ knolo, thing });
}

/** The Knolo's page in Radius while remote access is online with one, else the link to turning it on. */
function InRadius({ at }: { readonly at: At }) {
	const hold = useThing(RadiusAccount, at.knolo, at.thing, NO_READ);
	const status = useWatch(hold.kind === "ready" ? hold.held.can.manage?.remoteStatus : undefined);
	if (status === undefined) return null;
	return status.status === "online" && status.url !== null ? <RadiusPage url={status.url} /> : <ToSettings at={at} />;
}

/** The part reads the thing's members through Manage alone. */
const NO_READ = [] as const;

/** The Knolo's page in Radius, `url`, to open on the other device: what to do there, the address, Copy, its QR code. */
function RadiusPage({ url }: { readonly url: string }) {
	const { t } = useMessages(messages);
	return (
		<Stack align="start" data-radius-device-address="" gap="small">
			<RowNote>{t("remoteDeviceOpen")}</RowNote>
			<Input aria-label={t("remoteAddressLabel")} className={styles.url} readOnly value={url} />
			<CopyButton data-radius-device-copy="" value={url}>
				{t("copy")}
			</CopyButton>
			<QrCode label={t("remoteAddressQr")} text={url} />
		</Stack>
	);
}

/** The link opening Knolo's Radius thing's Settings, where remote access is turned on. */
function ToSettings({ at }: { readonly at: At }) {
	const { t } = useMessages(messages);
	const links = useLinks();
	return (
		<Link
			data-radius-remote-offer=""
			href={links.href({ kind: "thing", workspace: at.knolo, thing: at.thing }, SETTINGS)}
		>
			{t("turnOnRemote")}
		</Link>
	);
}
