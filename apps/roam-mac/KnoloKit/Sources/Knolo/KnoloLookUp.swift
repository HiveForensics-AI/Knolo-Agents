// The default Knolo's command `knolo-look-up` as the app reads it (`apps/roam`'s `plugins/host-bridge/`; the answers:
// `apps/roam/docs/radius-sharing.md`), run on its command channel (CommandChannel.swift) as the Radius commands are
// (RadiusCommands.swift): the app never resolves a deep link's Knolo itself, it asks the default Knolo which Knolo the id names,
// with `{"knolo": <the id>, "route": <the route>}` (the command refuses any other arguments, as `invalid`). The answer
// names the Knolo only: the app opens the route its deep link gave.
//
// The answer is wire input, a trust boundary. Every claimed answer (`knolo`, `unreachable`, `signedOut`) names its relay;
// a relay the app does not open yet is its own answer (the app opens only Radius's Knolos for now), so a relay's sign-in
// or reach is never taken for Radius's. A Radius Knolo (relay `knolo.radius`) is named by its gateway (an http(s) address
// with a host), its organization's id (not empty) and its Radius server id (a lowercase UUID, as `radius-knolos` gives
// it): the same identity the Radius source lists (`Knolo.ID.radius`, RadiusSource.swift), own or shared. `notClaimed`
// names no relay: no relay knows the id (or the route is no page's). Anything else is `unexpected`.

import Foundation

/// What the default Knolo says a deep link's Knolo id names.
enum KnoloLookUp: Equatable, Sendable {
	/// The Radius Knolo of that identity.
	case knolo(Knolo.ID)
	/// An answer of the relay `relay`, which the app does not open yet.
	case otherRelay(String)
	/// No Knolo the default Knolo knows of: no relay knows the id (or Radius does not list it yet), or the route is no
	/// page's.
	case notClaimed
	/// Radius could not be asked about the Knolo (unreachable, or failing).
	case unreachable
	/// Radius knows the Knolo, but the default Knolo is not signed in to Radius, or must sign in again.
	case signedOut
}

extension CommandChannel {
	/// Runs `knolo-look-up` for the Knolo id `knolo` at `route`: which Knolo it names, or why none.
	@concurrent func lookUp(knolo: String, route: String) async throws -> KnoloLookUp {
		struct Answer: Decodable, Sendable {
			struct Named: Decodable, Sendable {
				let gateway: String?
				let organization: String?
				let server: String?
			}
			let kind: String
			let relay: String?
			let knolo: Named?
		}
		let answer = try await run("knolo-look-up", args: ["knolo": knolo, "route": route], as: Answer.self)
		switch answer.kind {
		case "notClaimed": return .notClaimed
		case "knolo", "unreachable", "signedOut": break
		default: throw CommandChannelError.unexpected("knolo-look-up answered \(answer.kind)")
		}
		guard let relay = answer.relay else {
			throw CommandChannelError.unexpected("knolo-look-up answered \(answer.kind) of no relay")
		}
		guard relay == "knolo.radius" else { return .otherRelay(relay) }
		switch answer.kind {
		case "unreachable": return .unreachable
		case "signedOut": return .signedOut
		default: break
		}
		guard let gateway = answer.knolo?.gateway, isRadiusGateway(gateway), let organization = answer.knolo?.organization,
			!organization.isEmpty, let server = answer.knolo?.server, isRadiusServerID(server)
		else { throw CommandChannelError.unexpected("knolo-look-up named no Radius Knolo") }
		return .knolo(.radius(gateway: gateway, organization: organization, server: server))
	}
}
