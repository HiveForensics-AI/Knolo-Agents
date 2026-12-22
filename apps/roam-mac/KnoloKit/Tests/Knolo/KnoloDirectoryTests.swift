// The app's directory of Knolos (KnoloDirectory.swift), on stand-in sources: its Knolos are its sources' merged by identity in
// their order, each in the section of the source that lists it first, a Knolo found by its identity; an own Knolo of the
// Radius account another source's Knolo registered as is that Knolo, named as that source says, its Radius route after its
// own, shown in that source's section only, and its identity (a restored window's) finds that Knolo, where a Knolo shared
// with the account with the same server id stays its own; a merged Knolo is in its first source's
// state unless that source could not tell (unknown, not answering) and another saw it run, then running (a Knolo stopped
// here and online at Radius stopped, offline at Radius telling nothing); nothing refreshes before the launch's end,
// which refreshes every source; once ready, the app becoming active, any menu beginning to track, the Dock's menu
// opening, an ask (`RefreshKnolosAction`) and the end of each of its own starts (the default Knolo's, a named Knolo's made
// later) refresh every source; a request during a run is one more run after it, one at a time. The table's every row is
// KnoloDirectoryStateTests'.

import AppKit
import Foundation
import Testing

@testable import KnoloKit

// In `OnScreen`: the directory follows the app's activation and every menu's tracking, which other suites post.
extension OnScreen {
	@Suite @MainActor struct KnoloDirectoryTests {
		/// A directory of `sources` that is ready: launched, each first refresh ended.
		private func ready(_ sources: [StandInSource]) async throws -> KnoloDirectory {
			let directory = KnoloDirectory(sources: sources)
			directory.launched()
			try await until("the first refreshes ended") { directory.machine.phase == .ready }
			return directory
		}

		@Test func itsKnolosAreItsSourcesMergedByIdentityInTheirOrder() throws {
			let elsewhere = Knolo(
				id: .local(name: "dev"), name: "dev elsewhere", state: .stopped,
				routes: [.socket(dataDirectory: URL(filePath: "/elsewhere/dev", directoryHint: .isDirectory))])
			let first = StandInSource(.loaded([.standIn("default"), .standIn("dev")]))
			let second = StandInSource(.failed(why: "gone", [.standIn("remote"), elsewhere]))
			let directory = KnoloDirectory(sources: [first, second])
			#expect(directory.knolos.map(\.name) == ["default", "dev", "remote"])
			let dev = try #require(directory.knolo(.local(name: "dev")))
			#expect(dev.state == .running, "named and in the state its first source says")
			#expect(dev.routes == Knolo.standIn("dev").routes + elsewhere.routes, "its routes each source's in turn")
			#expect(directory.knolo(.local(name: "test")) == nil)
			#expect(directory.knolos(of: first).map(\.name) == ["default", "dev"])
			#expect(directory.knolos(of: second).map(\.name) == ["remote"], "in the section of its first source only")
		}

		@Test func anOwnKnoloOfTheAccountThatAnotherSourcesKnoloRegisteredAsIsThatKnoloItsIdentityFindingIt() throws {
			let server = "0b5f2c3e-1a2b-4c3d-8e9f-a0b1c2d3e4f5"
			let radius = { (server: String, name: String) in
				let id = Knolo.ID.radius(gateway: "https://radius.example.invalid", organization: "org", server: server)
				return Knolo(id: id, name: name, state: .running, routes: [id.presumedRoute()])
			}
			var dev = Knolo.standIn("dev", .stopped)
			dev.radiusServer = server
			let thisMac = StandInSource(.loaded([.standIn("default"), dev]))
			let account = StandInSource(
				.loaded([radius(server, "dev at Radius"), radius("1c6a3d4f-2b3c-4d4e-9fa0-b1c2d3e4f5a6", "studio")]))
			let directory = KnoloDirectory(sources: [thisMac, account])
			#expect(directory.knolos.map(\.name) == ["default", "dev", "studio"])
			#expect(directory.knolos(of: account).map(\.name) == ["studio"])
			#expect(directory.knolos(of: thisMac).map(\.name) == ["default", "dev"])
			let restored = Knolo.ID.radius(gateway: "https://radius.example.invalid", organization: "org", server: server)
			let one = try #require(directory.knolo(.local(name: "dev")))
			#expect(one.state == .stopped, "named and in the state This Mac says")
			#expect(one.routes == dev.routes + [restored.presumedRoute()], "its socket first, then Radius")
			#expect(one.radiusServer == server)
			#expect(directory.knolo(restored) == one, "its Radius identity finds it")
			let studio = Knolo.ID.radius(
				gateway: "https://radius.example.invalid", organization: "org", server: "1c6a3d4f-2b3c-4d4e-9fa0-b1c2d3e4f5a6")
			#expect(directory.knolo(studio)?.name == "studio", "one This Mac does not list is the Radius Knolo")
			dev.radiusServer = nil
			thisMac.listing = .loaded([.standIn("default"), dev])
			#expect(directory.knolos(of: account).map(\.name) == ["dev at Radius", "studio"], "listed once more")
		}

		@Test func onlyTheAccountsOwnKnoloWithTheServerIDThisMacsKnoloRegisteredAsIsThatKnolo() throws {
			// Radius keeps a server id unique only within an organization: a Knolo shared with the account from another
			// organization may carry the id This Mac's Knolo registered as in the account's.
			let server = "0b5f2c3e-1a2b-4c3d-8e9f-a0b1c2d3e4f5"
			let own = Knolo.ID.radius(gateway: "https://radius.example.invalid", organization: "org", server: server)
			let shared = Knolo.ID.radius(gateway: "https://radius.example.invalid", organization: "org-2", server: server)
			var dev = Knolo.standIn("dev", .stopped)
			dev.radiusServer = server
			let thisMac = StandInSource(.loaded([.standIn("default"), dev]))
			let account = StandInSource(
				.loaded([
					Knolo(id: own, name: "dev at Radius", state: .running, routes: [own.presumedRoute()]),
					Knolo(
						id: shared, name: "lab · Other", state: .running, routes: [shared.presumedRoute()],
						shared: true),
				]))
			let directory = KnoloDirectory(sources: [thisMac, account])
			#expect(directory.knolos(of: account).map(\.name) == ["lab · Other"], "the shared Knolo is not hidden")
			#expect(directory.knolo(own)?.id == .local(name: "dev"), "the account's own is This Mac's")
			let found = try #require(directory.knolo(shared))
			#expect(found.id == shared, "the shared Knolo opens itself, not This Mac's")
			#expect(found.routes == [shared.presumedRoute()])
			// Before Radius lists it (a window restored on it first), the local Knolo's own Radius identity is no Knolo of
			// This Mac's yet, and the shared one none either.
			account.listing = .loading
			#expect(directory.knolo(own) == nil)
			#expect(directory.knolo(shared) == nil)
		}

		@Test func aMergedKnoloIsInTheStateTheSourcesKnowBest() {
			let server = "0b5f2c3e-1a2b-4c3d-8e9f-a0b1c2d3e4f5"
			let id = Knolo.ID.radius(gateway: "https://radius.example.invalid", organization: "org", server: server)
			// This Mac's state, Radius's (online running, offline stopped), the merged Knolo's.
			let table: [(Knolo.State, Knolo.State, Knolo.State)] = [
				(.running, .stopped, .running),
				(.unknown, .running, .running),
				(.notAnswering, .running, .running),
				(.stopped, .running, .stopped),
				(.unknown, .stopped, .unknown),
				(.notAnswering, .stopped, .notAnswering),
				(.starting, .running, .starting),
			]
			for (here, radius, merged) in table {
				var dev = Knolo.standIn("dev", here)
				dev.radiusServer = server
				let directory = KnoloDirectory(sources: [
					StandInSource(.loaded([dev])),
					StandInSource(.loaded([Knolo(id: id, name: "dev", state: radius, routes: [id.presumedRoute()])])),
				])
				#expect(directory.knolo(.local(name: "dev"))?.state == merged, "This Mac \(here), Radius \(radius)")
			}
		}

		@Test func nothingRefreshesBeforeTheLaunchsEndWhichRefreshesEverySource() async throws {
			let sources = [StandInSource(), StandInSource()]
			let directory = KnoloDirectory(sources: sources)
			directory.refresh()
			directory.dockMenuOpened()
			NotificationCenter.default.post(name: NSApplication.didBecomeActiveNotification, object: NSApp)
			postNotification(NSMenu.didBeginTrackingNotification, object: NSMenu()).end()
			// A refresh would have started at once, in a task of the main actor's: let it.
			await Task.yield()
			#expect(sources.map(\.started) == [0, 0])
			directory.launched()
			try await until("every source refreshed") { sources.map(\.ended) == [1, 1] }
		}

		@Test func onceReadyActivationAMenuTheDocksMenuAndAnAskRefreshEverySource() async throws {
			let sources = [StandInSource(), StandInSource()]
			let directory = try await ready(sources)
			NotificationCenter.default.post(name: NSApplication.didBecomeActiveNotification, object: NSApp)
			try await until("activation refreshed") { sources.map(\.ended) == [2, 2] }
			postNotification(NSMenu.didBeginTrackingNotification, object: NSMenu()).end()
			try await until("a menu refreshed") { sources.map(\.ended) == [3, 3] }
			directory.dockMenuOpened()
			try await until("the Dock's menu refreshed") { sources.map(\.ended) == [4, 4] }
			RefreshKnolosAction(directory: directory)()
			try await until("an ask refreshed") { sources.map(\.ended) == [5, 5] }
		}

		@Test func theEndOfEachOfItsOwnStartsRefreshesEverySource() async throws {
			let fixture = try StandInRuntime()
			defer { fixture.done() }
			let localKnolos = fixture.localKnolos()
			let source = StandInSource()
			let directory = KnoloDirectory(sources: [source], localKnolos: localKnolos)
			directory.launched()
			try await until("the first refresh ended") { directory.machine.phase == .ready }
			localKnolos.defaultKnolo.startAsked()
			try await until("the start ended") { localKnolos.defaultKnolo.state == .started }
			try await until("its end refreshed") { source.ended == 2 }
			// A named Knolo's start, made after the directory began following.
			let dev = try #require(localKnolos.start(of: .local(name: "dev")))
			dev.startAsked()
			try await until("dev's start ended") { dev.state == .started }
			try await until("its end refreshed") { source.ended == 3 }
		}

		@Test func aRequestDuringARunIsOneMoreRunAfterItOneAtATime() async throws {
			let source = StandInSource()
			let directory = try await ready([source])
			source.holding = true
			directory.refresh()
			try await until("the run holds") { source.started == 2 }
			directory.refresh()
			directory.dockMenuOpened()
			directory.refresh()
			#expect(source.started == 2, "one run at a time")
			source.releaseWaiting()
			try await until("one more run holds") { source.started == 3 }
			source.release()
			try await until("it ended") { source.ended == 3 && directory.machine.sources == [.idle] }
			#expect(source.mostAtOnce == 1)
		}
	}
}
