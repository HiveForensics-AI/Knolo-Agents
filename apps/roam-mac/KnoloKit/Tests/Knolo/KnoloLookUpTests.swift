// `knolo-look-up` as the app reads it (KnoloLookUp.swift), against a socket the test holds (HeldSocket) answering as Knolo Roam
// does: the request carries the Knolo's id as `knolo` and the route as `route`, and nothing else; a Radius Knolo gives its
// identity (gateway, organization, server id), extra fields ignored; another relay's answer (its Knolo, reach or sign-in)
// is that relay's alone; not claimed, and Radius out of reach and signed out are their own answers; refused, each for
// its reason: a kind the app does not know (as `noAccess`), a claimed answer of no relay, and a Radius Knolo without its
// gateway (or one not http(s)), its organization (or an empty one) or its server id (or one that is no lowercase UUID).
// How the channel refuses an answer that is no command's value is CommandChannelTests'.

import Foundation
import Testing

@testable import KnoloKit

@Suite(.timeLimit(.minutes(1))) struct KnoloLookUpTests {
	/// A Radius server id.
	private static let server = "0b5f2c3e-1a2b-4c3d-8e9f-a0b1c2d3e4f5"

	/// What the app reads of the value `value` (a JSON value) for the Knolo `server` at `/w/one?tab=2#top`, and the
	/// request it sent.
	private static func lookUp(_ value: String) async throws -> (KnoloLookUp, String?) {
		let held = try HeldSocket(status: nil, command: TestKnolo.answered(value))
		defer { held.close() }
		let answer = try await CommandChannel(dataDirectory: held.directory).lookUp(
			knolo: server, route: "/w/one?tab=2#top")
		return (answer, held.requests.first)
	}

	/// The value naming a Radius Knolo with the fields `knolo`.
	private static func named(_ knolo: String) -> String {
		#"{"kind":"knolo","relay":"knolo.radius","knolo":{\#(knolo)}}"#
	}

	/// The fields of a Radius Knolo.
	private static let fields = #""gateway":"https://radius.example.invalid","organization":"org-1","server":"\#(server)""#

	@Test func `a Radius Knolo gives its identity, the Knolo's id and the route sent`() async throws {
		let (answer, request) = try await Self.lookUp(Self.named(Self.fields))
		#expect(
			answer
				== .knolo(.radius(gateway: "https://radius.example.invalid", organization: "org-1", server: Self.server)))
		#expect(
			request
				== #"{"args":{"knolo":"\#(Self.server)","route":"/w/one?tab=2#top"},"kind":"command","#
				+ #""name":"knolo-look-up"}"#)
		#expect(
			try await Self.lookUp(
				#"{"kind":"knolo","relay":"knolo.radius","knolo":{\#(Self.fields),"name":"Studio"},"route":"/","owner":"x"}"#
			).0 == .knolo(.radius(gateway: "https://radius.example.invalid", organization: "org-1", server: Self.server)),
			"extra fields ignored")
	}

	@Test(arguments: [
		(#"{"kind":"knolo","relay":"knolo.example","knolo":{"id":"x"}}"#, KnoloLookUp.otherRelay("knolo.example")),
		(#"{"kind":"signedOut","relay":"knolo.example"}"#, .otherRelay("knolo.example")),
		(#"{"kind":"notClaimed"}"#, .notClaimed),
		(#"{"kind":"unreachable","relay":"knolo.radius"}"#, .unreachable),
		(#"{"kind":"unreachable","relay":"knolo.example"}"#, .otherRelay("knolo.example")),
		(#"{"kind":"signedOut","relay":"knolo.radius"}"#, .signedOut),
	])
	func `another relay's answer, not claimed, unreachable and signed out are their own answers`(
		_ value: String, _ answer: KnoloLookUp
	) async throws {
		#expect(try await Self.lookUp(value).0 == answer)
	}

	@Test(arguments: [
		(#"{"kind":"noAccess","relay":"knolo.radius"}"#, "knolo-look-up answered noAccess"),
		(#"{"kind":"knolo","knolo":{\#(fields)}}"#, "knolo-look-up answered knolo of no relay"),
		(#"{"kind":"signedOut"}"#, "knolo-look-up answered signedOut of no relay"),
		(#"{"kind":"knolo","relay":"knolo.radius"}"#, "knolo-look-up named no Radius Knolo"),
		(
			named(#""gateway":"ftp://radius.example.invalid","organization":"org-1","server":"\#(server)""#),
			"knolo-look-up named no Radius Knolo"
		),
		(
			named(#""gateway":"https://radius.example.invalid","organization":"","server":"\#(server)""#),
			"knolo-look-up named no Radius Knolo"
		),
		(
			named(#""gateway":"https://radius.example.invalid","organization":"org-1","server":"abc""#),
			"knolo-look-up named no Radius Knolo"
		),
	])
	func `an answer the app does not read is refused for its reason`(_ value: String, _ reason: String) async throws {
		await #expect(throws: CommandChannelError.unexpected(reason)) { try await Self.lookUp(value) }
	}
}
