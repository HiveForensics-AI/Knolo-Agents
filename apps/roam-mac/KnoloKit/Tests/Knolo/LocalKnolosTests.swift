// The app's starts of this Mac's Knolos (LocalKnolos.swift) over a payload the test makes (StandInRuntime): one start per Knolo
// of this Mac, kept, the default Knolo's made at once; none for a Radius Knolo or a name Knolo Roam does not take. A named Knolo
// starts with `knolo-roam --knolo <name> start` from the same copy of the runtime as the default Knolo (no second copy). A pick
// in a menu starts a Knolo of this Mac that the directory saw stopped, not answering or unknown, switching it on, never
// one running or starting, a Radius Knolo, or any Knolo in a build without a runtime. A switch starts or stops its Knolo
// (`knolo-roam --knolo <name> stop`, plain `knolo-roam stop` for the default Knolo) and is remembered by name: the default Knolo on,
// another off until switched; a launch starts the default Knolo unless switched off (then stopped, for its cover), and at
// login every Knolo switched on. The Stop answer stops each Knolo of This Mac it is given, the choices kept. A build without
// a runtime switches nothing. Followers hear of every start's changes, a start made after they began too, with its Knolo.

import Foundation
import Testing

@testable import KnoloKit

@Suite(.serialized, .timeLimit(.minutes(1))) @MainActor struct LocalKnolosTests {
	/// The stand-in Node's runs of Knolo Roam's `command`, in order, each as its command line: the program and its
	/// arguments.
	private func runs(_ fixture: StandInRuntime, _ command: String) -> [String] {
		fixture.runs.map { $0.components(separatedBy: "|")[0] }.filter { $0.hasSuffix(" \(command)") }
	}

	/// The command line of the copy's Knolo Roam with `arguments`, as the stand-in records it.
	private func roam(_ fixture: StandInRuntime, _ arguments: String) throws -> String {
		let copy = fixture.root.appending(path: try #require(fixture.copies.first), directoryHint: .isDirectory)
		let node = copy.appending(path: "node/bin/node").path(percentEncoded: false)
		return "\(node) \(copy.appending(path: StandInRuntime.roam).path(percentEncoded: false)) \(arguments)"
	}

	@Test func oneStartPerKnoloOfThisMacKeptNoneForARadiusKnoloOrANameKnoloRoamDoesNotTake() throws {
		let fixture = try StandInRuntime()
		defer { fixture.done() }
		let knolos = fixture.localKnolos()
		#expect(knolos.start(of: .defaultKnolo) === knolos.defaultKnolo)
		let dev = try #require(knolos.start(of: .local(name: "dev")))
		#expect(dev.name == "dev")
		#expect(knolos.start(of: .local(name: "dev")) === dev, "kept")
		#expect(knolos.start(of: .radius(gateway: "https://radius.example.invalid", organization: "o", server: "s")) == nil)
		#expect(knolos.start(of: .local(name: "x; rm")) == nil)
	}

	@Test func aNamedKnoloStartsWithItsNameFromTheDefaultKnolosCopy() async throws {
		let fixture = try StandInRuntime()
		defer { fixture.done() }
		let knolos = fixture.localKnolos()
		knolos.defaultKnolo.startAsked()
		try await until("the default Knolo started") { knolos.defaultKnolo.state == .started }
		let dev = try #require(knolos.start(of: .local(name: "dev")))
		dev.startAsked()
		try await until("dev started") { dev.state == .started }
		#expect(runs(fixture, "start") == [try roam(fixture, "start"), try roam(fixture, "--knolo dev start")])
		#expect(fixture.copies.count == 1, "one copy for both")
	}

	@Test func aPickStartsAKnoloOfThisMacThatDoesNotRunOrStart() async throws {
		let fixture = try StandInRuntime()
		defer { fixture.done() }
		let knolos = fixture.localKnolos()
		for state: Knolo.State in [.running, .starting] {
			knolos.picked(.standIn("up", state))
		}
		knolos.picked(
			Knolo(id: .radius(gateway: "g", organization: "o", server: "s"), name: "s", state: .stopped, routes: []))
		for (name, state) in [("off", Knolo.State.stopped), ("mute", .notAnswering), ("new", .unknown)] {
			knolos.picked(.standIn(name, state))
			let start = try #require(knolos.start(of: .local(name: name)))
			try await until("\(name) started") { start.state == .started }
		}
		#expect(knolos.start(of: .local(name: "up"))?.state == .idle, "a running or starting Knolo is not started")
		#expect(runs(fixture, "start").count == 3)
	}

	@Test func aBuildWithoutARuntimeStartsNoKnoloOnAPick() async throws {
		let fixture = try StandInRuntime()
		defer { fixture.done() }
		let knolos = fixture.localKnolos(payload: false)
		#expect(!knolos.canStart)
		knolos.picked(.standIn("dev", .stopped))
		#expect(knolos.start(of: .local(name: "dev"))?.state == .idle)
	}

	@Test func aSwitchStartsOrStopsTheKnoloAndIsRememberedByName() async throws {
		let fixture = try StandInRuntime()
		defer { fixture.done() }
		let knolos = fixture.localKnolos()
		#expect(knolos.isSwitchedOn("default"), "on until switched off")
		#expect(!knolos.isSwitchedOn("dev"), "off until switched on")
		knolos.switchOn(.local(name: "dev"))
		let dev = try #require(knolos.start(of: .local(name: "dev")))
		try await until("dev started") { dev.state == .started }
		#expect(knolos.isSwitchedOn("dev"))
		knolos.switchOff(.local(name: "dev"))
		#expect(dev.state == .stopping)
		try await until("dev stopped") { dev.state == .stopped }
		knolos.switchOff(.defaultKnolo)
		try await until("the default Knolo stopped") { knolos.defaultKnolo.state == .stopped }
		#expect(runs(fixture, "stop") == [try roam(fixture, "--knolo dev stop"), try roam(fixture, "stop")])
		let again = fixture.localKnolos()
		#expect(!again.isSwitchedOn("dev"), "kept")
		#expect(!again.isSwitchedOn("default"), "kept")
		#expect(!again.anySwitchedOn)
	}

	@Test func aPickOfAKnoloThatDoesNotRunSwitchesItOn() async throws {
		let fixture = try StandInRuntime()
		defer { fixture.done() }
		let knolos = fixture.localKnolos()
		knolos.picked(.standIn("dev", .stopped))
		#expect(knolos.isSwitchedOn("dev"))
		knolos.picked(.standIn("up", .running))
		#expect(!knolos.isSwitchedOn("up"), "used as it is")
		let dev = try #require(knolos.start(of: .local(name: "dev")))
		try await until("dev started") { dev.state == .started }
	}

	@Test func aLaunchStartsTheDefaultKnoloUnlessSwitchedOffAndAtLoginEveryKnoloSwitchedOn() async throws {
		let fixture = try StandInRuntime()
		defer { fixture.done() }
		fixture.defaults.set(["dev": true, "old": false], forKey: LocalKnolos.switchedOnKey)
		var knolos = fixture.localKnolos()
		knolos.launched(login: false)
		try await until("the default Knolo started") { knolos.defaultKnolo.state == .started }
		#expect(runs(fixture, "start") == [try roam(fixture, "start")], "the default Knolo alone")
		knolos = fixture.localKnolos()
		knolos.launched(login: true)
		let dev = try #require(knolos.start(of: .local(name: "dev")))
		try await until("dev started") { dev.state == .started }
		#expect(knolos.start(of: .local(name: "old"))?.state == .idle, "switched off: not started")
		fixture.defaults.set(["default": false], forKey: LocalKnolos.switchedOnKey)
		knolos = fixture.localKnolos()
		#expect(!knolos.anySwitchedOn)
		knolos.launched(login: false)
		#expect(knolos.defaultKnolo.state == .stopped, "left off: its cover offers Start Knolo")
	}

	@Test func theStopAnswerStopsEachKnoloOfThisMacGivenItsChoiceKept() async throws {
		let fixture = try StandInRuntime()
		defer { fixture.done() }
		let knolos = fixture.localKnolos()
		knolos.switchOn(.local(name: "dev"))
		let dev = try #require(knolos.start(of: .local(name: "dev")))
		try await until("dev started") { dev.state == .started }
		let radius = Knolo(
			id: .radius(gateway: "g", organization: "o", server: "s"), name: "s", state: .running, routes: [])
		await knolos.stop([.standIn("default"), .standIn("dev"), radius])
		#expect(knolos.defaultKnolo.state == .stopped)
		#expect(dev.state == .stopped)
		#expect(Set(runs(fixture, "stop")) == [try roam(fixture, "stop"), try roam(fixture, "--knolo dev stop")])
		#expect(knolos.isSwitchedOn("dev"), "for now: the choice stays")
	}

	@Test func aBuildWithoutARuntimeSwitchesNothing() async throws {
		let fixture = try StandInRuntime()
		defer { fixture.done() }
		let knolos = fixture.localKnolos(payload: false)
		knolos.switchOn(.local(name: "dev"))
		knolos.switchOff(.defaultKnolo)
		#expect(!knolos.isSwitchedOn("dev"))
		#expect(knolos.isSwitchedOn("default"))
		#expect(knolos.start(of: .local(name: "dev"))?.state == .idle)
		#expect(knolos.defaultKnolo.state == .idle)
	}

	@Test func followersHearOfEveryStartWithItsKnolo() async throws {
		let fixture = try StandInRuntime()
		defer { fixture.done() }
		let knolos = fixture.localKnolos(payload: false)
		var told: [String] = []
		let follower = knolos.follow { told.append("\($0.name) \($1)") }
		defer { knolos.unfollow(follower) }
		knolos.defaultKnolo.startAsked()
		try await until("settled") { knolos.defaultKnolo.state == .unavailable }
		let dev = try #require(knolos.start(of: .local(name: "dev")))
		dev.startAsked()
		try await until("settled") { dev.state == .unavailable }
		#expect(told == ["default checking", "default unavailable", "dev checking", "dev unavailable"])
	}
}
