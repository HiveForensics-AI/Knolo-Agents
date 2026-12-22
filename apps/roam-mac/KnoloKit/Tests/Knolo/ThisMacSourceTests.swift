// This Mac's Knolos (ThisMacSource.swift). `knolo-roam list --json`'s answer read as wire input: version 1 only, every state
// Knolo Roam gives by its code, one it has no code for (the text's words too) as unknown, a Knolo without a name Knolo Roam
// takes or an absolute data directory (one with a NUL too) left out, an answer that is no JSON object or lacks its Knolos
// refused. The source, on a payload the test makes (Support/StandInRuntime.swift) whose Node acts as `knolo-roam list
// --json`: loading until its first answer; the default Knolo always first, in the data directory the app's start asks, its
// state as listed, else unknown; the other Knolos as listed, a name once; a failed run and a bad answer keep the Knolos
// before in a failed listing, a good answer after loads; no knolo-roam fails it with the default Knolo listed. Each Knolo's
// Radius server id: a running Knolo's as it says it (`radius-status`, a stand-in Knolo, TestKnolo.swift), kept per data
// directory in the user defaults for it once stopped; one that says it has none forgotten, one that could not say
// keeping what was kept. A running Knolo named by the name its owner gave it at Radius, from the same answer: its local
// name once it says it has none, kept while it could not say, its local name once it stopped and after. And the real
// Knolo Roam of this checkout, on a temporary home.

import Darwin
import Foundation
import Testing

@testable import KnoloKit

@Suite(.timeLimit(.minutes(1))) @MainActor struct ThisMacSourceTests {
	/// The listed Knolos of `answer`.
	private static func read(_ answer: String) async throws -> [ThisMacSource.Listed] {
		try await ThisMacSource.read(Data(answer.utf8))
	}

	/// The answer listing `knolos` (JSON objects), version 1.
	private static func answer(_ knolos: String...) -> String {
		#"{"v":1,"knolos":["# + knolos.joined(separator: ",") + "]}"
	}

	/// A listed Knolo named `name` in `/knolos/<name>`, in `state`.
	private static func listed(_ name: String, _ state: Knolo.State) -> ThisMacSource.Listed {
		.init(name: name, state: state, dataDirectory: URL(filePath: "/knolos/\(name)", directoryHint: .isDirectory))
	}

	@Test func onlyVersion1IsRead() async throws {
		await #expect(throws: ThisMacSource.ListFailure.version(2)) { try await Self.read(#"{"v":2,"knolos":[]}"#) }
		for answer in [#"{"knolos":[]}"#, #"{"v":"1","knolos":[]}"#, #"{"v":true,"knolos":[]}"#] {
			await #expect(throws: ThisMacSource.ListFailure.badAnswer, "\(answer)") { try await Self.read(answer) }
		}
		#expect(try await Self.read(#"{"v":1,"knolos":[]}"#) == [])
	}

	@Test(arguments: [
		("running", Knolo.State.running), ("starting", .starting), ("stopped", .stopped), ("notAnswering", .notAnswering),
		("supervisorNotAnswering", .notAnswering), ("unproven", .notAnswering), ("supervisorUnproven", .notAnswering),
		("unknown", .unknown),
	])
	func everyStateKnoloRoamGivesIsReadByItsCode(_ code: String, _ state: Knolo.State) async throws {
		let answer = Self.answer(#"{"name":"dev","state":"\#(code)","port":null,"dataDir":"/knolos/dev"}"#)
		#expect(try await Self.read(answer) == [Self.listed("dev", state)])
	}

	@Test func aStateKnoloRoamHasNoCodeForIsUnknownItsTextsWordsToo() async throws {
		let answer = Self.answer(
			#"{"name":"dev","state":"sleeping","port":1,"dataDir":"/knolos/dev"}"#,
			#"{"name":"test","port":null,"dataDir":"/knolos/test","error":"knolo-roam: it failed"}"#,
			#"{"name":"words","state":"not answering","port":1,"dataDir":"/knolos/words"}"#)
		#expect(
			try await Self.read(answer) == [
				Self.listed("dev", .unknown), Self.listed("test", .unknown), Self.listed("words", .unknown),
			])
	}

	@Test func aKnoloWithoutANameKnoloRoamTakesOrAnAbsoluteDataDirectoryIsLeftOut() async throws {
		// A name Knolo Roam does not take would go into the cover's command.
		let answer = Self.answer(
			#"{"name":"dev","state":"running","port":1}"#,
			#"{"name":"rel","state":"running","port":1,"dataDir":"knolos/rel"}"#,
			#"{"state":"running","port":1,"dataDir":"/knolos/anon"}"#,
			#"{"name":"","state":"running","port":1,"dataDir":"/knolos/empty"}"#,
			#"{"name":"_x","state":"running","port":1,"dataDir":"/knolos/_x"}"#,
			#"{"name":"x; rm -rf ~","state":"running","port":1,"dataDir":"/knolos/x"}"#,
			#"{"name":"\#(String(repeating: "a", count: 33))","state":"running","port":1,"dataDir":"/knolos/long"}"#,
			#"{"name":"test","state":"stopped","port":null,"dataDir":"/knolos/test"}"#)
		#expect(try await Self.read(answer) == [Self.listed("test", .stopped)])
	}

	@Test func aKnoloWhoseDataDirectoryHoldsANulIsLeftOut() async throws {
		// The file system's calls end a path at a NUL: `/tmp\0/other` is `/tmp`.
		let answer = Self.answer(
			#"{"name":"dev","state":"running","port":1,"dataDir":"/tmp\u0000/other"}"#,
			#"{"name":"test","state":"stopped","port":null,"dataDir":"/knolos/test"}"#)
		#expect(try await Self.read(answer) == [Self.listed("test", .stopped)])
	}

	@Test func anAnswerThatIsNoJSONObjectOrLacksItsKnolosIsRefused() async throws {
		for answer in ["", "knolo-roam: no", "[]", #"{"v":1}"#, #"{"v":1,"knolos":{}}"#, #"{"v":1,"knolos":[1]}"#] {
			await #expect(throws: ThisMacSource.ListFailure.badAnswer, "\(answer)") { try await Self.read(answer) }
		}
	}

	/// The home folder the tests give the source: its default Knolo is in `/home/Library/Application Support/Knolo/knolos`.
	private static let home = URL(filePath: "/home", directoryHint: .isDirectory)

	/// The knolo-roam of the payload of `fixture`.
	private static func roam(_ fixture: StandInRuntime) -> KnoloRoamCommand {
		KnoloRoamCommand(.runtime(payload: fixture.payload, copies: RuntimeCopies(root: fixture.root)))
	}

	/// The source on the payload of `fixture`.
	private static func source(_ fixture: StandInRuntime) -> ThisMacSource {
		ThisMacSource(roam: roam(fixture), home: home)
	}

	/// The default Knolo in `state`, in the test's home folder.
	private static func defaultKnolo(_ state: Knolo.State) -> Knolo {
		Knolo(
			id: .defaultKnolo, name: "default", state: state,
			routes: [
				.socket(
					dataDirectory: URL(
						filePath: "/home/Library/Application Support/Knolo/knolos/default", directoryHint: .isDirectory))
			])
	}

	/// Has the stand-in knolo-roam list `knolos`.
	private static func list(_ fixture: StandInRuntime, _ knolos: String...) throws {
		try Data((#"{"v":1,"knolos":["# + knolos.joined(separator: ",") + "]}").utf8).write(to: fixture.listing)
	}

	@Test func itIsLoadingUntilItsFirstAnswer() {
		let source = ThisMacSource(roam: KnoloRoamCommand(.none), home: Self.home)
		#expect(source.listing == .loading)
		#expect(source.title == "This Mac")
	}

	@Test func theDefaultKnoloComesFirstInItsStateThenTheOthersAsListedANameOnce() async throws {
		let fixture = try StandInRuntime()
		defer { fixture.done() }
		try Self.list(
			fixture, #"{"name":"dev","state":"running","port":5,"dataDir":"/knolos/dev"}"#,
			#"{"name":"default","state":"stopped","port":8799,"dataDir":"/elsewhere/default"}"#,
			#"{"name":"test","state":"stopped","port":null,"dataDir":"/knolos/test"}"#,
			#"{"name":"dev","state":"stopped","port":null,"dataDir":"/knolos/dev2"}"#)
		let source = Self.source(fixture)
		await source.refresh()
		#expect(
			source.listing
				== .loaded([Self.defaultKnolo(.stopped), .standIn("dev", .running), .standIn("test", .stopped)]))
	}

	@Test func theDefaultKnoloIsListedAlsoWhenKnoloRoamDoesNot() async throws {
		let fixture = try StandInRuntime()
		defer { fixture.done() }
		try Self.list(fixture, #"{"name":"dev","state":"running","port":5,"dataDir":"/knolos/dev"}"#)
		let source = Self.source(fixture)
		await source.refresh()
		#expect(source.listing == .loaded([Self.defaultKnolo(.unknown), .standIn("dev", .running)]))
	}

	@Test func aFailedRunKeepsTheKnolosBeforeInAFailedListingAGoodAnswerLoads() async throws {
		let fixture = try StandInRuntime()
		defer { fixture.done() }
		try Self.list(fixture, #"{"name":"dev","state":"running","port":5,"dataDir":"/knolos/dev"}"#)
		let source = Self.source(fixture)
		await source.refresh()
		let before = source.listing.knolos
		fixture.touch(fixture.fail)
		try Self.list(fixture)
		await source.refresh()
		guard case .failed(_, let kept) = source.listing else {
			Issue.record("a failed run fails the listing, not \(source.listing)")
			return
		}
		#expect(kept == before)
		try FileManager.default.removeItem(at: fixture.fail)
		await source.refresh()
		#expect(source.listing == .loaded([Self.defaultKnolo(.unknown)]))
	}

	@Test func aBadAnswerKeepsTheKnolosBeforeInAFailedListing() async throws {
		let fixture = try StandInRuntime()
		defer { fixture.done() }
		try Self.list(fixture, #"{"name":"dev","state":"running","port":5,"dataDir":"/knolos/dev"}"#)
		let source = Self.source(fixture)
		await source.refresh()
		let before = source.listing.knolos
		try Data(#"{"v":2,"knolos":[]}"#.utf8).write(to: fixture.listing)
		await source.refresh()
		#expect(source.listing == .failed(why: "\(ThisMacSource.ListFailure.version(2))", before))
	}

	/// The answer of `radius-status` naming `server` and `name` (JSON: a string or null).
	private static func status(_ server: String, name: String = "null") -> String {
		TestKnolo.answered(#"{"status":"signedOut","problem":null,"server":\#(server),"name":\#(name),"settings":"/s"}"#)
	}

	@Test func aRunningKnolosRadiusServerIdIsAskedAndKeptForItOnceStopped() async throws {
		let fixture = try StandInRuntime()
		defer { fixture.done() }
		let defaults = TestDefaults()
		defer { defaults.done() }
		let knolo = try TestKnolo()
		defer { knolo.close() }
		let server = "0b5f2c3e-1a2b-4c3d-8e9f-a0b1c2d3e4f5"
		knolo.answer("radius-status", with: Self.status(#""\#(server)""#))
		let directory = knolo.dataDirectory.path(percentEncoded: false)
		/// The listing's `dev` once Knolo Roam lists it in `state`.
		func dev(_ state: String) async throws -> Knolo? {
			try Self.list(fixture, #"{"name":"dev","state":"\#(state)","port":5,"dataDir":"\#(directory)"}"#)
			let source = ThisMacSource(roam: Self.roam(fixture), home: Self.home, defaults: defaults.defaults)
			await source.refresh()
			return source.listing.knolos.first { $0.name == "dev" }
		}
		#expect(try await dev("running")?.radiusServer == server)
		#expect(knolo.channel.requests == [#"{"kind":"command","name":"radius-status"}"#])
		#expect(try await dev("stopped")?.radiusServer == server, "kept for it once stopped, in a new source too")
		#expect(knolo.channel.requests.count == 1, "a stopped Knolo is not asked")
		knolo.stop()
		#expect(try await dev("running")?.radiusServer == server, "one that could not say keeps what was kept")
	}

	@Test func aKnoloThatSaysItHasNoRadiusServerIdIsForgotten() async throws {
		let fixture = try StandInRuntime()
		defer { fixture.done() }
		let defaults = TestDefaults()
		defer { defaults.done() }
		let knolo = try TestKnolo()
		defer { knolo.close() }
		knolo.answer("radius-status", with: Self.status(#""0b5f2c3e-1a2b-4c3d-8e9f-a0b1c2d3e4f5""#))
		let directory = knolo.dataDirectory.path(percentEncoded: false)
		try Self.list(fixture, #"{"name":"dev","state":"running","port":5,"dataDir":"\#(directory)"}"#)
		let source = ThisMacSource(roam: Self.roam(fixture), home: Self.home, defaults: defaults.defaults)
		await source.refresh()
		#expect(source.listing.knolos.last?.radiusServer != nil)
		knolo.answer("radius-status", with: Self.status("null"))
		await source.refresh()
		#expect(source.listing.knolos.last?.radiusServer == nil)
		knolo.answer("radius-status", with: nil)
		await source.refresh()
		#expect(source.listing.knolos.last?.radiusServer == nil, "nothing kept to keep")
	}

	@Test func aRunningKnoloIsNamedByTheNameItsOwnerGaveItAtRadiusAKnoloThatDoesNotRunByKnoloRoams() async throws {
		let fixture = try StandInRuntime()
		defer { fixture.done() }
		let defaults = TestDefaults()
		defer { defaults.done() }
		let knolo = try TestKnolo()
		defer { knolo.close() }
		let directory = knolo.dataDirectory.path(percentEncoded: false)
		let source = ThisMacSource(roam: Self.roam(fixture), home: Self.home, defaults: defaults.defaults)
		/// The name of the listing's `dev` once Knolo Roam lists it in `state`.
		func dev(_ state: String) async throws -> String? {
			try Self.list(fixture, #"{"name":"dev","state":"\#(state)","port":5,"dataDir":"\#(directory)"}"#)
			await source.refresh()
			return source.listing.knolos.first { $0.id == .local(name: "dev") }?.name
		}
		knolo.answer("radius-status", with: Self.status("null", name: #""Studio""#))
		#expect(try await dev("running") == "Studio")
		knolo.answer("radius-status", with: Self.status("null"))
		#expect(try await dev("running") == "dev", "one that says it has none: its local name")
		knolo.answer("radius-status", with: Self.status("null", name: #""Desk""#))
		#expect(try await dev("running") == "Desk")
		knolo.answer("radius-status", with: nil)
		#expect(try await dev("running") == "Desk", "one that could not say keeps its name")
		#expect(try await dev("stopped") == "dev", "a Knolo that does not run: its local name")
		#expect(try await dev("running") == "dev", "dropped once it stopped")
	}

	@Test func withNoKnoloRoamTheListingFailsWithTheDefaultKnoloListed() async {
		let source = ThisMacSource(roam: KnoloRoamCommand(.none), home: Self.home)
		await source.refresh()
		#expect(source.listing == .failed(why: "\(KnoloRoamCommandError.noKnoloRoam)", [Self.defaultKnolo(.unknown)]))
	}
}

/// The real Knolo Roam of this checkout, from source with `KNOLO_ROAM_NODE`, else the login shell's Node, on a temporary
/// home: a Knolo that started once and stopped (its data folder holds `server/`, as Knolo Roam lists it), one running, and a
/// folder of one never started (left out).
@Suite(.timeLimit(.minutes(2))) @MainActor struct ThisMacSourceRealKnoloRoamTests {
	/// The environment Knolo Roam runs in, with the folder of `KNOLO_ROAM_NODE` first on its `PATH` when that is set.
	///
	/// CI sets `KNOLO_ROAM_NODE` to its pinned Node, which Knolo Roam accepts, as the UI tests take theirs; without it, the
	/// login shell's environment, as a Debug build reads it.
	private static let environment: @Sendable () async -> [String: String] = {
		var environment = ProcessInfo.processInfo.environment
		guard let node = environment["KNOLO_ROAM_NODE"] else { return await LoginEnvironment.read() }
		let folder = URL(filePath: node).deletingLastPathComponent().path
		environment["PATH"] = [folder, environment["PATH"]].compactMap(\.self).joined(separator: ":")
		return environment
	}

	@Test func theCheckoutsKnoloRoamListsTheHomesKnolos() async throws {
		let home = try temporaryDirectory()
		defer { try? FileManager.default.removeItem(at: home) }
		let knolos = Knolo.knolosFolder(home: home)
		/// The data directory of the Knolo `name`, made private as Knolo Roam makes it.
		func data(_ name: String) throws -> URL {
			let folder = knolos.appending(path: name, directoryHint: .isDirectory)
			try FileManager.default.createDirectory(
				at: folder, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
			return folder
		}
		let config = home.appending(path: ".config/knolo/server/dev", directoryHint: .isDirectory)
		try FileManager.default.createDirectory(at: config, withIntermediateDirectories: true)
		try Data(#"{"port":51234}"#.utf8).write(to: config.appending(path: "knolo.json"))
		let dev = try data("dev")
		try FileManager.default.createDirectory(
			at: dev.appending(path: "server", directoryHint: .isDirectory), withIntermediateDirectories: false)
		_ = try data("never")
		let held = try HeldSocket(
			status:
				#"{"kind":"running","pid":4242,"workers":[],"port":51235,"version":"0.0.1","startedAt":1,"failing":[]}"#,
			command: nil, in: try data("live"))
		defer { held.close() }
		let roam = KnoloRoamCommand(.checkout(Checkout.root), home: home, environment: Self.environment)
		// Knolo Roam's first start from source reads its whole module graph from a cold disk: on a CI runner that alone
		// can outlast the list's deadline (`ThisMacSource.deadline`, the app's). One start first, unbounded by it, so
		// the list's own run is what that deadline bounds.
		let warm = try await roam.run(["--version"], deadline: .seconds(90))
		#expect(warm.end == .exited(0), "knolo-roam --version: \(warm.end), \(warm.lastErrorLine ?? "")")
		let source = ThisMacSource(roam: roam, home: home)
		await source.refresh()
		guard case .loaded(let listed) = source.listing else {
			Issue.record("knolo-roam list --json answered: \(source.listing)")
			return
		}
		#expect(listed.map(\.id) == [.defaultKnolo, .local(name: "dev"), .local(name: "live")])
		#expect(listed.map(\.state) == [.unknown, .stopped, .running])
		#expect(
			listed.dropFirst().map(\.routes)
				== [dev, held.directory].map { [.socket(dataDirectory: knoloDataDirectory($0))] })
	}
}
