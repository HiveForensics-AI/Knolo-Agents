// The `KnoloSettings` registry (target §20): plugin settings rows on Knolo's Settings face, for owners. Page-only.

import type { ComposeContext, RegistryTable } from "@knolo/roam/v1";
import type { ComponentType } from "react";
import { collectedByKey } from "./collect.ts";
import { thingsPlugin } from "./plugin.ts";

/**
 * One settings row, a place registry's entry: its group (`this-knolo`, the owners' This Knolo; `things`, after Knolo's things),
 * its name (`<plugin>.<name>`), its place in its group (the chrome's Plugins 10 and Policy 11 in This Knolo; ties in
 * plugin order) and its component, which draws the row.
 */
export type KnoloSetting = {
	readonly slot: "this-knolo" | "things";
	readonly part: string;
	readonly order: number;
	readonly component: ComponentType;
};

/** Every plugin's rows, by `order`, ties in plugin order; a `part` contributed twice is reported, the first kept. */
// 2: entries as an array, each with `slot` and `part` (they were `section`, left out for This Knolo, and `key`).
export const KnoloSettings = thingsPlugin.registry<readonly KnoloSetting[], readonly KnoloSetting[]>("knolo-settings", {
	version: 2,
});

/** Composes `KnoloSettings` (see the registry). */
export function knoloSettingsOf(
	table: RegistryTable<readonly KnoloSetting[]>,
	{ report }: ComposeContext,
): readonly KnoloSetting[] {
	// A stable sort keeps plugin order among ties.
	return Array.from(collectedByKey(table, (row) => row.part, report).values(), ({ value }) => value).sort(
		(a, b) => a.order - b.order,
	);
}
