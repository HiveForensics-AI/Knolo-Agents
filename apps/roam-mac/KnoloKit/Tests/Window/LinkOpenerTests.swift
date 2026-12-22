// What a deep link naming a Knolo's id and a route does (LinkOpener.swift), with the default Knolo a stand-in (TestKnolo.swift,
// or a socket the test holds) answering `knolo-look-up` and the app's side recorded (StandInLinkActions.swift): nothing
// acts before the launch's steps ran, a URL that is no deep link neither, which then opens nothing for its reason,
// asking nothing; a link waits for the launch's end, then the default Knolo is asked about its id and route and its Knolo's
// page opens at the link's route, at once on the answer: a Radius identity that a Knolo of This Mac registered as, as the
// directory knows it, opens that Knolo of This Mac; every other answer opens nothing, for its reason: another relay's (its
// Knolo, reach or sign-in) as that relay's, not claimed, Radius out of reach, signed out, a default Knolo without the command
// as one to update, an answer the app does not read (a kind the app does not know, as `noAccess`) with why. A burst of
// links is handled one at a time in arrival order, the latest given last, and a link that failed once a later one had
// come is superseded; an opener no one holds while it waits for links goes. The link waits while the app's start of the
// default Knolo runs, asks once it started, and opens nothing once it failed; a start that has nothing to start (a Debug
// build), a default Knolo left switched off, and one the app attached to whose socket went or fell silent, are a default
// Knolo not running, the socket deciding, not the start's end: one started in Terminal afterwards answers the next link; a
// default Knolo that answers it still starts is that. Each wait follows the state it waits for.

import Foundation
import Synchronization
import Testing

@testable import KnoloKit

@Suite(.serialized, .timeLimit(.minutes(1))) @MainActor struct LinkOpenerTests {
	/// A Radius server id.
	nonisolated private static let server = "0b5f2c3e-1a2b-4c3d-8e9f-a0b1c2d3e4f5"
	/// The Radius identity of the links' Knolo.
	private static let named = Knolo.ID.radius(gateway: "https://radius.example.invalid", organization: "org-1", server: server)
	/// The answer naming `named`.
	nonisolated private static let found =
		#"{"kind":"knolo","relay":"knolo.radius","knolo":{"gateway":"https://radius.example.invalid","organization":"org-1","#
		+ #""server":"\#(server)"}}"#

	/// The page a link naming `named` at `/w/one?tab=2` opens.
	private static let page = LinkedPage(knolo: named, route: "/w/one?tab=2")

	/// The deep link naming the Knolo `server` at `route`.
	nonisolated private static func url(_ route: String = "/w/one?tab=2") -> URL {
		URL(string: "\(StandInLinkActions.scheme)://open/\(server)\(route)")!
	}

	/// A deep link with an id that is no Knolo id.
	nonisolated private static let malformed = URL(string: "\(StandInLinkActions.scheme)://open/knolo~1/w")!

	/// A link opener and what it works with.
	@MainActor struct Fixture {
		let opener: LinkOpener
		/// The default Knolo's start.
		let defaultKnolo: LocalKnolo
		/// The directory of Knolos.
		let directory: KnoloDirectory
		/// What the links did.
		let links = StandInLinkActions()

		/// An opener asking the default Knolo in `dataDirectory` (started from the payload of `runtime`, none: it starts
		/// none), finding the Knolos in `directory` (none: an empty one, launched).
		init(asking dataDirectory: URL, runtime: StandInRuntime? = nil, directory: KnoloDirectory? = nil) {
			// Without a payload no copy is made.
			defaultKnolo = LocalKnolo(
				dataDirectory: dataDirectory, payload: runtime?.payload,
				copies: RuntimeCopies(root: runtime?.root ?? dataDirectory.appending(path: "copies")),
				environment: { ["PATH": "/usr/bin:/bin"] })
			self.directory =
				directory
				?? {
					let empty = KnoloDirectory(sources: [])
					empty.launched()
					return empty
				}()
			opener = LinkOpener(
				defaultKnolo: defaultKnolo, directory: self.directory, scheme: StandInLinkActions.scheme,
				actions: links.actions)
		}

		/// What the deep link `url` (by default the one naming `server` at `/w/one?tab=2`) does, once it did it.
		func outcome(of url: URL = url()) async throws -> StandInLinkActions.Did? {
			let before = links.did.count
			opener.receive([url])
			try await until("the link handled") { links.did.count > before }
			return links.did.last
		}
	}

	/// The `knolo-look-up` requests the default Knolo `knolo` read.
	private static func lookUps(_ knolo: TestKnolo) -> [String] {
		knolo.channel.requests.filter { $0.contains(#""name":"knolo-look-up""#) }
	}

	@Test func `nothing acts before the launch's steps ran, a URL that is no deep link neither`() async throws {
		let knolo = try TestKnolo()
		defer { knolo.close() }
		knolo.answer("knolo-look-up", with: TestKnolo.answered(Self.found))
		let fixture = Fixture(asking: knolo.dataDirectory, directory: KnoloDirectory(sources: []))
		fixture.opener.receive([Self.malformed])
		// The link's task runs as far as it goes before the launch's end: a refusal would be told now.
		for _ in 0..<10 { await Task.yield() }
		#expect(fixture.links.did.isEmpty)
		fixture.defaultKnolo.startAsked()
		fixture.directory.launched()
		try await until("handled") { fixture.links.did == [.openedNothing(.refused("not a Knolo id"))] }
		// Then a link of a Knolo: its page opens, asked about by its id and route.
		#expect(try await fixture.outcome() == .opened(Self.page))
		#expect(
			Self.lookUps(knolo).count == 1
				&& Self.lookUps(knolo)[0].contains(#""knolo":"\#(Self.server)","route":"/w/one?tab=2""#))
	}

	@Test func `a URL that is no deep link opens nothing for its reason, asking nothing`() async throws {
		let knolo = try TestKnolo()
		defer { knolo.close() }
		let fixture = Fixture(asking: knolo.dataDirectory)
		fixture.defaultKnolo.startAsked()
		#expect(
			try await fixture.outcome(of: Self.malformed)
				== .openedNothing(.refused("not a Knolo id")))
		#expect(Self.lookUps(knolo).isEmpty)
	}

	@Test func `a Radius identity a Knolo of This Mac registered as opens that Knolo of This Mac, as the directory knows it`()
		async throws
	{
		let knolo = try TestKnolo()
		defer { knolo.close() }
		knolo.answer("knolo-look-up", with: TestKnolo.answered(Self.found))
		var studio = Knolo.standIn("studio")
		studio.radiusServer = Self.server
		let own = Knolo(id: Self.named, name: "studio", state: .running, routes: [Self.named.presumedRoute()])
		let directory = KnoloDirectory(sources: [StandInSource(.loaded([studio, own]))])
		directory.launched()
		let fixture = Fixture(asking: knolo.dataDirectory, directory: directory)
		fixture.defaultKnolo.startAsked()
		#expect(try await fixture.outcome() == .opened(LinkedPage(knolo: .local(name: "studio"), route: "/w/one?tab=2")))
	}

	/// An answer of the default Knolo's (none: it has no `knolo-look-up`) and the reason the link then opens nothing.
	struct Failed: Sendable, CustomTestStringConvertible {
		let answer: String?
		let reason: LinkFailure

		var testDescription: String { answer ?? "no command" }
	}

	@Test(arguments: [
		Failed(answer: #"{"kind":"knolo","relay":"knolo.example","knolo":{}}"#, reason: .otherRelay("knolo.example")),
		// Another relay's sign-in or reach is never Radius's.
		Failed(answer: #"{"kind":"signedOut","relay":"knolo.example"}"#, reason: .otherRelay("knolo.example")),
		Failed(answer: #"{"kind":"unreachable","relay":"knolo.example"}"#, reason: .otherRelay("knolo.example")),
		Failed(answer: #"{"kind":"notClaimed"}"#, reason: .notClaimed),
		Failed(answer: #"{"kind":"unreachable","relay":"knolo.radius"}"#, reason: .unreachable),
		Failed(answer: #"{"kind":"signedOut","relay":"knolo.radius"}"#, reason: .signedOut),
		Failed(
			answer: #"{"kind":"noAccess","relay":"knolo.radius"}"#,
			reason: .unreadable(#"unexpected("knolo-look-up answered noAccess")"#)),
		Failed(
			answer: #"{"kind":"knolo","relay":"knolo.radius"}"#,
			reason: .unreadable(#"unexpected("knolo-look-up named no Radius Knolo")"#)),
		Failed(answer: nil, reason: .outdated),
	])
	func `every other answer opens nothing, for its reason`(_ case: Failed) async throws {
		let knolo = try TestKnolo()
		defer { knolo.close() }
		knolo.answer("knolo-look-up", with: `case`.answer.map(TestKnolo.answered))
		let fixture = Fixture(asking: knolo.dataDirectory)
		fixture.defaultKnolo.startAsked()
		#expect(try await fixture.outcome() == .openedNothing(`case`.reason))
	}

	/// A default Knolo that answers each link's look-up for its route: `/last` names the links' Knolo, any other none; its
	/// status is a running Knolo's.
	private static func routedKnolo() throws -> HeldSocket {
		let running = #"{"kind":"running","pid":1,"workers":[],"port":1,"version":"0","startedAt":1,"failing":[]}"#
		let found = TestKnolo.answered(Self.found)
		let notClaimed = TestKnolo.answered(#"{"kind":"notClaimed"}"#)
		return try HeldSocket { request in
			guard request.contains("knolo-look-up") else { return running }
			return request.contains(#""route":"/last""#) ? found : notClaimed
		}
	}

	@Test func `a burst of links is handled in arrival order, and one that failed once a later one came is superseded`()
		async throws
	{
		let knolo = try Self.routedKnolo()
		defer { knolo.close() }
		let fixture = Fixture(asking: knolo.directory)
		fixture.defaultKnolo.startAsked()
		let routes = (1...20).map { "/w/\($0)" } + ["/last"]
		fixture.opener.receive(routes.map { Self.url($0) })
		let last = LinkedPage(knolo: Self.named, route: "/last")
		try await until("the last opened") { fixture.links.did.contains(.opened(last)) }
		#expect(fixture.links.did == Array(repeating: .openedNothing(.superseded), count: 20) + [.opened(last)])
		// One at a time, in their order: each asked once the one before was handled.
		#expect(
			knolo.requests.filter { $0.contains("knolo-look-up") }
				== routes.map {
					#"{"args":{"knolo":"\#(Self.server)","route":"\#($0)"},"kind":"command","name":"knolo-look-up"}"#
				})
	}

	@Test func `an opener no one holds while it waits for links goes`() async throws {
		let folder = try temporaryDirectory()
		defer { try? FileManager.default.removeItem(at: folder) }
		weak var gone: LinkOpener?
		do {
			let fixture = Fixture(asking: folder)
			gone = fixture.opener
		}
		#expect(gone == nil)
	}

	@Test func `a link waits while the start of the default Knolo runs, and asks once it started`() async throws {
		let runtime = try StandInRuntime()
		defer { runtime.done() }
		runtime.touch(runtime.hold)
		let folder = try temporaryDirectory()
		defer { try? FileManager.default.removeItem(at: folder) }
		let fixture = Fixture(asking: folder, runtime: runtime)
		fixture.defaultKnolo.startAsked()
		try await until("knolo-roam start runs") { fixture.defaultKnolo.state == .starting }
		fixture.opener.receive([Self.url()])
		// The default Knolo comes while the start runs, as `knolo-roam start` would bring it.
		let answer = TestKnolo.answered(Self.found)
		let held = try HeldSocket(in: folder) { _ in answer }
		defer { held.close() }
		#expect(held.requests.isEmpty, "not asked while the start runs")
		try FileManager.default.removeItem(at: runtime.hold)
		try await until("opened") { fixture.links.did == [.opened(Self.page)] }
		#expect(fixture.defaultKnolo.state == .started)
	}

	@Test func `a link waiting for a start that fails opens nothing, the default Knolo not running`() async throws {
		let runtime = try StandInRuntime()
		defer { runtime.done() }
		runtime.touch(runtime.hold)
		runtime.touch(runtime.fail)
		let folder = try temporaryDirectory()
		defer { try? FileManager.default.removeItem(at: folder) }
		let fixture = Fixture(asking: folder, runtime: runtime)
		fixture.defaultKnolo.startAsked()
		try await until("knolo-roam start runs") { fixture.defaultKnolo.state == .starting }
		fixture.opener.receive([Self.url()])
		try FileManager.default.removeItem(at: runtime.hold)
		try await until("handled") { fixture.links.did == [.openedNothing(.notRunning)] }
		guard case .failed = fixture.defaultKnolo.state else {
			Issue.record("the start did not fail: \(fixture.defaultKnolo.state)")
			return
		}
	}

	@Test func `a default Knolo the app does not start opens nothing at once, not running`() async throws {
		let folder = try temporaryDirectory()
		defer { try? FileManager.default.removeItem(at: folder) }
		// A build without a runtime: nothing answers, nothing starts.
		let debug = Fixture(asking: folder)
		debug.defaultKnolo.startAsked()
		#expect(try await debug.outcome() == .openedNothing(.notRunning))
		#expect(debug.defaultKnolo.state == .unavailable)
		// A default Knolo left switched off, in a build that starts Knolos.
		let runtime = try StandInRuntime()
		defer { runtime.done() }
		let switchedOff = Fixture(asking: folder, runtime: runtime)
		switchedOff.defaultKnolo.leftOff()
		#expect(try await switchedOff.outcome() == .openedNothing(.notRunning))
	}

	@Test func `a default Knolo started in Terminal after the app's start ended answers the next link`() async throws {
		let folder = try temporaryDirectory()
		defer { try? FileManager.default.removeItem(at: folder) }
		// A build without a runtime: nothing answers, nothing starts.
		let fixture = Fixture(asking: folder)
		fixture.defaultKnolo.startAsked()
		#expect(try await fixture.outcome() == .openedNothing(.notRunning))
		// The person starts it in Terminal and opens the link again.
		let answer = TestKnolo.answered(Self.found)
		let held = try HeldSocket(in: folder) { _ in answer }
		defer { held.close() }
		#expect(try await fixture.outcome() == .opened(Self.page))
		#expect(fixture.defaultKnolo.state == .unavailable, "nothing started")
	}

	@Test func `a default Knolo the app attached to whose socket fell silent or went does not run`() async throws {
		let knolo = try TestKnolo()
		let fixture = Fixture(asking: knolo.dataDirectory)
		fixture.defaultKnolo.startAsked()
		try await until("attached") { fixture.defaultKnolo.state == .attached }
		knolo.silenceNextChannelRequest()
		#expect(try await fixture.outcome() == .openedNothing(.notRunning), "silent")
		knolo.close()
		#expect(try await fixture.outcome() == .openedNothing(.notRunning), "gone")
	}

	@Test func `a default Knolo answering it still starts opens nothing`() async throws {
		let knolo = try TestKnolo()
		defer { knolo.close() }
		knolo.answer("knolo-look-up", with: TestKnolo.answered(Self.found))
		let fixture = Fixture(asking: knolo.dataDirectory)
		fixture.defaultKnolo.startAsked()
		try await until("attached") { fixture.defaultKnolo.state == .attached }
		// Started elsewhere (Terminal), its plugins loading: the app cannot know when they are.
		knolo.answerStarting(true)
		#expect(try await fixture.outcome() == .openedNothing(.starting))
	}
}
