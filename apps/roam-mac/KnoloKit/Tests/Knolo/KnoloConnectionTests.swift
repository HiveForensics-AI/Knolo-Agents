// How a window reaches a Knolo (KnoloConnection.swift), against a socket the test holds (HeldSocket): a socket route's
// connection is the command channel of its data directory, by its real path, through which it asks the origin and the
// owner link as its sign-in link; its data store is that real path's, the same through a link. A Radius route's
// connection (RadiusConnection.swift) asks the Knolo it names for the server it names, its view cookie going into the
// Knolo's own store; that store is its gateway's, organization's and server id's, one per Radius Knolo.

import Foundation
import Testing

@testable import KnoloKit

@Suite(.timeLimit(.minutes(1))) struct KnoloConnectionTests {
	@Test func aSocketRouteAsksTheCommandChannelOfItsDataDirectoryForTheOriginAndTheOwnerLink() async throws {
		let held = try HeldSocket(
			status:
				#"{"kind":"running","pid":4242,"workers":[],"port":8789,"version":"0.0.1","startedAt":1,"failing":[]}"#,
			command: #"{"kind":"answer","value":"http://127.0.0.1:8789/_knolo-roam/sign-in/owner/#token"}"#)
		defer { held.close() }
		let (connection, _) = Knolo.Route.socket(dataDirectory: held.directory).connection()
		let origin = try await connection.origin()
		#expect(origin == URL(string: "http://127.0.0.1:8789"))
		#expect(
			try await connection.signInLink(for: origin)
				== URL(string: "http://127.0.0.1:8789/_knolo-roam/sign-in/owner/#token"))
		#expect(held.requests == [#"{"kind":"status"}"#, #"{"kind":"command","name":"owner-link"}"#])
	}

	@Test func aSocketRoutesDataStoreIsItsDataDirectorysByRealPathTheSameThroughALink() throws {
		let folder = knoloDataDirectory(try temporaryDirectory())
		defer { try? FileManager.default.removeItem(at: folder) }
		let directory = folder.appending(path: "knolo", directoryHint: .isDirectory)
		let link = folder.appending(path: "link", directoryHint: .isDirectory)
		try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: false)
		try FileManager.default.createSymbolicLink(at: link, withDestinationURL: directory)
		let (connection, store) = Knolo.Route.socket(dataDirectory: link).connection()
		#expect(store == knoloDataStoreID(for: directory))
		#expect((connection as? CommandChannel)?.dataDirectory == knoloDataDirectory(directory))
	}

	@Test func aRadiusRoutesConnectionAsksTheKnoloItNamesItsDataStoreOnePerRadiusKnolo() throws {
		let server = "0b5f2c3e-1a2b-4c3d-8e9f-a0b1c2d3e4f5"
		let folder = knoloDataDirectory(try temporaryDirectory())
		defer { try? FileManager.default.removeItem(at: folder) }
		let route = { (organization: String, server: String) in
			Knolo.Route.radius(
				gateway: "https://radius.example.invalid", organization: organization, server: server, via: folder
			)
		}
		let (connection, store) = route("org", server).connection()
		let radius = try #require(connection as? RadiusConnection)
		#expect(radius.channel.dataDirectory == folder && radius.server == server)
		#expect(radius.gateway == "https://radius.example.invalid" && radius.organization == "org")
		#expect((radius.cookies as? DataStoreCookies)?.id == store, "its view cookie goes into the Knolo's own store")
		#expect(store == knoloDataStoreID(gateway: "https://radius.example.invalid", organization: "org", server: server))
		#expect(store == route("org", server).connection().dataStoreID, "the same in every run")
		#expect(store != route("other", server).connection().dataStoreID)
		#expect(store != route("org", "1c6a3d4f-2b3c-4d4e-9fa0-b1c2d3e4f5a6").connection().dataStoreID)
	}
}
