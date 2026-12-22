// The launch's steps (KnoloAppDelegate.swift), with the move's alerts, relaunch and quit answered by the test, an updater
// of a bundle of the test's own, a Knolo with no payload in a folder of the test's and a directory of a stand-in source:
// from a writable volume the updater starts, then the Knolo, nothing offered, and with no updater only the Knolo; from a
// read-only one the person is asked first, and Not Now, a move that fails and a relaunch that fails start the Knolo but
// never the updater; the directory loads once the Knolo's start was asked; a move that relaunches quits, starting
// nothing and loading nothing. The Dock's menu lists the directory's Knolos, and its opening refreshes the directory. The
// default Knolo's coming up reads its Radius sign-in for the menu bar item, before any menu opens.

import AppKit
import Foundation
import Testing

@testable import KnoloKit

@Suite(.serialized, .timeLimit(.minutes(1))) @MainActor struct KnoloAppDelegateTests {
	/// How the launch goes.
	enum Launch: String, CaseIterable {
		case writable, writableWithoutUpdater, declined, moveFailed, relaunchFailed, moved

		/// Whether the app runs from a read-only volume.
		var readOnly: Bool {
			switch self {
			case .writable, .writableWithoutUpdater: false
			case .declined, .moveFailed, .relaunchFailed, .moved: true
			}
		}

		/// What happens, in order: the move's actions, and the Knolo's start with the updater as it was then.
		var happens: [String] {
			switch self {
			case .writable: ["Knolo started, updater started"]
			case .writableWithoutUpdater: ["Knolo started, no updater"]
			case .declined: ["offered", "Knolo started, updater not started"]
			case .moveFailed: ["offered", "told", "Knolo started, updater not started"]
			case .relaunchFailed: ["offered", "relaunched", "told", "Knolo started, updater not started"]
			case .moved: ["offered", "relaunched", "quit"]
			}
		}
	}

	/// A move that is refused.
	private struct Refused: Error {}

	/// The updater of `bundle`, which has a feed.
	private static func updater(of bundle: Bundle) throws -> Updater {
		try #require(Updater(bundle: bundle))
	}

	@Test(arguments: Launch.allCases)
	func `the updater starts only where the app stays unasked, before the Knolo, and nothing starts once the app moved`(
		launch: Launch
	) async throws {
		let folder = FileManager.default.temporaryDirectory.appending(path: "launch-\(UUID().uuidString)")
			.resolvingSymlinksInPath()
		defer { try? FileManager.default.removeItem(at: folder) }
		let app = folder.appending(path: "volume/Knolo Roam.app", directoryHint: .isDirectory)
		let applications = folder.appending(path: "Applications", directoryHint: .isDirectory)
		try FileManager.default.createDirectory(at: app.appending(path: "Contents"), withIntermediateDirectories: true)
		try FileManager.default.createDirectory(at: applications, withIntermediateDirectories: true)
		try await withUpdaterBundle(UpdaterInfo.startable) { bundle in
			var happened: [String] = []
			let updater: Updater? =
				switch launch {
				case .writableWithoutUpdater: nil
				case .writable, .declined, .moveFailed, .relaunchFailed, .moved: try Self.updater(of: bundle)
				}
			let move = AppMove(
				actions: AppMove.Actions(
					offer: {
						happened.append("offered")
						return launch != .declined
					},
					tellFailed: { _ in happened.append("told") },
					relaunch: { _, _ in
						happened.append("relaunched")
						if launch == .relaunchFailed { throw Refused() }
					},
					quit: { happened.append("quit") }),
				folder: {
					if launch == .moveFailed { throw Refused() }
					return applications
				})
			let copies = RuntimeCopies(root: folder.appending(path: "copies", directoryHint: .isDirectory))
			let choices = TestDefaults()
			defer { choices.done() }
			let localKnolos = LocalKnolos(defaults: choices.defaults) {
				LocalKnolo(name: $0, dataDirectory: folder, payload: nil, copies: copies)
			}
			let localKnolo = localKnolos.defaultKnolo
			let source = StandInSource()
			let directory = KnoloDirectory(sources: [source])
			let defaults = TestDefaults()
			defer { defaults.done() }
			let follower = localKnolo.follow { _ in
				guard !happened.contains(where: { $0.hasPrefix("Knolo started") }) else { return }
				let started = updater.map { $0.canCheckForUpdates ? "updater started" : "updater not started" }
				happened.append("Knolo started, \(started ?? "no updater")")
			}
			defer { localKnolo.unfollow(follower) }
			let delegate = KnoloAppDelegate.standIn(
				localKnolos: localKnolos, directory: directory, appMove: move, updater: updater, defaults: defaults.defaults)
			delegate.launch(app, readOnly: launch.readOnly)
			try await until("the launch's steps ended") {
				happened.last.map { $0.hasPrefix("Knolo") || $0 == "quit" } == true
			}
			#expect(happened == launch.happens)
			if launch == .moved {
				#expect(directory.machine.phase == .waiting, "nothing loads")
			} else {
				#expect(directory.machine.phase != .waiting, "the directory loads")
				try await until("the first refresh ended") { source.ended >= 1 }
			}
			#expect((updater?.canCheckForUpdates ?? false) == (launch == .writable), "the updater started")
		}
	}

	@Test func theDefaultKnolosComingUpReadsItsRadiusSignIn() async throws {
		let knolo = try TestKnolo()
		defer { knolo.close() }
		knolo.actAsRadiusKnolo()
		knolo.approveRadiusSignIn(organization: "Knolo")
		let folder = try temporaryDirectory()
		defer { try? FileManager.default.removeItem(at: folder) }
		let copies = RuntimeCopies(root: folder)
		let choices = TestDefaults()
		defer { choices.done() }
		let localKnolos = LocalKnolos(defaults: choices.defaults) {
			LocalKnolo(name: $0, dataDirectory: knolo.dataDirectory, payload: nil, copies: copies)
		}
		let defaults = TestDefaults()
		defer { defaults.done() }
		let delegate = KnoloAppDelegate.standIn(
			localKnolos: localKnolos, directory: KnoloDirectory(sources: []), appMove: AppMove(), updater: nil,
			defaults: defaults.defaults)
		localKnolos.defaultKnolo.startAsked()
		try await until("read") {
			delegate.radiusAccount.account == .signedIn(organization: "Knolo")
		}
	}

	@Test func theDocksMenuListsTheKnolosAndItsOpeningRefreshesTheDirectory() async throws {
		let folder = try temporaryDirectory()
		defer { try? FileManager.default.removeItem(at: folder) }
		let copies = RuntimeCopies(root: folder)
		let choices = TestDefaults()
		defer { choices.done() }
		let localKnolos = LocalKnolos(defaults: choices.defaults) {
			LocalKnolo(name: $0, dataDirectory: folder, payload: nil, copies: copies)
		}
		let source = StandInSource(.loaded([.standIn("default"), .standIn("dev")]))
		let directory = KnoloDirectory(sources: [source])
		directory.launched()
		try await until("the directory ready") { directory.machine.phase == .ready }
		let defaults = TestDefaults()
		defer { defaults.done() }
		let delegate = KnoloAppDelegate.standIn(
			localKnolos: localKnolos, directory: directory, appMove: AppMove(), updater: nil, defaults: defaults.defaults)
		let menu = try #require(delegate.applicationDockMenu(NSApplication.shared))
		try await until("the menu lists the Knolos and the directory refreshed") {
			menu.update()
			return menu.items.map(\.title).filter { ["default", "dev"].contains($0) } == ["default", "dev"]
				&& source.ended >= 2
		}
	}
}
