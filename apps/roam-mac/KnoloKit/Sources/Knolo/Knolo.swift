// A Knolo as the app knows it: one per Knolo, whatever lists it. Sources list Knolos (KnoloSource.swift), the app's directory
// merges them by their identity (KnoloDirectory.swift); the windows and menus read Knolos, never where they come from. A Knolo's
// identity is what a window keeps across launches (its restored value, KnoloWindow.swift); its state is its source's last
// word on it; its routes say how a window reaches it, best first.
//
// This Mac's Knolos are named by Knolo Roam's names (`knolo-roam --knolo <name>`; the default Knolo is `default`), their data
// directories in the Knolos folder (`packages/env/docs/paths.md`). A Knolo's name is Knolo Roam's rule wherever the app reads
// one (`knolo-roam list`'s answer) or uses one (the command a cover offers to copy): it holds nothing a shell reads. A Knolo
// of the Radius account the default Knolo is signed in to (RadiusSource.swift) is named by where Radius keeps it: its
// gateway, its organization and its Radius server id. A Knolo of this Mac that registered with Radius says its server id
// (`radiusServer`), so the directory makes one Knolo of it and the account's own Knolo of that id, this Mac's; while it runs,
// it is named by the name an owner gave it at Radius, if any (ThisMacSource.swift).

import Foundation

/// A Knolo as the app knows it: one per Knolo, whatever source lists it.
public struct Knolo: Identifiable, Hashable, Sendable {
	/// A Knolo's identity across launches.
	///
	/// A stored format (each window's restored value, SwiftUI's state restoration keeps it): a case or a field renamed
	/// is a window that no longer finds its Knolo.
	public enum ID: Hashable, Codable, Sendable {
		/// A Knolo of this Mac, by its name (`knolo-roam --knolo <name>`; the default Knolo is `default`).
		case local(name: String)
		/// A Knolo of a Radius account: its gateway (an address), its organization's id and its Radius server id.
		case radius(gateway: String, organization: String, server: String)
	}

	/// A Knolo's state, as its source last saw it.
	enum State: Hashable, Sendable {
		/// Its server runs.
		case running
		/// Its server is starting, or its supervisor is between two starts.
		case starting
		/// Nothing runs it.
		case stopped
		/// Something holds its socket and does not answer: its server, or its supervisor.
		case notAnswering
		/// Not known: not listed yet, or its source could not ask it.
		case unknown

		/// Whether something runs the Knolo, its server or its supervisor: the menu bar item's switch shows it on.
		var isOn: Bool {
			switch self {
			case .running, .starting, .notAnswering: true
			case .stopped, .unknown: false
			}
		}
	}

	/// How a window reaches a Knolo.
	enum Route: Hashable, Sendable {
		/// The command channel in its data directory (CommandChannel.swift); its website data store is keyed by that
		/// directory (KnoloDataStore.swift).
		case socket(dataDirectory: URL)
		/// Through Radius (RadiusConnection.swift): its gateway, its organization's id and its Radius server id, opened
		/// by the Knolo in the data directory `via`, the one signed in to the account (the default Knolo).
		case radius(gateway: String, organization: String, server: String, via: URL)
	}

	/// Its identity.
	public let id: ID
	/// Its name, as the app shows it: for a Knolo of this Mac, its local name, or the name an owner gave it at Radius.
	let name: String
	/// Its state, as its source last saw it.
	let state: State
	/// How a window reaches it, best first.
	let routes: [Route]
	/// The Radius server id it registered as, if its source knows one: a Knolo of this Mac linked for remote access.
	var radiusServer: String? = nil
	/// Whether the app can show its page: not a Knolo whose page speaks no host bridge (a p2 Knolo listed by Radius).
	var showable = true
	/// Whether another person shares it with the Radius account: the menus list it under "Shared with you".
	var shared = false
}

extension Knolo {
	/// The default Knolo's name, as Knolo Roam names it.
	static let defaultName = "default"

	/// Whether Knolo Roam takes `name` as a Knolo's name (`apps/roam/src/files.ts`, `isKnoloName`): a lower case letter or a
	/// digit, then up to 31 of them, `-` or `_`.
	static func isKnoloName(_ name: String) -> Bool {
		let scalars = Array(name.unicodeScalars)
		guard let first = scalars.first, (1...32).contains(scalars.count), isLetterOrDigit(first) else { return false }
		return scalars.dropFirst().allSatisfy { isLetterOrDigit($0) || $0 == "-" || $0 == "_" }
	}

	/// Whether `scalar` is a lower case ASCII letter or a digit.
	private static func isLetterOrDigit(_ scalar: Unicode.Scalar) -> Bool {
		("a"..."z").contains(scalar) || ("0"..."9").contains(scalar)
	}

	/// The folder of the data directories of a Mac's Knolos, each named as its Knolo, for the home folder `home`:
	/// `<home>/Library/Application Support/Knolo/knolos` (`packages/env/docs/paths.md`).
	///
	/// No variable moves it, as none moves Knolo Roam's on macOS: the app started from Finder sees no shell's, and must
	/// find the Knolo `knolo-roam` in Terminal runs.
	static func knolosFolder(home: URL) -> URL {
		home.appending(path: "Library/Application Support/Knolo/knolos", directoryHint: .isDirectory)
	}

	/// The data directory Knolo Roam keeps the Knolo `name` in, for the home folder `home`: in its Knolos folder.
	static func dataDirectory(of name: String, home: URL) -> URL {
		knolosFolder(home: home).appending(path: name, directoryHint: .isDirectory)
	}
}

extension Knolo.ID {
	/// The default Knolo: the one the app starts, and a new window's.
	public static let defaultKnolo = Knolo.ID.local(name: Knolo.defaultName)

	/// Its name where no source names it: a window restored before the list knows its Knolo, a Radius Knolo that reported
	/// no name.
	///
	/// A Radius Knolo's is the first group of its server id's digits.
	var name: String {
		switch self {
		case .local(let name): name
		case .radius(_, _, let server): String(server.prefix { $0 != "-" })
		}
	}

	/// How a window reaches it where no source says: a Knolo of this Mac in its data directory in the Knolos folder of the
	/// home folder `home` (the app's), as Knolo Roam keeps it; a Radius Knolo through Radius, opened by the default Knolo there
	/// in its organization, as the account's own or shared with it as the account lists it (RadiusConnection.swift).
	func presumedRoute(home: URL = .homeDirectory) -> Knolo.Route {
		switch self {
		case .local(let name):
			.socket(dataDirectory: Knolo.dataDirectory(of: name, home: home))
		case .radius(let gateway, let organization, let server):
			.radius(
				gateway: gateway, organization: organization, server: server,
				via: Knolo.dataDirectory(of: Knolo.defaultName, home: home))
		}
	}

	/// The command that starts it in Terminal: `knolo-roam` for the default Knolo, else `knolo-roam --knolo <name>`; none for a
	/// name Knolo Roam does not take (a value restored from another version, say), which Knolo Roam would refuse, and none
	/// for a Radius Knolo, which runs elsewhere.
	///
	/// A name Knolo Roam takes needs no quoting: it holds nothing the shell reads.
	var command: String? {
		switch self {
		case .local(Knolo.defaultName): "knolo-roam"
		case .local(let name) where Knolo.isKnoloName(name): "knolo-roam --knolo \(name)"
		case .local, .radius: nil
		}
	}
}
