// The start's model (LocalKnolo.swift) with a payload the test makes, whose Node is a stand-in script: it records how it
// is run and acts as `node --version` and as `knolo-roam start` (holding, failing or succeeding as the test says). A
// running Knolo is used as it is, nothing copied or run; with none, the copy's Node runs once, then `knolo-roam start` with
// the copy's Knolo Roam, the default Knolo (no `--dir`, no `--knolo`), in the login environment the model is given with the
// app's home folder as `HOME`, from the home folder, its standard output (an owner link) never read; the copy's Node,
// never the payload's; a Knolo that is only starting is left to `knolo-roam start`; a `knolo-roam start` that cannot be spawned
// fails as not spawned; a failed start keeps Knolo Roam's last line and the log it names, and Try Again starts anew; a
// start past its deadline is ended and fails; an ask while a start runs is that start; a payload that differs from its
// manifest starts nothing; a bundle without a payload starts nothing; followers are told each change in the order they
// began. Knolo Roam runs on the default Knolo plainly, on another with `--knolo <name>`; a stop runs the copy's `knolo-roam stop`
// in the app's own environment and returns once it ended, after which the Knolo starts again when asked.

import Foundation
import Testing

@testable import KnoloKit

@Suite(.serialized, .timeLimit(.minutes(1))) @MainActor struct LocalKnoloTests {
	/// How the stand-in records the copy's Node: its `--version`, and its `knolo-roam start` of the copy's Knolo Roam with
	/// `arguments`, from the home folder, in the login environment, its standard output on `/dev/null`.
	private func runs(_ fixture: StandInRuntime, starting arguments: String) throws -> [String] {
		let copy = fixture.root.appending(path: try #require(fixture.copies.first), directoryHint: .isDirectory)
		let node = copy.appending(path: "node/bin/node").path(percentEncoded: false)
		let roam = copy.appending(path: StandInRuntime.roam).path(percentEncoded: false)
		let home = URL.homeDirectory.path(percentEncoded: false)
		let cwd = home.hasSuffix("/") ? String(home.dropLast()) : home
		return ["\(node) --version", "\(node) \(roam) start\(arguments)|cwd=\(cwd)|mark=login|out=Character Device"]
	}

	/// Waits until `knolo` settled: no start under way.
	private func settled(_ knolo: LocalKnolo) async throws {
		try await until("the start settled") { knolo.state != .idle && !knolo.state.isStarting }
	}

	@Test func aRunningKnoloIsUsedAsItIsNothingCopiedOrRun() async throws {
		let fixture = try StandInRuntime()
		defer { fixture.done() }
		let held = try HeldSocket(
			status:
				#"{"kind":"running","pid":4242,"workers":[],"port":8789,"version":"0.0.1","startedAt":1,"failing":[]}"#,
			command: nil)
		defer { held.close() }
		let knolo = fixture.localKnolo(held.directory)
		knolo.startAsked()
		try await settled(knolo)
		#expect(knolo.state == .attached)
		#expect(fixture.copies == [])
		#expect(fixture.runs == [])
	}

	@Test func withNoKnoloTheCopysNodeRunsOnceThenKnoloRoamStartsTheDefaultKnoloWithoutDir() async throws {
		let fixture = try StandInRuntime()
		defer { fixture.done() }
		let knolo = fixture.localKnolo()
		knolo.startAsked()
		try await settled(knolo)
		#expect(knolo.state == .started)
		#expect(fixture.copies.count == 1, "the payload's copy, under its key")
		let expected = try runs(fixture, starting: "")
		#expect(fixture.runs == expected, "the copy's Node, never the payload's")
	}

	@Test func knoloRoamStartRunsWithTheAppsHomeFolderAsHome() async throws {
		// The app finds the default Knolo under its home folder (`CFFIXED_USER_HOME` moves it), Knolo Roam under `HOME`.
		let fixture = try StandInRuntime()
		defer { fixture.done() }
		let knolo = fixture.localKnolo(environment: ["PATH": "/usr/bin:/bin", "KNOLO_TEST_MARK": "login", "HOME": "/elsewhere"])
		knolo.startAsked()
		try await settled(knolo)
		#expect(knolo.state == .started)
		#expect(fixture.homes == [KnoloRoamCommandTests.home], "the app's home, not the login shell's HOME")
	}

	@Test func aKnoloThatIsOnlyStartingIsLeftToKnoloRoamStart() async throws {
		let fixture = try StandInRuntime()
		defer { fixture.done() }
		let held = try HeldSocket(status: #"{"kind":"starting","pid":4242,"workers":[]}"#, command: nil)
		defer { held.close() }
		let knolo = fixture.localKnolo(held.directory)
		knolo.startAsked()
		try await settled(knolo)
		#expect(knolo.state == .started)
		#expect(fixture.runs.count == 2, "knolo-roam start ran: it waits for a starting Knolo itself")
	}

	@Test func aFailedStartShowsKnoloRoamsLineAndTheLogItNamesAndTryAgainStartsAnew() async throws {
		let fixture = try StandInRuntime()
		defer { fixture.done() }
		fixture.touch(fixture.fail)
		let knolo = fixture.localKnolo()
		knolo.startAsked()
		try await settled(knolo)
		#expect(
			knolo.state
				== .failed(
					.roam(
						line: "knolo-roam: the server did not start: it exited; see /tmp/knolo roam test/logs/server.log",
						log: URL(filePath: "/tmp/knolo roam test/logs/server.log"))))
		try FileManager.default.removeItem(at: fixture.fail)
		knolo.startAsked()
		try await settled(knolo)
		#expect(knolo.state == .started)
		#expect(fixture.copies.count == 1, "the copy reused")
		#expect(fixture.runs.filter { $0.contains(" start|") }.count == 2)
	}

	@Test func aStartPastItsDeadlineIsEndedAndFails() async throws {
		let fixture = try StandInRuntime()
		defer { fixture.done() }
		fixture.touch(fixture.hold)
		let knolo = fixture.localKnolo(startDeadline: .milliseconds(300))
		knolo.startAsked()
		try await settled(knolo)
		#expect(knolo.state == .failed(.timedOut))
	}

	@Test func aKnoloRoamStartThatCannotBeSpawnedFailsAsNotSpawned() async throws {
		let fixture = try StandInRuntime()
		defer { fixture.done() }
		// A login environment over `ARG_MAX` (the most for arguments and environment together), with a margin:
		// `posix_spawn` of the start fails with E2BIG, while the warm, in the app's own environment, runs.
		let size = Int(sysconf(_SC_ARG_MAX)) + 4096
		let oversized = ["PATH": "/usr/bin:/bin", "KNOLO_TEST_OVERSIZED": String(repeating: "x", count: size)]
		let knolo = fixture.localKnolo(environment: oversized)
		knolo.startAsked()
		try await settled(knolo)
		#expect(knolo.state == .failed(.notSpawned))
		#expect(fixture.runs.count == 1, "Node ran once, knolo-roam start never")
	}

	@Test func anAskWhileAStartRunsIsThatStart() async throws {
		let fixture = try StandInRuntime()
		defer { fixture.done() }
		fixture.touch(fixture.hold)
		let knolo = fixture.localKnolo()
		knolo.startAsked()
		knolo.startAsked()
		try await until("knolo-roam start runs") { fixture.runs.count == 2 }
		knolo.startAsked()
		#expect(knolo.state == .starting)
		try FileManager.default.removeItem(at: fixture.hold)
		try await settled(knolo)
		#expect(knolo.state == .started)
		#expect(fixture.runs.filter { $0.contains(" start|") }.count == 1)
	}

	@Test func aPayloadThatDiffersFromItsManifestStartsNothing() async throws {
		let fixture = try StandInRuntime(differing: true)
		defer { fixture.done() }
		let knolo = fixture.localKnolo()
		knolo.startAsked()
		try await settled(knolo)
		#expect(knolo.state == .failed(.copy))
		#expect(fixture.copies == [])
		#expect(fixture.runs == [])
	}

	@Test func aBundleWithoutAPayloadStartsNothing() async throws {
		let fixture = try StandInRuntime()
		defer { fixture.done() }
		let knolo = fixture.localKnolo(payload: false)
		knolo.startAsked()
		try await settled(knolo)
		#expect(knolo.state == .unavailable)
		#expect(fixture.copies == [])
		#expect(fixture.runs == [])
	}

	@Test func knoloRoamRunsOnTheDefaultKnoloPlainlyOnAnotherWithItsName() {
		let copy = RuntimeCopy(
			key: "k", directory: URL(filePath: "/r/k", directoryHint: .isDirectory),
			build: RuntimeBuild(commit: "c", committedAt: .now, node: "v26.13.1"))
		let roam = copy.roam.path(percentEncoded: false)
		#expect(LocalKnolo.arguments(copy, "default", "start") == [roam, "start"])
		#expect(LocalKnolo.arguments(copy, "default", "stop") == [roam, "stop"])
		#expect(LocalKnolo.arguments(copy, "dev", "start") == [roam, "--knolo", "dev", "start"])
	}

	@Test func aStopRunsTheCopysKnoloRoamStopInTheAppsEnvironmentAndReturnsOnceItEnded() async throws {
		let fixture = try StandInRuntime()
		defer { fixture.done() }
		let knolo = fixture.localKnolo()
		await knolo.stop()
		#expect(knolo.state == .stopped)
		let run = try #require(fixture.runs.last)
		#expect(run.components(separatedBy: "|")[0].hasSuffix(" stop"))
		#expect(run.contains("|mark=|"), "the app's own environment, not the login shell's")
		knolo.startAsked()
		try await settled(knolo)
		#expect(knolo.state == .started, "started again")
	}

	@Test func followersAreToldEachChangeInTheOrderTheyBegan() async throws {
		let fixture = try StandInRuntime()
		defer { fixture.done() }
		let knolo = fixture.localKnolo(payload: false)
		var told: [String] = []
		let first = knolo.follow { told.append("first \($0)") }
		_ = knolo.follow { told.append("second \($0)") }
		knolo.startAsked()
		try await settled(knolo)
		knolo.unfollow(first)
		knolo.startAsked()
		try await settled(knolo)
		#expect(
			told == [
				"first checking", "second checking", "first unavailable", "second unavailable", "second checking",
				"second unavailable",
			])
	}
}
