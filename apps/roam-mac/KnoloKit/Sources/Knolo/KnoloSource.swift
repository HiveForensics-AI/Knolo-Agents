// A source of Knolos: one place the app learns of Knolos from, with a title the menus show over its section, its listing,
// which Knolos it lists (an answer without one says it is not there) and a refresh. This Mac's Knolos are one
// (ThisMacSource.swift), the Radius account's another (RadiusSource.swift); Knolos added by a link come as others. The
// app's directory (KnoloDirectory.swift) holds the sources in order, merges their Knolos and decides when each refreshes, one
// run at a time.
//
// A source's listing is one value: it is loading, loaded its Knolos, failed with the Knolos it had before, or, for a source
// of an account, signed out (with how the person signs in), not offered to the account or unavailable where it asks,
// so its state and its Knolos never disagree.

import Observation

/// What a source lists.
enum KnoloListing: Hashable, Sendable {
	/// Its first refresh has not answered yet.
	case loading
	/// Its last refresh answered with these Knolos, in the order it shows them.
	case loaded([Knolo])
	/// Its last refresh failed, for the reason `why` (for the log, not the person); the Knolos are the last it had.
	case failed(why: String, [Knolo])
	/// Its account is signed out: it lists nothing until the person signs in through `signIn`.
	case signedOut(signIn: RadiusSignIn)
	/// Its account is not offered Knolos: it lists nothing, and the menus leave it out.
	case notEnabled
	/// It cannot list here (the default Knolo has no Radius commands: an older Knolo Roam): it lists nothing, and the menus
	/// leave it out.
	case unavailable

	/// Its Knolos, as it last knew them: none while loading, signed out, not enabled or unavailable.
	var knolos: [Knolo] {
		switch self {
		case .loading, .signedOut, .notEnabled, .unavailable: []
		case .loaded(let knolos), .failed(_, let knolos): knolos
		}
	}
}

/// A source of Knolos.
@MainActor
protocol KnoloSource: AnyObject, Observable {
	/// Its title, as the menus show it over its section.
	var title: String { get }
	/// What it lists.
	var listing: KnoloListing { get }
	/// Whether `id` is of the Knolos it lists: an answer without it says the Knolo is not there (WindowCover.swift).
	func lists(_ id: Knolo.ID) -> Bool
	/// Asks for its Knolos anew; returns once its listing says the answer. The directory never runs two at once.
	func refresh() async
}

extension KnoloSource {
	/// The source as an object: which one it is, among the directory's.
	var identity: ObjectIdentifier { ObjectIdentifier(self) }
}
