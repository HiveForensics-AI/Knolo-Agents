// How a window reaches a Knolo of the Radius account (KnoloConnection.swift; RadiusSource.swift lists them): through the Knolo
// signed in to the account (the default Knolo), as the app holds no Radius token. The window's table stays the one it
// runs for a Knolo of this Mac (WindowState.swift, shared with the Windows app):
//
// - `origin()` (the effect `ask`): first the account's Knolos (`radius-knolos`, RadiusCommands.swift): Radius mints a grant,
//   and the origin exchanges it, for a Knolo offline too (Radius's `grantKnoloServer`, cortex's `exchangeGrant`), whose page
//   would then fail to load and end at the window's fallback; so only a Knolo the account lists `online` goes on (in its
//   organization: a Knolo shared with the account is in its own). Then a grant from Radius (`radius-open`, for the path
//   `/`, which the app never loads: the grant is exchanged without it), exchanged for the origin's view cookie
//   (ViewCookie.swift) put into the Knolo's own data store; the grant's origin is the Knolo's. Whether `radius-open` names
//   the Knolo's organization is the listing's word, not the window's: a Knolo the account lists as its own opens without it,
//   as older default Knolos take none; any other (shared with the account) in its organization, from its identity, also
//   for a window restored on it before the directory listed it, where `radius-open` without it would open the
//   account's own Knolo of that server id. A Knolo offline or unknown, one the account does not list (another account signed
//   in now, the Knolo gone), and no grant (signed out of Radius, Knolo not offered to the account, no such Knolo, an older
//   default Knolo without the commands, the default Knolo not running) or a refused exchange throw: the window waits for the
//   Knolo, as for a Knolo of this Mac that does not answer, but backs off (`waiting`: each ask is two requests to Radius);
//   its cover says what the directory knows of it (WindowCover.swift).
// - `signInLink(for:)` (the effect `redeem`): Knolo Roam's `radius` sign-in on the Knolo's origin,
//   `/_knolo-roam/sign-in/radius/`, whose post signs in whom Radius vouches for (the plugin's `remote-identities.ts`): the
//   owner, or on a Knolo shared with the account the person it is shared with, who has a role there (measured with a
//   shared Knolo, 2026-12: signed in); `PageSignIn.redeem` posts to it from `/_knolo-roam/signed-in` as to an owner link, and
//   keeps the sign-in token it answers with.
// - `keepUp()`, for the page's life: the view cookie renewed with a fresh grant (the Knolo found in the account's listing
//   first, for its organization) every `ViewCookie.renewEvery`, `ViewCookie.retryAfter` after a failure, on the clock
//   it is given (the continuous one: a renewal that fell due while the Mac slept runs as it wakes); the page is never
//   reloaded.
// - `loss(at:from:)`: the origin sends a page whose view cookie expired to the gateway's `/knolo/forward` (any host but the
//   Knolo's own, as p2-mac takes it): the window takes that navigation as the Knolo lost, and signs in again through a new
//   grant, at the route the forward names.

import Foundation
import OSLog

/// Where a Radius Knolo's view cookie goes: the Knolo's own website data store.
protocol ViewCookieJar: Sendable {
	/// Puts `cookie` into the store.
	func set(_ cookie: HTTPCookie) async
}

/// How a window reaches a Knolo of the Radius account.
struct RadiusConnection: KnoloConnection, Sendable {
	/// Why the Knolo cannot be opened now.
	enum Refusal: Error, Equatable {
		/// The default Knolo is not signed in to Radius.
		case signedOut
		/// Radius does not offer Knolo to the account.
		case notEnabled
		/// The account does not list the Knolo: the default Knolo is signed in to another account now, or the Knolo is gone.
		case notListed
		/// The account lists the Knolo offline.
		case offline
		/// The account lists the Knolo, but Radius does not know whether it is online.
		case unknown
		/// Radius has no Knolo the account may open with that server id in that organization.
		case notFound
	}

	/// The command channel of the Knolo signed in to the account (the default Knolo).
	let channel: CommandChannel
	/// The account's gateway, and the Knolo's organization's id (the account's, unless the Knolo is shared with it).
	let gateway: String
	let organization: String
	/// The Knolo's Radius server id.
	let server: String
	/// The Knolo's own data store's cookies.
	let cookies: any ViewCookieJar
	/// The clock the renewals wait on.
	let clock: any Clock<Duration>

	/// Each ask is two requests to Radius: from 5 seconds, doubling up to a minute, only while someone sees the window.
	var waiting: KnoloWait { .backingOff(first: .seconds(5), cap: .seconds(60)) }

	/// The connection to the Knolo `server` in `organization` of the account at `gateway`, through the Knolo whose command
	/// channel is `channel`, its view cookie going into `cookies`, renewed on `clock`.
	init(
		channel: CommandChannel, gateway: String, organization: String, server: String, cookies: any ViewCookieJar,
		clock: any Clock<Duration> = ContinuousClock()
	) {
		self.channel = channel
		self.gateway = gateway
		self.organization = organization
		self.server = server
		self.cookies = cookies
		self.clock = clock
	}

	/// A fresh grant for a Knolo the account lists online, exchanged for the origin's view cookie, put into the Knolo's
	/// store: the grant's origin.
	func origin() async throws -> URL {
		let listed = try await self.listed()
		switch listed.state {
		case .running: break
		case .stopped: throw Refusal.offline
		case .unknown, .starting, .notAnswering: throw Refusal.unknown
		}
		let grant = try await grant(for: listed)
		let cookie = try await ViewCookie.exchange(grant)
		await cookies.set(cookie)
		// Checked by `radiusOpen`: the grant has an origin.
		return URL(string: Origin(grant)!.serialized)!
	}

	/// Knolo Roam's `radius` sign-in on the Knolo's origin `origin`.
	func signInLink(for origin: URL) async throws -> URL {
		PageRoute.address(of: Self.signInPath, on: origin)
	}

	/// Knolo Roam's `radius` sign-in provider's route (the plugin's `remote-sign-in.ts`).
	static let signInPath = "/_knolo-roam/sign-in/radius/"

	/// Renews the view cookie for the page's life: every `ViewCookie.renewEvery`, `ViewCookie.retryAfter` after a
	/// failure, until the task is cancelled.
	func keepUp() async {
		var wait = ViewCookie.renewEvery
		while (try? await clock.sleep(for: wait)) != nil {
			do {
				await cookies.set(try await ViewCookie.exchange(try await grant(for: try await listed())))
				wait = ViewCookie.renewEvery
			} catch {
				Logger.radius.error(
					"Radius: renewing the view cookie failed: \(String(describing: error), privacy: .public)")
				wait = ViewCookie.retryAfter
			}
		}
	}

	/// Whether a navigation to `url` says the Knolo was lost: the gateway's `/knolo/forward`, where the Knolo's origin sends a
	/// page whose view cookie expired, at the route its `path` names (if one of the Knolo's pages).
	func loss(at url: URL, from origin: URL) -> KnoloLoss? {
		guard url.path() == "/knolo/forward", !PageRoute.sameOrigin(url, origin) else { return nil }
		let path = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.first { $0.name == "path" }
		return KnoloLoss(route: path?.value.flatMap { $0.hasPrefix("/") && PageRoute.isRoute($0) ? $0 : nil })
	}

	/// The Knolo as the account lists it (`radius-knolos`), by its gateway, organization and server id; throws while the
	/// account lists no such Knolo.
	private func listed() async throws -> RadiusKnolos.Listed {
		switch try await channel.radiusKnolos() {
		case .signedOut: throw Refusal.signedOut
		case .notEnabled: throw Refusal.notEnabled
		case .knolos(let account, let knolos):
			guard account.gateway == gateway,
				let knolo = knolos.first(where: {
					$0.server == server && $0.whose.organization(own: account.organization) == organization
				})
			else { throw Refusal.notListed }
			return knolo
		}
	}

	/// A grant from Radius for the root of the Knolo as the account lists it, `listed`, or why there is none.
	private func grant(for listed: RadiusKnolos.Listed) async throws -> URL {
		// The account's own opens without its organization, as older Knolos take none; any other in its organization: the
		// default Knolo opens the account's own by its server id without it.
		let named: String? =
			switch listed.whose {
			case .own: nil
			case .shared: organization
			}
		return switch try await channel.radiusOpen(server: server, path: "/", organization: named) {
		case .grant(let url): url
		case .signedOut: throw Refusal.signedOut
		case .notEnabled: throw Refusal.notEnabled
		case .notFound: throw Refusal.notFound
		}
	}
}
