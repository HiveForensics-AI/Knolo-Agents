// The source of the Radius account's Knolos: the account the default Knolo is signed in to, asked through the default Knolo's
// command channel (`radius-knolos`, RadiusCommands.swift), as the app holds no Radius token. Its title is the account's
// organization's name ("Radius" while it has none). It lists the account's own Knolos in Radius's order, each named by
// its gateway, organization and server id (`Knolo.ID.radius`): online running, offline stopped (Radius drops a Knolo after
// 30 days offline, the app keeps no time of its own), unknown unknown; an online Knolo whose page speaks no host bridge
// (a p2 Knolo) listed but not showable; each reached through Radius by the Knolo asked (`Knolo.Route.radius`,
// RadiusConnection.swift). An own one a Knolo of This Mac registered as is that Knolo, This Mac's (KnoloDirectory.swift). The
// Knolos other people share with the account follow, in any organization: each named by its organization too (Radius
// names no owner) and opened there (`shared`), the menus listing them under "Shared with you"; none is This Mac's,
// whatever its server id.
//
// Signed out (or to sign in again), its listing says how the person signs in: the default Knolo signs in in the browser
// (`RadiusSignIn`, RadiusCommands.swift). Radius not offering Knolo to the account is a listing of its own, and so is a
// default Knolo without the Radius commands (an older Knolo: `unknown`); the menus leave both out. While the default Knolo does
// not run, starts or does not answer, the listing keeps what it had: loading before its first answer (the app's own
// start ends with a refresh), else failed with its Knolos before; any other failure fails it the same way. Each is logged.

import Foundation
import OSLog

/// The Knolos of the default Knolo's Radius account.
@MainActor
@Observable
final class RadiusSource: KnoloSource {
	/// The account's organization's name; "Radius" while there is none.
	var title: String { organization ?? String(localized: "Radius", bundle: .module) }

	private(set) var listing = KnoloListing.loading
	/// The name of the organization of the Knolos listed, while it has one.
	private var organization: String?

	/// The default Knolo's command channel.
	@ObservationIgnored private let channel: CommandChannel

	/// The Knolos of the Radius account of the default Knolo, whose command channel is `channel`.
	init(defaultKnolo channel: CommandChannel) {
		self.channel = channel
	}

	/// The Radius account's Knolos.
	func lists(_ id: Knolo.ID) -> Bool {
		if case .radius = id { true } else { false }
	}

	func refresh() async {
		do {
			switch try await channel.radiusKnolos() {
			case .signedOut:
				organization = nil
				listing = .signedOut(signIn: RadiusSignIn(channel: channel))
				Logger.radius.info("Radius: signed out")
			case .notEnabled:
				organization = nil
				listing = .notEnabled
				Logger.radius.info("Radius: Knolo not offered to the account")
			case .knolos(let account, let listed):
				organization = account.organizationName.isEmpty ? nil : account.organizationName
				listing = .loaded(listed.map { Self.knolo($0, of: account, via: channel.dataDirectory) })
				Logger.radius.info("Radius: \(listed.count, privacy: .public) Knolos listed")
			}
		} catch CommandChannelError.unknownCommand(let name) {
			organization = nil
			listing = .unavailable
			Logger.radius.info("Radius: the default Knolo has no \(name, privacy: .public): an older version of Knolo Roam")
		} catch {
			let why = String(describing: error)
			Logger.radius.error("Radius: radius-knolos failed: \(why, privacy: .public)")
			if case .loading = listing, Self.isNotRunning(error) { return }
			listing = .failed(why: why, listing.knolos)
		}
	}

	/// Whether `error` says the default Knolo does not run, starts or does not answer.
	private static func isNotRunning(_ error: any Error) -> Bool {
		switch error as? CommandChannelError {
		case .noKnolo, .starting, .silent: true
		case .notOwners, .unknownCommand, .unexpected, nil: false
		}
	}

	/// The Knolo `listed` of `account`, opened by the Knolo in the data directory `via` (the one asked), in its organization:
	/// named as it reported, else by its server id, a shared one with its organization's name after it; not showable
	/// while online without the host bridge.
	private static func knolo(_ listed: RadiusKnolos.Listed, of account: RadiusAccount, via: URL) -> Knolo {
		let organization = listed.whose.organization(own: account.organization)
		let id = Knolo.ID.radius(gateway: account.gateway, organization: organization, server: listed.server)
		let reported = listed.name ?? id.name
		let (name, shared) =
			switch listed.whose {
			case .own: (reported, false)
			case .shared(_, let organizationName):
				(String(localized: "\(reported) · \(organizationName)", bundle: .module), true)
			}
		let route = Knolo.Route.radius(
			gateway: account.gateway, organization: organization, server: listed.server, via: via)
		return Knolo(
			id: id, name: name, state: listed.state, routes: [route],
			showable: listed.state != .running || listed.hostBridge, shared: shared)
	}
}
