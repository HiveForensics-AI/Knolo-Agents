// The Radius account's Knolos (RadiusSource.swift), asked of a stand-in default Knolo (TestKnolo.swift) answering the Radius
// plugin's commands as Knolo Roam does: loading until its first answer, titled "Radius"; signed in, its Knolos each named by
// its gateway, organization and server id, by the name it reported else its server id's first group, online running,
// offline stopped, unknown unknown, an online Knolo without the host bridge not showable, titled by the organization's
// name; a Knolo shared with the account in its own organization, named by it too and opened there; signed out, its sign-in
// the default Knolo's, asking nothing more; not enabled; unavailable on a default Knolo without the Radius commands. While
// the default Knolo does not run or starts, a source that never answered keeps loading; once it answered, that and any
// other failure keep its Knolos before in a failed listing.

import Foundation
import Testing

@testable import KnoloKit

@Suite(.timeLimit(.minutes(1))) @MainActor struct RadiusSourceTests {
	/// A Radius server id.
	private static let studio = "0b5f2c3e-1a2b-4c3d-8e9f-a0b1c2d3e4f5"
	/// Another.
	private static let laptop = "1c6a3d4f-2b3c-4d4e-9fa0-b1c2d3e4f5a6"
	/// A third.
	private static let old = "2d7b4e5a-3c4d-4e5f-a0b1-c2d3e4f5a6b7"

	/// The answer of `radius-knolos` for the account `Knolo` at `https://radius.example.invalid`, listing `knolos` (JSON objects).
	private static func knolos(_ knolos: String...) -> String {
		TestKnolo.answered(
			#"{"kind":"knolos","gateway":"https://radius.example.invalid","organization":{"id":"org","name":"Knolo"},"#
				+ #""knolos":[\#(knolos.joined(separator: ","))]}"#)
	}

	/// The Knolo of the account with the server id `server`.
	private static func id(_ server: String) -> Knolo.ID {
		.radius(gateway: "https://radius.example.invalid", organization: "org", server: server)
	}

	/// The source asking `knolo` as the default Knolo.
	private static func source(_ knolo: TestKnolo) -> RadiusSource {
		RadiusSource(defaultKnolo: CommandChannel(dataDirectory: knolo.dataDirectory))
	}

	@Test func itIsLoadingUntilItsFirstAnswerTitledRadius() throws {
		let knolo = try TestKnolo()
		defer { knolo.close() }
		let source = Self.source(knolo)
		#expect(source.listing == .loading)
		#expect(source.title == "Radius")
	}

	@Test func signedInItListsTheAccountsKnolosTitledByItsOrganization() async throws {
		let knolo = try TestKnolo()
		defer { knolo.close() }
		knolo.answer(
			"radius-knolos",
			with: Self.knolos(
				#"{"server":"\#(Self.studio)","name":"studio","status":"online","hostBridge":true}"#,
				#"{"server":"\#(Self.laptop)","status":"offline","hostBridge":false}"#,
				#"{"server":"\#(Self.old)","name":"old","status":"online","hostBridge":false}"#,
				#"{"server":"3e8c5f6b-4d5e-4f6a-b1c2-d3e4f5a6b7c8","name":"what","status":"unknown","hostBridge":false}"#
			))
		let source = Self.source(knolo)
		await source.refresh()
		let route = { (server: String) in
			Knolo.Route.radius(
				gateway: "https://radius.example.invalid", organization: "org", server: server,
				via: knolo.dataDirectory)
		}
		#expect(
			source.listing
				== .loaded([
					Knolo(id: Self.id(Self.studio), name: "studio", state: .running, routes: [route(Self.studio)]),
					Knolo(id: Self.id(Self.laptop), name: "1c6a3d4f", state: .stopped, routes: [route(Self.laptop)]),
					Knolo(
						id: Self.id(Self.old), name: "old", state: .running, routes: [route(Self.old)],
						showable: false),
					Knolo(
						id: Self.id("3e8c5f6b-4d5e-4f6a-b1c2-d3e4f5a6b7c8"), name: "what", state: .unknown,
						routes: [route("3e8c5f6b-4d5e-4f6a-b1c2-d3e4f5a6b7c8")]),
				]))
		#expect(source.title == "Knolo")
		#expect(knolo.channel.requests == [#"{"kind":"command","name":"radius-knolos"}"#])
	}

	@Test func aKnoloSharedWithTheAccountIsOfItsOrganizationNamedByItAndOpenedThere() async throws {
		let knolo = try TestKnolo()
		defer { knolo.close() }
		knolo.answer(
			"radius-knolos",
			with: Self.knolos(
				#"{"server":"\#(Self.studio)","name":"saratoga","status":"online","hostBridge":true,"shared":true,"#
					+ #""organization":{"id":"org-2","name":"Beta"}}"#,
				#"{"server":"\#(Self.laptop)","status":"offline","hostBridge":false,"shared":true,"#
					+ #""organization":{"id":"org","name":"Knolo"}}"#
			))
		let source = Self.source(knolo)
		await source.refresh()
		let shared = { (organization: String, server: String) in
			Knolo.Route.radius(
				gateway: "https://radius.example.invalid", organization: organization, server: server,
				via: knolo.dataDirectory)
		}
		let saratoga = Knolo.ID.radius(gateway: "https://radius.example.invalid", organization: "org-2", server: Self.studio)
		#expect(
			source.listing
				== .loaded([
					Knolo(
						id: saratoga, name: "saratoga · Beta", state: .running,
						routes: [shared("org-2", Self.studio)], shared: true),
					Knolo(
						id: Self.id(Self.laptop), name: "1c6a3d4f · Knolo", state: .stopped,
						routes: [shared("org", Self.laptop)], shared: true),
				]))
	}

	@Test func signedOutItSaysWhereTheDefaultKnoloSignsInTitledRadius() async throws {
		let knolo = try TestKnolo()
		defer { knolo.close() }
		knolo.answer("radius-knolos", with: Self.knolos())
		let source = Self.source(knolo)
		await source.refresh()
		#expect(source.title == "Knolo")
		knolo.answer("radius-knolos", with: TestKnolo.answered(#"{"kind":"signedOut"}"#))
		await source.refresh()
		#expect(
			source.listing == .signedOut(signIn: RadiusSignIn(channel: CommandChannel(dataDirectory: knolo.dataDirectory)))
		)
		#expect(!knolo.channel.requests.contains { $0.contains("radius-status") }, "nothing more asked")
		#expect(source.title == "Radius")
	}

	@Test func notEnabledIsAListingOfItsOwn() async throws {
		let knolo = try TestKnolo()
		defer { knolo.close() }
		knolo.answer("radius-knolos", with: TestKnolo.answered(#"{"kind":"notEnabled"}"#))
		let source = Self.source(knolo)
		await source.refresh()
		#expect(source.listing == .notEnabled)
		#expect(source.title == "Radius")
	}

	@Test func whileTheDefaultKnoloStartsOrDoesNotRunASourceThatNeverAnsweredKeepsLoading() async throws {
		let knolo = try TestKnolo()
		defer { knolo.close() }
		knolo.answerStarting(true)
		let source = Self.source(knolo)
		await source.refresh()
		#expect(source.listing == .loading)
		knolo.stop()
		await source.refresh()
		#expect(source.listing == .loading)
	}

	@Test func onceItAnsweredAFailureKeepsItsKnolosBeforeInAFailedListing() async throws {
		let knolo = try TestKnolo()
		defer { knolo.close() }
		knolo.answer(
			"radius-knolos",
			with: Self.knolos(#"{"server":"\#(Self.studio)","name":"studio","status":"online","hostBridge":true}"#))
		let source = Self.source(knolo)
		await source.refresh()
		let before = source.listing.knolos
		#expect(before.count == 1)
		knolo.answer("radius-knolos", with: #"{"kind":"failed","error":"Error: Radius answered 500"}"#)
		await source.refresh()
		#expect(
			source.listing == .failed(why: "\(CommandChannelError.unexpected("radius-knolos answered failed"))", before))
		knolo.stop()
		await source.refresh()
		#expect(source.listing == .failed(why: "\(CommandChannelError.noKnolo)", before))
	}

	@Test func aDefaultKnoloWithoutTheRadiusCommandsMakesItUnavailable() async throws {
		let knolo = try TestKnolo()
		defer { knolo.close() }
		knolo.answer("radius-knolos", with: Self.knolos())
		let source = Self.source(knolo)
		await source.refresh()
		// An older Knolo Roam in its place: the stand-in answers `unknown` to a command it was given no answer for.
		knolo.answer("radius-knolos", with: nil)
		await source.refresh()
		#expect(source.listing == .unavailable)
		#expect(source.title == "Radius")
	}

	@Test func aSourceThatNeverAnsweredFailsOnAnAnswerItDoesNotRead() async throws {
		let knolo = try TestKnolo()
		defer { knolo.close() }
		knolo.answer("radius-knolos", with: TestKnolo.answered(#"{"kind":"grant"}"#))
		let source = Self.source(knolo)
		await source.refresh()
		#expect(
			source.listing == .failed(why: "\(CommandChannelError.unexpected("radius-knolos answered grant"))", []))
	}
}
