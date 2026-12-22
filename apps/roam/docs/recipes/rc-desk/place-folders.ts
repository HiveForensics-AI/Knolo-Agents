// The desk's folders source for `knolo.files`' `PlaceFolders`: a desk's folder on the machine asked, live from the store,
// none for a workspace that is no desk (no row: every source is asked for every place).
import type { FacetHost, FolderPath, KnoloRoamPrincipal } from "@knolo/roam/v1";
import { PLACE_FOLDERS_SOURCE } from "@knolo/roam/v1/server/files";
import { deskPlugin } from "./plugin.ts";
import { DeskStore } from "./store.ts";

/** A desk's folders on a machine, for people with Read there. */
export const DeskFolders = deskPlugin.local("place-folders", PLACE_FOLDERS_SOURCE);

/** Serves `DeskFolders` on `host`. */
export function serveDeskFolders(host: FacetHost<KnoloRoamPrincipal>): void {
	host.serve(DeskFolders, ({ workspace, machine }, self) => {
		const store = self.get(DeskStore, {});
		const row = self.liveQuery(store.folders.of, { desk: workspace }, { first: 1 });
		return {
			folders: self.derive([row], ([{ rows }]) => (rows[0]?.machine === machine ? [rows[0].folder] : NONE)),
		};
	});
}

/** No folders: one value. */
const NONE: FolderPath[] = [];
