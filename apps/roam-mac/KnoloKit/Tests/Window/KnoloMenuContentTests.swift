// The menus of Knolos' content (KnoloMenuContent.swift), drawn by AppKit from SwiftUI as the Dock's is (`NSHostingMenu`), in
// every menu it fills (the switcher, the Dock's): a section per source in the directory's order, its header the
// source's title, then a line while it has no answer yet or its last refresh failed and its Knolos by name, a separator
// only between sources; in the switcher the window's Knolo checked, in the Dock's none. A source's account signed out
// offers its sign-in; one not offered Knolos or unavailable is left out; an own Knolo of the account that This Mac's Knolo
// registered as is This Mac's only; the Knolos shared with the account follow its own under "Shared with you"; a Knolo the
// app cannot show is disabled, with its line. The switcher shows each Knolo's state dot, shown also where macOS hides menu
// items' images (macOS 27), its words for accessibility; the Dock's shows no image, the state a line under the name
// while the Knolo does not run (none while it runs or its state is unknown; the can't-show line for a Knolo the app cannot
// show), and the state's words for accessibility in every case. A pick with ⌥ held, by its own event, opens a new
// window, without it where the menu opens Knolos. A pick of a stopped Knolo of this Mac starts it, in every menu; a pick of a
// running one starts nothing.

import AppKit
import SwiftUI
import Testing

@testable import KnoloKit

@Suite(.timeLimit(.minutes(1)), .app) @MainActor struct KnoloMenuContentTests {
	/// A source titled `title` listing `listing`.
	private static func source(_ title: String, _ listing: KnoloListing) -> StandInSource {
		let source = StandInSource(listing)
		source.title = title
		return source
	}

	/// The directory of three sources: one loaded, one loading, one failed with the Knolos it had.
	private static func directory() -> KnoloDirectory {
		KnoloDirectory(sources: [
			source("This Mac", .loaded([.standIn("default"), .standIn("dev", .stopped)])),
			source("Loading", .loading),
			source("Failed", .failed(why: "gone", [.standIn("old")])),
		])
	}

	/// Every menu the content fills, with its pick: the switcher's on the window's Knolo `windowKnolo`, the Dock's opening
	/// the Knolo.
	private static func menus(windowKnolo: Knolo.ID = .defaultKnolo) -> [(pick: KnoloMenuContent.Pick, menu: KnoloMenuContent.Menu)] {
		[(.window(.constant(windowKnolo)), .switcher), (.open(nil, .existingOrNew), .dock)]
	}

	/// The menu AppKit draws of the Knolos of `directory` in `menu`, picked with `pick`, once SwiftUI filled it with an
	/// item titled `filled`.
	private static func drawn(
		_ directory: KnoloDirectory, _ pick: KnoloMenuContent.Pick, _ menu: KnoloMenuContent.Menu, filled: String
	) async throws -> NSMenu {
		let drawn = NSHostingMenu(rootView: KnoloMenuContent(directory: directory, pick: pick, menu: menu))
		drawn.update()
		try await until("the menu filled") { drawn.items.contains { $0.title == filled } }
		return drawn
	}

	/// The titles of `items` as AppKit draws the menu, a separator as a dash: none first, last or doubled; a checked
	/// item's with a check.
	private static func titles(_ items: [NSMenuItem]) -> [String] {
		var drawn: [String] = []
		for item in items {
			if !item.isSeparatorItem {
				drawn.append(item.title + (item.state == .on ? " ✓" : ""))
			} else if drawn.last.map({ $0 != "—" }) == true {
				drawn.append("—")
			}
		}
		return drawn.last == "—" ? drawn.dropLast() : drawn
	}

	@Test func eachSourceIsItsHeaderThenItsLineThenItsKnolosASeparatorOnlyBetweenSourcesInEveryMenu() async throws {
		let expected = [
			"This Mac", "default", "dev", "—", "Loading", "Looking for Knolos…", "—", "Failed", "Couldn't list the Knolos.",
			"old",
		]
		for (pick, menu) in Self.menus(windowKnolo: .local(name: "none")) {
			let drawn = try await Self.drawn(Self.directory(), pick, menu, filled: "old")
			#expect(Self.titles(drawn.items) == expected, "\(menu)")
			#expect(drawn.items.filter(\.isSectionHeader).map(\.title) == ["This Mac", "Loading", "Failed"], "\(menu)")
		}
	}

	@Test func theSwitcherChecksTheWindowsKnoloTheOtherMenusNone() async throws {
		for (pick, menu) in Self.menus(windowKnolo: .local(name: "dev")) {
			let drawn = try await Self.drawn(Self.directory(), pick, menu, filled: "dev")
			let checked = Self.titles(drawn.items).filter { $0.hasSuffix(" ✓") }
			#expect(checked == (menu == .switcher ? ["dev ✓"] : []), "\(menu)")
		}
	}

	@Test func aSignedOutAccountOffersItsSignInOneNotOfferedOrUnavailableIsLeftOut() async throws {
		let directory = KnoloDirectory(sources: [
			Self.source("This Mac", .loaded([.standIn("default"), .standIn("dev")])),
			Self.source(
				"Radius",
				.signedOut(signIn: RadiusSignIn(channel: CommandChannel(dataDirectory: URL(filePath: "/knolos/default"))))),
			Self.source("Elsewhere", .notEnabled),
			Self.source("Older", .unavailable),
		])
		for (pick, menu) in Self.menus(windowKnolo: .local(name: "none")) {
			let drawn = try await Self.drawn(directory, pick, menu, filled: "dev")
			try await until("the sign-in shown") { drawn.items.contains { $0.title == "Sign In to Radius…" } }
			#expect(
				Self.titles(drawn.items) == ["This Mac", "default", "dev", "—", "Radius", "Sign In to Radius…"],
				"\(menu)")
			#expect(drawn.items.first { $0.title == "Sign In to Radius…" }?.isEnabled == true)
		}
	}

	@Test func anOwnKnoloThisMacsKnoloRegisteredAsIsThisMacsOnlyOneTheAppCannotShowIsDisabledSharedOnesUnderTheirOwn()
		async throws
	{
		let server = "0b5f2c3e-1a2b-4c3d-8e9f-a0b1c2d3e4f5"
		let radius = { (server: String, name: String, showable: Bool) in
			let id = Knolo.ID.radius(gateway: "https://radius.example.invalid", organization: "org", server: server)
			return Knolo(id: id, name: name, state: .running, routes: [id.presumedRoute()], showable: showable)
		}
		let shared = { (name: String, state: Knolo.State) in
			let id = Knolo.ID.radius(gateway: "https://radius.example.invalid", organization: "org-2", server: name)
			return Knolo(id: id, name: name, state: state, routes: [id.presumedRoute()], shared: true)
		}
		var dev = Knolo.standIn("dev")
		dev.radiusServer = server
		let directory = KnoloDirectory(sources: [
			Self.source("This Mac", .loaded([.standIn("default"), dev])),
			Self.source(
				"Knolo",
				.loaded([
					shared("saratoga · Beta", .running), radius(server, "dev at Radius", true),
					radius("1c6a3d4f-2b3c-4d4e-9fa0-b1c2d3e4f5a6", "old", false),
				])),
		])
		for (pick, menu) in Self.menus(windowKnolo: .local(name: "none")) {
			let drawn = try await Self.drawn(directory, pick, menu, filled: "old")
			#expect(
				Self.titles(drawn.items) == [
					"This Mac", "default", "dev", "—", "Knolo", "old", "—", "Shared with you", "saratoga · Beta",
				], "\(menu)")
			let old = try #require(drawn.items.first { $0.title == "old" })
			#expect(!old.isEnabled, "\(menu)")
			#expect(old.subtitle == "This app can't show this Knolo.", "\(menu)")
			#expect(drawn.items.first { $0.title == "dev" }?.isEnabled == true, "\(menu)")
		}
	}

	/// The directory of a Knolo in each state, each named as it.
	private static func everyState() -> KnoloDirectory {
		KnoloDirectory(sources: [
			Self.source(
				"This Mac",
				.loaded([
					.standIn("running"), .standIn("starting", .starting), .standIn("stopped", .stopped),
					.standIn("notAnswering", .notAnswering), .standIn("unknown", .unknown),
				]))
		])
	}

	@Test func theSwitcherShowsEachKnolosDotAlsoWhereMacOSHidesMenuItemsImagesItsWordsForAccessibility() async throws {
		let drawn = try await Self.drawn(
			Self.everyState(), .window(.constant(.defaultKnolo)), .switcher, filled: "unknown")
		let words = [
			"running": "Running", "starting": "Starting", "stopped": "Stopped", "notAnswering": "Not answering",
			"unknown": "Unknown",
		]
		for (title, said) in words {
			let item = try #require(drawn.items.first { $0.title == title })
			// The dots of a starting and a running Knolo are both green: the words tell them apart.
			#expect(item.image?.accessibilityDescription == said, "\(title)")
			#expect(item.subtitle == nil, "\(title)")
			// From macOS 27 AppKit hides a menu item's image unless the item asks for it.
			if #available(macOS 27, *) { #expect(item.preferredImageVisibility == .visible, "\(title)") }
		}
	}

	@Test func theDocksShowsTheStateALineUnderANotRunningKnoloItsWordsForAccessibility() async throws {
		let lines: [String: String?] = [
			"running": nil, "starting": "Starting…", "stopped": "Not running", "notAnswering": "Not answering",
			"unknown": nil,
		]
		let words = [
			"running": "Running", "starting": "Starting", "stopped": "Stopped", "notAnswering": "Not answering",
			"unknown": "Unknown",
		]
		for (pick, menu) in Self.menus() where menu == .dock {
			let drawn = try await Self.drawn(Self.everyState(), pick, menu, filled: "unknown")
			for (title, line) in lines {
				let item = try #require(drawn.items.first { $0.title == title })
				#expect(item.image == nil, "\(menu) \(title): no icon")
				#expect(item.subtitle == line, "\(menu) \(title)")
				// VoiceOver reads it as the item's help: a running Knolo too, which has no line.
				#expect(item.toolTip == words[title], "\(menu) \(title)")
			}
		}
	}

	@Test func aPickOfAStoppedKnoloOfThisMacStartsItInEveryMenuARunningOneNothing() async throws {
		for (pick, menu) in Self.menus() {
			let fixture = try StandInRuntime()
			defer { fixture.done() }
			let localKnolos = fixture.localKnolos()
			let directory = KnoloDirectory(
				sources: [Self.source("This Mac", .loaded([.standIn("default"), .standIn("dev", .stopped)]))],
				localKnolos: localKnolos)
			let drawn = try await Self.drawn(directory, pick, menu, filled: "dev")
			drawn.performActionForItem(at: try #require(drawn.items.firstIndex { $0.title == "default" }))
			drawn.performActionForItem(at: try #require(drawn.items.firstIndex { $0.title == "dev" }))
			let dev = try #require(localKnolos.start(of: .local(name: "dev")))
			try await until("dev started") { dev.state == .started }
			#expect(localKnolos.defaultKnolo.state == .idle, "\(menu): a running Knolo is not started")
		}
	}

	/// A click's event, with `flags` held.
	private static func click(_ flags: NSEvent.ModifierFlags) -> NSEvent? {
		NSEvent.mouseEvent(
			with: .leftMouseUp, location: .zero, modifierFlags: flags, timestamp: 0, windowNumber: 0, context: nil,
			eventNumber: 0, clickCount: 1, pressure: 0)
	}

	@Test func aPickWithOptionOpensANewWindowWithoutItWhereTheMenuOpensKnolos() {
		#expect(KnoloMenuContent.placement(.existingOrNew, for: Self.click(.option)) == .newWindow)
		#expect(KnoloMenuContent.placement(.existingOrNew, for: Self.click([.option, .shift])) == .newWindow)
		#expect(KnoloMenuContent.placement(.existingOrNew, for: Self.click([])) == .existingOrNew)
		#expect(KnoloMenuContent.placement(.existingOrNew, for: Self.click(.command)) == .existingOrNew)
		#expect(KnoloMenuContent.placement(.existingOrNew, for: nil) == .existingOrNew)
		#expect(KnoloMenuContent.placement(.newWindow, for: Self.click([])) == .newWindow)
	}
}
