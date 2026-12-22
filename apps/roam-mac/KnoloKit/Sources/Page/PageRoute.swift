// Where a page of a Knolo is: its route (the path, query and fragment of a page on the Knolo's origin, as the window keeps it
// and loads it again), the address a route has on the Knolo's origin, and Knolo Roam's own path the app signs in at
// (`/_knolo-roam/signed-in`). That page and every other one under Knolo Roam's own prefixes, `/_knolo-roam/` and the old
// `/_p4/` (where Knolo Roam serves every one of its own routes too), belong to the app's own steps, never a
// route. Origins compare as a browser serializes them (Origin.swift: a missing port is the scheme's default).

import Foundation

/// The routes and addresses of a Knolo's pages.
enum PageRoute {
	/// Knolo Roam's page that answers 200 to a valid sign-in as `Bearer`, 401 otherwise (its `SIGNED_IN_PATH`).
	static let signedInPath = "/_knolo-roam/signed-in"

	/// The prefixes of Knolo Roam's own routes: `/_knolo-roam/`, and the old `/_p4/`, where it serves them too.
	static let ownPrefixes = ["/_knolo-roam/", "/_p4/"]

	/// Whether `route` (a path with its query and fragment) is the window's to keep and load again: one of the Knolo's
	/// pages, not one of the app's own steps under Knolo Roam's own prefixes.
	static func isRoute(_ route: String) -> Bool {
		!ownPrefixes.contains { route.hasPrefix($0) }
	}

	/// The route of `url`: its path, query and fragment, none under Knolo Roam's own prefixes.
	static func route(of url: URL) -> String? {
		let path = url.path(percentEncoded: true)
		let route =
			(path.isEmpty ? "/" : path) + (url.query(percentEncoded: true).map { "?" + $0 } ?? "")
			+ (url.fragment(percentEncoded: true).map { "#" + $0 } ?? "")
		return isRoute(route) ? route : nil
	}

	/// `origin` + `route` (a path with its query and fragment, `//notes` a path too); the origin's root when the route
	/// is no path or no address, as the Windows app's.
	///
	/// A path after the serialized origin stays on it: the leading `/` ends the authority, whatever follows.
	static func address(of route: String, on origin: URL) -> URL {
		guard let knolo = Origin(origin) else { return origin }
		guard route.hasPrefix("/"), let address = URL(string: knolo.serialized + route) else {
			return URL(string: knolo.serialized + "/") ?? origin
		}
		return address
	}

	/// The address of the sign-in's document of the Knolo at `origin`: `/_knolo-roam/signed-in` on it.
	static func signInDocument(on origin: URL) -> URL {
		origin.appending(path: signedInPath)
	}

	/// Whether `url` is on `origin`; never before the app connected (no origin).
	static func sameOrigin(_ url: URL, _ origin: URL?) -> Bool {
		guard let origin, let knoloOrigin = Origin(origin) else { return false }
		return Origin(url) == knoloOrigin
	}

	/// Whether `url` is a page of the Knolo at `origin`: on that origin, not one of the app's own steps under Knolo Roam's
	/// own prefixes.
	static func isPage(_ url: URL, of origin: URL) -> Bool {
		sameOrigin(url, origin) && route(of: url) != nil
	}

	/// Whether `url` is `/_knolo-roam/signed-in` on `origin`.
	static func isSignInDocument(_ url: URL, of origin: URL) -> Bool {
		sameOrigin(url, origin) && url.path(percentEncoded: true) == signedInPath
	}
}
