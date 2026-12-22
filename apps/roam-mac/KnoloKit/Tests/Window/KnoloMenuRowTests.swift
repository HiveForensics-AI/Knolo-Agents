// A Knolo's row in the menu bar item's menu (KnoloMenuRow.swift), as tables. What VoiceOver and its help say of the Knolo's
// state: "Starting" while the app's start runs, "Stopping" while its stop runs, else the state's words. A row opens its
// Knolo but for a stopped Knolo with no switch (the Radius account's, offline), which VoiceOver calls offline, and a Knolo the
// app cannot show: their rows are disabled. A Knolo of This Mac's switch: while the app's start runs it shows on, while
// its stop runs off, and otherwise whether something runs the Knolo as the directory saw it (running, starting, not
// answering: on; stopped, unknown: off). In a build that starts no Knolo its help is the command that switches it in
// Terminal, `knolo-roam [--knolo <name>]` to start it and with `stop` to stop it; where the app starts Knolos, it has none. And
// what a row and its switch say of its Knolo, shown and read as VoiceOver reads them (below).

import AppKit
import Foundation
import SwiftUI
import Testing

@testable import KnoloKit

@Suite struct KnoloMenuRowTests {
	private static let copy = RuntimeCopy(
		key: String(repeating: "a", count: 64), directory: URL(filePath: "/tmp/runtime/aaaa"),
		build: try! JSONDecoder.iso8601.decode(
			RuntimeBuild.self,
			from: Data(#"{"commit":"c","committedAt":"2026-12-09T00:00:00Z","node":"v26.13.1"}"#.utf8)))

	/// Every state of the app's start, and where the switch shows it: on, off, or as the directory says (nil).
	private static let starts: [(start: LocalKnoloState, shows: Bool?)] = [
		(.idle, nil), (.checking, true), (.attached, nil), (.copying, true), (.warming(copy, environment: [:]), true),
		(.starting, true), (.started, nil), (.failed(.timedOut), nil), (.unavailable, nil), (.stopping, false),
		(.stopped, nil),
	]

	/// Every state the directory says, and whether something runs the Knolo in it.
	private static let states: [(state: Knolo.State, on: Bool)] = [
		(.running, true), (.starting, true), (.notAnswering, true), (.stopped, false), (.unknown, false),
	]

	@Test func aRowOpensItsKnoloButAStoppedKnoloWithNoSwitchAndAKnoloTheAppCannotShowAreDisabled() {
		for state in [Knolo.State.running, .starting, .notAnswering, .stopped, .unknown] {
			var knolo = Knolo(id: .local(name: "dev"), name: "dev", state: state, routes: [])
			#expect(KnoloMenuRow.opens(knolo, switched: true), "switched, \(state)")
			#expect(KnoloMenuRow.opens(knolo, switched: false) == (state != .stopped), "no switch, \(state)")
			knolo.showable = false
			#expect(!KnoloMenuRow.opens(knolo, switched: false), "cannot show, \(state)")
		}
	}

	@Test func voiceOverAndTheHelpSayAStartOrStopUnderWayElseTheStateAStoppedKnoloWithNoSwitchOffline() {
		for (start, shows) in Self.starts {
			for (state, _) in Self.states {
				let expected =
					switch (start, shows) {
					case (.stopping, _): "Stopping"
					case (_, true?): "Starting"
					default: state.words
					}
				#expect(KnoloMenuRow.value(state, start: start, switched: true) == expected, "\(start) \(state)")
			}
		}
		for (state, _) in Self.states {
			#expect(
				KnoloMenuRow.value(state, start: nil, switched: false) == (state == .stopped ? "Offline" : state.words),
				"no switch, \(state)")
		}
	}

	@Test func theSwitchShowsWhereTheStartOrStopGoesElseWhetherSomethingRunsTheKnolo() {
		for (start, shows) in Self.starts {
			for (state, on) in Self.states {
				#expect(KnoloSwitch.isOn(state, start) == (shows ?? on), "\(start) \(state)")
			}
		}
	}

	@Test func inABuildThatStartsNoKnoloTheHelpIsTheCommandThatSwitchesIt() {
		#expect(KnoloSwitch.help(.local(name: "dev"), on: false, canStart: false) == "knolo-roam --knolo dev")
		#expect(KnoloSwitch.help(.local(name: "dev"), on: true, canStart: false) == "knolo-roam --knolo dev stop")
		#expect(KnoloSwitch.help(.defaultKnolo, on: true, canStart: false) == "knolo-roam stop")
		#expect(KnoloSwitch.help(.defaultKnolo, on: false, canStart: true) == nil)
	}
}

// What a row says of its Knolo, read as VoiceOver reads it: the listed Knolo's name (a Radius Knolo's as Radius names it, a Knolo
// of This Mac's the name its owner gave it at Radius), its id's only while the directory does not list it. In
// `OnScreen`: the rows are shown in windows of their own, and the accessibility tree is the app's.
extension OnScreen {
	@Suite @MainActor struct KnoloMenuRowNameTests {
		/// What VoiceOver reads of the row of `id`, of `directory`'s Knolos, shown in a window of its own: its elements'
		/// labels (the row's, and its switch's), once SwiftUI built `elements` of them.
		private static func read(
			_ id: Knolo.ID, in directory: KnoloDirectory, localKnolos: LocalKnolos, elements: Int
		) async throws -> [String] {
			let row = NSHostingView(
				rootView: KnoloMenuRow(
					id: id, directory: directory, localKnolos: localKnolos, highlight: MenuRowHighlight(), open: {}))
			row.setFrameSize(NSSize(width: 280, height: KnoloMenuRow.height))
			let window = NSWindow(contentRect: row.frame, styleMask: .borderless, backing: .buffered, defer: false)
			window.isReleasedWhenClosed = false
			defer { window.close() }
			window.contentView = row
			window.orderFrontRegardless()
			return try await withAccessibilityTree {
				try await until("the row's elements built") { row.accessibilityLabels.count == elements }
				return row.accessibilityLabels
			}
		}

		@Test func aRowAndItsSwitchSayTheListedKnolosNameItsIdsOnlyWhileUnlisted() async throws {
			let fixture = try StandInRuntime()
			defer { fixture.done() }
			let localKnolos = fixture.localKnolos()
			let server = "61b8414f-a900-4521-8c44-6d68aac007c8"
			let radius = Knolo.ID.radius(gateway: "https://radius.example.invalid", organization: "org", server: server)
			// A Knolo of This Mac named by the name its owner gave it at Radius (ThisMacSource.swift).
			let studio = Knolo(id: .local(name: "dev"), name: "Studio", state: .running, routes: Knolo.standIn("dev").routes)
			let directory = KnoloDirectory(sources: [
				StandInSource(.loaded([studio])),
				StandInSource(.loaded([Knolo(id: radius, name: "Christian’s MacBook Air", state: .running, routes: [])])),
			])
			#expect(
				try await Self.read(radius, in: directory, localKnolos: localKnolos, elements: 1) == [
					"Christian’s MacBook Air"
				],
				"a Radius Knolo's as Radius names it, not its server id's")
			#expect(
				try await Self.read(.local(name: "dev"), in: directory, localKnolos: localKnolos, elements: 2)
					== ["Studio", "Studio"], "the row and its switch: the name its owner gave it")
			#expect(
				try await Self.read(.local(name: "gone"), in: directory, localKnolos: localKnolos, elements: 2)
					== ["gone", "gone"], "unlisted: its id's")
		}
	}
}
