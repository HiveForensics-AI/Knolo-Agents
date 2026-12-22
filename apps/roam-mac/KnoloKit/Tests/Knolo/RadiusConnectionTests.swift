// How a window reaches a Knolo of the Radius account (RadiusConnection.swift), through a stand-in default Knolo
// (TestKnolo.swift) listing it (`radius-knolos`) and answering `radius-open` with a grant on a stand-in Radius origin
// (StandInRadiusOrigin.swift): only a Knolo the account lists online is granted, the grant exchanged without its path, as
// a tab's own load, for the origin's view cookie, which goes into the Knolo's store, and the grant's origin is the Knolo's; a
// Knolo offline or unknown, one the account (or another account) does not list, no grant (signed out, not enabled, not
// found, a default Knolo without the commands or not running) and a refused exchange give no origin and no cookie; its
// sign-in is Knolo Roam's `radius` sign-in on that origin; `radius-open`, for a grant and for each renewal, names the Knolo's
// organization unless the account lists it as its own, also for a connection made from its identity alone; a Knolo that
// gave none is waited for backing off from 5 s to a minute; the view cookie is renewed every 6 hours, 5 minutes after a
// failure, until the page's task ends; a navigation to the gateway's `/knolo/forward` off the Knolo's origin is the Knolo lost,
// at the route its `path` names if it is one of the Knolo's pages.

import Foundation
import Synchronization
import Testing

@testable import KnoloKit

@Suite(.timeLimit(.minutes(1))) struct RadiusConnectionTests {
	/// The Knolo's Radius server id.
	private static let server = "0b5f2c3e-1a2b-4c3d-8e9f-a0b1c2d3e4f5"

	/// The cookies a connection put into the Knolo's store, as `name=value`.
	private final class Jar: ViewCookieJar {
		private let cookies = Mutex<[String]>([])

		var all: [String] { cookies.withLock { $0 } }

		func set(_ cookie: HTTPCookie) async {
			let set = "\(cookie.name)=\(cookie.value) for \(cookie.domain)"
			cookies.withLock { $0.append(set) }
		}
	}

	/// The connection to the Knolo of the account `org` at `https://radius.example` through `knolo`, its cookies going into
	/// `jar`, renewed on `clock`; `knolo` lists the Knolo online.
	private static func connection(
		_ knolo: TestKnolo, _ jar: Jar, clock: any Clock<Duration> = ContinuousClock()
	) -> RadiusConnection {
		knolo.answer("radius-knolos", with: StandInRadiusOrigin.listing([(server, "online")]))
		return RadiusConnection(
			channel: CommandChannel(dataDirectory: knolo.dataDirectory), gateway: "https://radius.example",
			organization: "org", server: server, cookies: jar, clock: clock)
	}

	@Test func aGrantExchangedWithoutItsPathPutsTheViewCookieIntoTheKnolosStoreItsOriginTheKnolos() async throws {
		let knolo = try TestKnolo()
		defer { knolo.close() }
		let origin = try StandInRadiusOrigin()
		defer { origin.close() }
		knolo.answer("radius-open", with: origin.grantAnswer)
		let jar = Jar()
		#expect(try await Self.connection(knolo, jar).origin() == origin.origin)
		#expect(
			knolo.channel.requests == [
				#"{"kind":"command","name":"radius-knolos"}"#,
				#"{"args":{"path":"/","server":"\#(Self.server)"},"kind":"command","name":"radius-open"}"#,
			])
		#expect(origin.grants == ["/__grant?token=g navigate document none"], "without its path, as a tab's own load")
		#expect(jar.all == ["rdtun_view=view-1 for 127.0.0.1"])
	}

	@Test func radiusOpenNamesTheKnolosOrganizationUnlessTheAccountListsItAsItsOwn() async throws {
		let knolo = try TestKnolo()
		defer { knolo.close() }
		let origin = try StandInRadiusOrigin()
		defer { origin.close() }
		knolo.answer("radius-open", with: origin.grantAnswer)
		// Radius keeps a server id unique only within an organization: the account's own Knolo and one shared with it
		// from another organization have the same.
		let shared = #"{"server":"\#(Self.server)","status":"online","hostBridge":true,"shared":true,"#
		knolo.answer(
			"radius-knolos",
			with: TestKnolo.answered(
				#"{"kind":"knolos","gateway":"https://radius.example","organization":{"id":"org","name":"Org"},"#
					+ #""knolos":[{"server":"\#(Self.server)","status":"online","hostBridge":true},"#
					+ #"\#(shared)"organization":{"id":"org-2","name":"Beta"}}]}"#))
		let open = { (organization: String?) in
			let named = organization.map { #""organization":"\#($0)","# } ?? ""
			return #"{"args":{\#(named)"path":"/","server":"\#(Self.server)"},"kind":"command","name":"radius-open"}"#
		}
		let jar = Jar()
		let clock = ManualClock()
		// As a window restored on its identity before the directory listed it makes it: its identity alone.
		let connection = { (organization: String) in
			RadiusConnection(
				channel: CommandChannel(dataDirectory: knolo.dataDirectory), gateway: "https://radius.example",
				organization: organization, server: Self.server, cookies: jar, clock: clock)
		}
		#expect(try await connection("org-2").origin() == origin.origin)
		#expect(knolo.channel.requests.last == open("org-2"), "the shared Knolo in its organization")
		#expect(try await connection("org").origin() == origin.origin)
		#expect(knolo.channel.requests.last == open(nil), "the account's own without, as older default Knolos take none")
		let keeping = Task { await connection("org-2").keepUp() }
		try await until("it waits") { clock.sleeping == 1 }
		clock.advance(by: ViewCookie.renewEvery)
		try await until("renewed") { origin.grants.count == 3 && clock.sleeping == 1 }
		#expect(knolo.channel.requests.last == open("org-2"), "its renewal in its organization too")
		keeping.cancel()
		await keeping.value
	}

	@Test func onlyAKnoloTheAccountListsOnlineIsGranted() async throws {
		let knolo = try TestKnolo()
		defer { knolo.close() }
		let origin = try StandInRadiusOrigin()
		defer { origin.close() }
		knolo.answer("radius-open", with: origin.grantAnswer)
		let jar = Jar()
		let connection = Self.connection(knolo, jar)
		for (status, refusal) in [("offline", RadiusConnection.Refusal.offline), ("unknown", .unknown)] {
			knolo.answer("radius-knolos", with: StandInRadiusOrigin.listing([(Self.server, status)]))
			await #expect(throws: refusal, "\(status)") { try await connection.origin() }
		}
		knolo.answer("radius-knolos", with: StandInRadiusOrigin.listing([("1c6a3d4f-2b3c-4d4e-9fa0-b1c2d3e4f5a6", "online")]))
		await #expect(throws: RadiusConnection.Refusal.notListed) { try await connection.origin() }
		let otherAccount = RadiusConnection(
			channel: connection.channel, gateway: "https://radius.example", organization: "other", server: Self.server,
			cookies: jar)
		knolo.answer("radius-knolos", with: StandInRadiusOrigin.listing([(Self.server, "online")]))
		await #expect(throws: RadiusConnection.Refusal.notListed, "another account signed in now") {
			try await otherAccount.origin()
		}
		for (answer, refusal) in [("signedOut", RadiusConnection.Refusal.signedOut), ("notEnabled", .notEnabled)] {
			knolo.answer("radius-knolos", with: TestKnolo.answered(#"{"kind":"\#(answer)"}"#))
			await #expect(throws: refusal) { try await connection.origin() }
		}
		#expect(origin.grants.isEmpty && jar.all.isEmpty, "no grant asked for")
		#expect(!knolo.channel.requests.contains { $0.contains("radius-open") })
	}

	@Test func noGrantGivesNoOriginAndNoCookie() async throws {
		let knolo = try TestKnolo()
		defer { knolo.close() }
		let jar = Jar()
		let connection = Self.connection(knolo, jar)
		for (answer, refusal) in [
			("signedOut", RadiusConnection.Refusal.signedOut), ("notEnabled", .notEnabled), ("notFound", .notFound),
		] {
			knolo.answer("radius-open", with: TestKnolo.answered(#"{"kind":"\#(answer)"}"#))
			await #expect(throws: refusal) { try await connection.origin() }
		}
		knolo.answer("radius-knolos", with: nil)
		await #expect(throws: CommandChannelError.unknownCommand("radius-knolos"), "an older default Knolo") {
			try await connection.origin()
		}
		knolo.stop()
		await #expect(throws: CommandChannelError.noKnolo, "the default Knolo not running") { try await connection.origin() }
		#expect(jar.all.isEmpty)
	}

	@Test func aRefusedExchangeGivesNoOriginAndNoCookie() async throws {
		let knolo = try TestKnolo()
		defer { knolo.close() }
		let origin = try StandInRadiusOrigin()
		defer { origin.close() }
		knolo.answer("radius-open", with: origin.grantAnswer)
		origin.refuseGrants(true)
		let jar = Jar()
		await #expect(throws: ViewCookie.Failure.refused(500)) { try await Self.connection(knolo, jar).origin() }
		#expect(jar.all.isEmpty)
	}

	@Test func itsSignInIsKnoloRoamsRadiusSignInOnTheKnolosOriginAndAKnoloThatGaveNoneIsWaitedForBackingOff() async throws {
		let knolo = try TestKnolo()
		defer { knolo.close() }
		let connection = Self.connection(knolo, Jar())
		let origin = URL(string: "https://abc.rdtun.com")!
		#expect(
			try await connection.signInLink(for: origin)
				== URL(string: "https://abc.rdtun.com/_knolo-roam/sign-in/radius/"))
		#expect(connection.waiting == .backingOff(first: .seconds(5), cap: .seconds(60)))
	}

	@Test func theViewCookieIsRenewedEvery6Hours5MinutesAfterAFailureUntilThePagesTaskEnds() async throws {
		let knolo = try TestKnolo()
		defer { knolo.close() }
		let origin = try StandInRadiusOrigin()
		defer { origin.close() }
		knolo.answer("radius-open", with: origin.grantAnswer)
		let jar = Jar()
		let clock = ManualClock()
		let keeping = Task { await Self.connection(knolo, jar, clock: clock).keepUp() }
		try await until("it waits") { clock.sleeping == 1 }
		clock.advance(by: .seconds(6 * 60 * 60 - 1))
		try await Task.sleep(for: .milliseconds(100))
		#expect(origin.grants.isEmpty, "not before 6 hours")
		clock.advance(by: .seconds(1))
		try await until("renewed") { jar.all == ["rdtun_view=view-1 for 127.0.0.1"] && clock.sleeping == 1 }
		origin.refuseGrants(true)
		clock.advance(by: .seconds(6 * 60 * 60))
		try await until("its renewal failed") { origin.grants.count == 2 && clock.sleeping == 1 }
		origin.refuseGrants(false)
		clock.advance(by: .seconds(5 * 60 - 1))
		try await Task.sleep(for: .milliseconds(100))
		#expect(origin.grants.count == 2, "not before 5 minutes")
		clock.advance(by: .seconds(1))
		try await until("renewed again") { jar.all.count == 2 && clock.sleeping == 1 }
		#expect(knolo.pages.isEmpty, "no page loaded")
		keeping.cancel()
		await keeping.value
		#expect(clock.sleeping == 0, "it ended with the page's task")
	}

	@Test func aNavigationToTheGatewaysForwardOffTheKnolosOriginIsTheKnoloLostAtTheRouteItNames() throws {
		let knolo = try TestKnolo()
		defer { knolo.close() }
		let connection = Self.connection(knolo, Jar())
		let origin = URL(string: "https://abc.rdtun.com")!
		let loss = { (url: String) in connection.loss(at: URL(string: url)!, from: origin) }
		#expect(loss("https://radius.example.invalid/knolo/forward?path=%2Fw%2Fpi%3Ftab%3D2") == KnoloLoss(route: "/w/knolo?tab=2"))
		#expect(loss("https://radius.example.invalid/knolo/forward") == KnoloLoss(route: nil))
		#expect(loss("https://radius.example.invalid/knolo/forward?path=%2F_knolo-roam%2Fsigned-in") == KnoloLoss(route: nil), "no page")
		#expect(loss("https://radius.example.invalid/knolo/forward?path=https%3A%2F%2Felsewhere") == KnoloLoss(route: nil), "no route")
		#expect(loss("https://abc.rdtun.com/knolo/forward?path=%2F") == nil, "the Knolo's own page")
		#expect(loss("https://radius.example.invalid/knolo/other") == nil)
	}
}
