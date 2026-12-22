// The website data store of the Knolo a window shows: each Knolo has its own, persistent (owner, 2026-11-28). The reason
// given then was p3's sign-in cookie: with one store, the local Knolo and a teammate's remote Knolo would each get the
// other's cookie on every request, since a browser shares cookies between the ports of one host. Knolo Roam keeps its
// sign-in in local storage instead, which is the origin's, port included. The decision stands, for two reasons that
// still hold: cookies any page of a Knolo sets are still shared per host, and each Knolo's data (its sign-in, what its page
// keeps) goes with its store when the store is removed. As p2-mac does (`apps/p2-mac/Sources/P2Mac/Brain.swift`,
// `dataStoreID`), the store's identifier is a UUID made of the first 16 bytes of SHA-256 of `knolo-roam:<key>`.
//
// The key is the Knolo's id once the app can read it without opening the Knolo's store (KNOLO-1088, "What the commands need
// underneath", 1: the id in `knolo.json`). Until then it is the Knolo's data directory, by its real path as Knolo Roam knows a
// Knolo (`apps/roam/src/files.ts`), else as given while there is no directory yet; the window's command channel uses the
// same directory, so the store and the Knolo it signs in to never part. A directory moved, or first seen through a link
// before it existed, gets a new store: the app signs in again by itself, and the Knolo's data is untouched, but what the
// page kept in the browser (its local storage: pane layouts) starts empty, and the old store stays on disk. The same
// holds once, when the key becomes the Knolo's id. A Knolo reached through Radius has no data directory here: its key is
// `radius:<gateway>/<organization>/<server id>`, which names it at Radius.

import CryptoKit
import Darwin
import Foundation

/// The Knolo's data directory as the app knows it: its real path, else (no directory yet) the absolute path as given,
/// without a trailing slash and with its `..` kept (a link before it may lead elsewhere).
func knoloDataDirectory(_ dataDirectory: URL) -> URL {
	var path = dataDirectory.absoluteURL.path(percentEncoded: false)
	while path.count > 1, path.hasSuffix("/") { path.removeLast() }
	let real = realpath(path, nil)
	defer { free(real) }
	return URL(filePath: real.map { String(cString: $0) } ?? path, directoryHint: .isDirectory)
}

/// The identifier of the data store of the Knolo in `directory`, as `knoloDataDirectory` gives it (resolved once, by the
/// caller, for the store and the command channel alike): the same for the same directory, in every run.
func knoloDataStoreID(for directory: URL) -> UUID {
	// The path of a directory's URL ends with a slash; the key is the path without it.
	var key = directory.path(percentEncoded: false)
	if key.count > 1, key.hasSuffix("/") { key.removeLast() }
	return knoloDataStoreID(key: key)
}

/// The identifier of the data store of the Knolo of a Radius account at `gateway`, in the organization `organization`,
/// with the Radius server id `server`: the same in every run.
func knoloDataStoreID(gateway: String, organization: String, server: String) -> UUID {
	knoloDataStoreID(key: "radius:\(gateway)/\(organization)/\(server)")
}

/// The identifier of the data store of the Knolo `key` names: the first 16 bytes of SHA-256 of `knolo-roam:<key>`.
private func knoloDataStoreID(key: String) -> UUID {
	let digest = Array(SHA256.hash(data: Data("knolo-roam:\(key)".utf8)))
	return UUID(
		uuid: (
			digest[0], digest[1], digest[2], digest[3], digest[4], digest[5], digest[6], digest[7],
			digest[8], digest[9], digest[10], digest[11], digest[12], digest[13], digest[14], digest[15]
		))
}
