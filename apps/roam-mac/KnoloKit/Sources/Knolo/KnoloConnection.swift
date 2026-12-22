// How a window reaches a Knolo and signs in to it: one connection per kind of route, the shape of the Windows app's
// `IKnoloChannel`. The window's table (WindowState.swift, shared with the Windows app) asks only these two things: the
// origin of the Knolo's page (`ask`), and a fresh one-time link that signs its data store in as the owner (`redeem`). Its
// model (PageModel.swift) asks three more beside the table: how it waits before it asks again for a Knolo that did not
// answer (`KnoloWait`), what keeps the Knolo's access up while the page runs, and whether a navigation of the page says the Knolo
// was lost. A Knolo on this Mac is reached through its command channel (CommandChannel.swift): asked again every second,
// whoever looks, nothing to keep up, never lost by a navigation. A Knolo of the Radius account (RadiusSource.swift) is reached through Radius
// (RadiusConnection.swift). Knolos reached over HTTP come as other connections.

import Foundation

/// How a window reaches a Knolo and signs in to it.
protocol KnoloConnection {
	/// How the window waits before it asks again for a Knolo that did not answer.
	var waiting: KnoloWait { get }
	/// Asks whether the Knolo runs, and gives the origin of its page.
	func origin() async throws -> URL
	/// A fresh one-time link of the Knolo at `origin` (as `origin()` gave it) that signs its page in as the owner.
	func signInLink(for origin: URL) async throws -> URL
	/// Keeps the Knolo's access up while the page runs, until the task is cancelled.
	func keepUp() async
	/// Whether a navigation of the page on `origin` to `url` says the Knolo was lost, and the route it names.
	func loss(at url: URL, from origin: URL) -> KnoloLoss?
}

/// How a window waits before it asks again for a Knolo that did not answer.
enum KnoloWait: Equatable {
	/// Every `interval`, whether anyone sees the window or not: an ask that costs nothing (a Knolo of this Mac's socket).
	case every(Duration)
	/// `first`, then twice as long each time while the Knolo stays unreached, up to `cap`, and only while someone can see
	/// the window (the app active, the window not minimized): an ask that costs (a request to Radius). The person turning
	/// to the window (it becoming key, the app active, the window back from the Dock) starts again from `first`, with an
	/// ask at once.
	case backingOff(first: Duration, cap: Duration)
}

/// The Knolo lost by a navigation of its page (`KnoloConnection.loss(at:from:)`): the window signs in again.
struct KnoloLoss: Equatable {
	/// The route of the Knolo's page the navigation names, if any: the window loads it once signed in again.
	let route: String?
}

extension CommandChannel: KnoloConnection {
	/// A Knolo of this Mac answers its socket at once, at no cost: asked again every second.
	var waiting: KnoloWait { .every(.seconds(1)) }

	/// The owner link of the Knolo at `origin` (`ownerLink(for:)`).
	func signInLink(for origin: URL) async throws -> URL {
		try await ownerLink(for: origin)
	}

	/// Nothing to keep up: the owner's sign-in lasts.
	func keepUp() async {}

	/// None: a Knolo of this Mac is lost only when it stops answering.
	func loss(at url: URL, from origin: URL) -> KnoloLoss? {
		nil
	}
}

extension Knolo.Route {
	/// The connection that reaches the Knolo this way, and the identifier of the Knolo's website data store
	/// (KnoloDataStore.swift), made once for both: a data directory's link moved meanwhile cannot sign another Knolo in.
	func connection() -> (connection: any KnoloConnection, dataStoreID: UUID) {
		switch self {
		case .socket(let dataDirectory):
			let directory = knoloDataDirectory(dataDirectory)
			return (CommandChannel(dataDirectory: directory), knoloDataStoreID(for: directory))
		case .radius(let gateway, let organization, let server, let via):
			let storeID = knoloDataStoreID(gateway: gateway, organization: organization, server: server)
			let channel = CommandChannel(dataDirectory: knoloDataDirectory(via))
			let connection = RadiusConnection(
				channel: channel, gateway: gateway, organization: organization, server: server,
				cookies: DataStoreCookies(id: storeID))
			return (connection, storeID)
		}
	}
}
