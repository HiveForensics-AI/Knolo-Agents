// The menu bar item's menu (MenuBarItem.swift), built as AppKit asks for it as the menu opens, from a directory of
// stand-in sources and the Radius account of a stand-in default Knolo (TestKnolo.swift): each source of Knolos a section, its
// title the header, its Knolos rows (items with SwiftUI views, their titles the Knolos' names for VoiceOver, a Knolo the app
// cannot show and a Radius Knolo offline disabled, highlighted and opened by no one), a separator only between sections;
// the Radius account's section offers Sign In to Radius… alone while signed out (the default Knolo's sign-in, in the
// browser), and while signed in says the organization, lists the account's Knolos, then those shared with it under "Shared
// with you" (offline ones disabled too), and offers Sign Out; then Quit Knolo Roam, ⌘Q. A row is the same item each time
// the menu is built; a change while the menu is open builds it again. Return on a row opens its Knolo where the window
// showing it is, else a new one, and starts it if it does not run; AppKit's highlight of a row reaches the row; a row
// and its switch say the Knolo's listed name (a Radius Knolo's, a Knolo of This Mac's given at Radius), never its id's. The menu
// bar item is a status item: these suites put it in the menu bar.

import AppKit
import Foundation
import Testing

@testable import KnoloKit

extension OnScreen {
	@Suite @MainActor struct MenuBarItemTests {
		/// A source titled `title` listing `listing`.
		private static func source(_ title: String, _ listing: KnoloListing) -> StandInSource {
			let source = StandInSource(listing)
			source.title = title
			return source
		}

		/// The menu's items as their titles, a separator as an em dash.
		private static func titles(_ menu: NSMenu) -> [String] {
			menu.items.map { $0.isSeparatorItem ? "—" : $0.title }
		}

		/// A Knolo of the Radius account named `name` in `state`, which the app can show (`showable`) or not, and another
		/// person shares with the account (`shared`) or not.
		private static func radiusKnolo(
			_ name: String, _ state: Knolo.State = .running, showable: Bool = true, shared: Bool = false
		) -> Knolo {
			let id = Knolo.ID.radius(gateway: "https://radius.example.invalid", organization: "org", server: name)
			return Knolo(
				id: id, name: name, state: state, routes: [id.presumedRoute()], showable: showable, shared: shared)
		}

		/// What the item opened, in order: each Knolo with its placement.
		private final class Opened {
			var knolos: [(Knolo.ID, OpenKnoloAction.Placement)] = []
			/// The sign-ins it started.
			var signIns: [RadiusSignIn] = []
		}

		/// The item of the Knolos `thisMac` and the account `account`, the default Knolo `knolo` (its Radius sign-in), its
		/// starts from `fixture`, the background's choices in `defaults`, recording what it opens in `opened`.
		private func item(
			thisMac: StandInSource, account: StandInSource, knolo: TestKnolo, fixture: StandInRuntime, opened: Opened,
			defaults: TestDefaults
		) -> MenuBarItem {
			let localKnolos = fixture.localKnolos()
			let radius = RadiusAccountSignIn(
				channel: CommandChannel(dataDirectory: knolo.dataDirectory), confirmSignOut: { $0(false) })
			let background = Background(actions: StandInBackground().actions, defaults: defaults.defaults)
			let models = MenuBarItem.Models(
				directory: KnoloDirectory(sources: [thisMac, account], localKnolos: localKnolos), localKnolos: localKnolos,
				background: background, radius: radius, account: account, updater: nil)
			return MenuBarItem(
				models: models, open: { opened.knolos.append(($0, $1)) }, signIn: { opened.signIns.append($0) })
		}

		@Test func signedOutTheRadiusSectionOffersSignInAloneThenQuit() async throws {
			let knolo = try TestKnolo()
			defer { knolo.close() }
			knolo.actAsRadiusKnolo()
			let fixture = try StandInRuntime()
			defer { fixture.done() }
			let defaults = TestDefaults()
			defer { defaults.done() }
			let thisMac = Self.source("This Mac", .loaded([.standIn("default"), .standIn("dev", .stopped)]))
			let channel = CommandChannel(dataDirectory: knolo.dataDirectory)
			let account = Self.source("Radius", .signedOut(signIn: RadiusSignIn(channel: channel)))
			let opened = Opened()
			let item = item(
				thisMac: thisMac, account: account, knolo: knolo, fixture: fixture, opened: opened, defaults: defaults)
			let menu = item.menu
			// A menu opening reads the account (RadiusAccountSignIn.swift).
			postNotification(NSMenu.didBeginTrackingNotification, object: menu).end()
			try await until("the sign-in enabled") {
				item.menuNeedsUpdate(menu)
				return menu.items.first { $0.title == "Sign In to Radius…" }?.isEnabled == true
			}
			#expect(
				Self.titles(menu) == [
					"This Mac", "default", "dev", "—", "Radius", "Sign In to Radius…", "—", "Quit Knolo Roam",
				])
			#expect(menu.items[0].isSectionHeader)
			#expect(menu.items[1].view != nil && menu.items[2].view != nil, "the Knolos are rows")
			let quit = try #require(menu.items.last)
			#expect(quit.keyEquivalent == "q" && quit.keyEquivalentModifierMask == .command)
			menu.performActionForItem(at: try #require(menu.items.firstIndex { $0.title == "Sign In to Radius…" }))
			#expect(opened.signIns == [RadiusSignIn(channel: channel)], "the default Knolo's, in the browser")
		}

		@Test func signedInTheRadiusSectionSaysTheOrganizationListsTheAccountsKnolosThoseSharedWithItAndOffersSignOut()
			async throws
		{
			let knolo = try TestKnolo()
			defer { knolo.close() }
			knolo.actAsRadiusKnolo()
			knolo.approveRadiusSignIn(organization: "Knolo")
			let fixture = try StandInRuntime()
			defer { fixture.done() }
			let defaults = TestDefaults()
			defer { defaults.done() }
			let thisMac = Self.source("This Mac", .loaded([.standIn("default")]))
			let account = Self.source(
				"Radius",
				.loaded([
					Self.radiusKnolo("saratoga · Beta", shared: true), Self.radiusKnolo("studio"),
					Self.radiusKnolo("away", .stopped), Self.radiusKnolo("old", showable: false),
					Self.radiusKnolo("far · Beta", .stopped, shared: true),
				]))
			let opened = Opened()
			let item = item(
				thisMac: thisMac, account: account, knolo: knolo, fixture: fixture, opened: opened, defaults: defaults)
			let menu = item.menu
			// A menu opening reads the account (RadiusAccountSignIn.swift).
			postNotification(NSMenu.didBeginTrackingNotification, object: menu).end()
			try await until("signed in") {
				item.menuNeedsUpdate(menu)
				return menu.items.contains { $0.title == "Signed in to Radius · Knolo" }
			}
			#expect(
				Self.titles(menu) == [
					"This Mac", "default", "—", "Radius", "Signed in to Radius · Knolo", "studio", "away", "old",
					"Shared with you", "saratoga · Beta", "far · Beta", "Sign Out of Radius", "—", "Quit Knolo Roam",
				])
			#expect(menu.items.first { $0.title == "Shared with you" }?.isSectionHeader == true)
			#expect(menu.items.first { $0.title == "saratoga · Beta" }?.isEnabled == true)
			#expect(menu.items.first { $0.title == "far · Beta" }?.isEnabled == false, "offline, as an own one")
			#expect(menu.items.first { $0.title == "Signed in to Radius · Knolo" }?.isEnabled == false)
			#expect(menu.items.first { $0.title == "studio" }?.isEnabled == true)
			#expect(menu.items.first { $0.title == "old" }?.isEnabled == false, "the app cannot show it")
			// Offline: it opens nowhere, highlighted by no one.
			let away = try #require(menu.items.firstIndex { $0.title == "away" })
			#expect(!menu.items[away].isEnabled)
			item.menu(menu, willHighlight: menu.items[away])
			#expect(item.highlight.knolo == nil)
			menu.performActionForItem(at: away)
			#expect(opened.knolos.isEmpty)
		}

		@Test func aRowIsTheSameItemEachTimeAndAChangeWhileOpenBuildsTheMenuAgain() async throws {
			let knolo = try TestKnolo()
			defer { knolo.close() }
			let fixture = try StandInRuntime()
			defer { fixture.done() }
			let defaults = TestDefaults()
			defer { defaults.done() }
			let thisMac = Self.source("This Mac", .loaded([.standIn("default"), .standIn("dev")]))
			let item = item(
				thisMac: thisMac, account: Self.source("Radius", .notEnabled), knolo: knolo, fixture: fixture,
				opened: Opened(), defaults: defaults)
			let menu = item.menu
			item.menuNeedsUpdate(menu)
			let dev = try #require(menu.items.first { $0.title == "dev" })
			item.menuWillOpen(menu)
			thisMac.listing = .loaded([.standIn("default"), .standIn("dev"), .standIn("new")])
			try await until("built again") { menu.items.contains { $0.title == "new" } }
			#expect(menu.items.first { $0.title == "dev" } === dev, "the same row")
			item.menuDidClose(menu)
		}

		@Test func returnOnARowOpensItsKnoloAndStartsItIfItDoesNotRunAndItsHighlightReachesTheRow() async throws {
			let knolo = try TestKnolo()
			defer { knolo.close() }
			let fixture = try StandInRuntime()
			defer { fixture.done() }
			let defaults = TestDefaults()
			defer { defaults.done() }
			let opened = Opened()
			let thisMac = Self.source("This Mac", .loaded([.standIn("default"), .standIn("dev", .stopped)]))
			let item = item(
				thisMac: thisMac, account: Self.source("Radius", .notEnabled), knolo: knolo, fixture: fixture,
				opened: opened, defaults: defaults)
			let menu = item.menu
			item.menuNeedsUpdate(menu)
			let index = try #require(menu.items.firstIndex { $0.title == "dev" })
			item.menu(menu, willHighlight: menu.items[index])
			#expect(item.highlight.knolo == .local(name: "dev"))
			menu.performActionForItem(at: index)
			#expect(opened.knolos.map(\.0) == [.local(name: "dev")])
			#expect(opened.knolos.map(\.1) == [.existingOrNew])
			#expect(fixture.defaults.dictionary(forKey: LocalKnolos.switchedOnKey)?["dev"] as? Bool == true, "switched on")
			item.menu(menu, willHighlight: nil)
			#expect(item.highlight.knolo == nil)
		}

		@Test func aClickOnARowsSwitchSwitchesItsKnoloAndItsAreaOpensNothingAClickOnTheNameOpensTheKnolo() async throws {
			let knolo = try TestKnolo()
			defer { knolo.close() }
			let fixture = try StandInRuntime()
			defer { fixture.done() }
			let defaults = TestDefaults()
			defer { defaults.done() }
			let opened = Opened()
			let thisMac = Self.source("This Mac", .loaded([.standIn("default"), .standIn("dev", .stopped)]))
			let item = item(
				thisMac: thisMac, account: Self.source("Radius", .notEnabled), knolo: knolo, fixture: fixture,
				opened: opened, defaults: defaults)
			item.menuNeedsUpdate(item.menu)
			let row = try #require(item.menu.items.first { $0.title == "dev" }?.view)
			// The clicks are the window's events.
			let window = Self.shown(row)
			defer { window.close() }
			// The switch at the trailing side, its centre where it is drawn: 16 pt from the edge, 38 pt wide.
			try Self.click(at: CGPoint(x: row.frame.width - 16 - 19, y: row.frame.height / 2), in: window)
			try await until("switched on") {
				fixture.defaults.dictionary(forKey: LocalKnolos.switchedOnKey)?["dev"] as? Bool == true
			}
			#expect(opened.knolos.isEmpty, "the switch opens nothing")
			// Beside the switch, between it and the row's edge: the switch's area, which opens nothing either.
			try Self.click(at: CGPoint(x: row.frame.width - 10, y: row.frame.height / 2), in: window)
			#expect(opened.knolos.isEmpty, "the switch's area opens nothing")
			try Self.click(at: CGPoint(x: 30, y: row.frame.height / 2), in: window)
			try await until("opened") { !opened.knolos.isEmpty }
			#expect(opened.knolos.map(\.0) == [.local(name: "dev")])
		}

		@Test func aRowSaysItsKnolosListedNameARadiusKnolosAndAKnoloOfThisMacsGivenAtRadius() async throws {
			let knolo = try TestKnolo()
			defer { knolo.close() }
			knolo.actAsRadiusKnolo()
			knolo.approveRadiusSignIn(organization: "Knolo")
			let fixture = try StandInRuntime()
			defer { fixture.done() }
			let defaults = TestDefaults()
			defer { defaults.done() }
			let server = "01a27dfb-bc79-7167-abde-65baaf6a6e4f"
			// `dev`, named by the name its owner gave it at Radius (ThisMacSource.swift), registered as `server`.
			var studio = Knolo(id: .local(name: "dev"), name: "Studio", state: .running, routes: Knolo.standIn("dev").routes)
			studio.radiusServer = server
			let radius = { (server: String, name: String) in
				let id = Knolo.ID.radius(gateway: "https://radius.example.invalid", organization: "org", server: server)
				return Knolo(id: id, name: name, state: .running, routes: [id.presumedRoute()])
			}
			let item = item(
				thisMac: Self.source("This Mac", .loaded([.standIn("default"), studio])),
				account: Self.source(
					"Radius",
					.loaded([
						radius(server, "ck-mba.local"),
						radius("61b8414f-a900-4521-8c44-6d68aac007c8", "Christian’s MacBook Air"),
					])), knolo: knolo, fixture: fixture, opened: Opened(), defaults: defaults)
			let menu = item.menu
			// A menu opening reads the account (RadiusAccountSignIn.swift): signed in, it lists the account's Knolos.
			postNotification(NSMenu.didBeginTrackingNotification, object: menu).end()
			try await until("signed in") {
				item.menuNeedsUpdate(menu)
				return menu.items.contains { $0.title == "Signed in to Radius · Knolo" }
			}
			let rows = [("Studio", ["Studio", "Studio"]), ("Christian’s MacBook Air", ["Christian’s MacBook Air"])]
			for (title, said) in rows {
				let row = try #require(menu.items.first { $0.title == title }?.view, "\(title)")
				let window = Self.shown(row)
				defer { window.close() }
				try await withAccessibilityTree {
					try await until("\(title)'s row read") { row.accessibilityLabels.count == said.count }
					#expect(row.accessibilityLabels == said, "the row (and its switch) say the listed name")
				}
			}
		}

		/// `row` in a window of its own, as AppKit puts it in the menu's, laid out; the caller closes the window.
		private static func shown(_ row: NSView) -> NSWindow {
			let window = NSWindow(contentRect: row.frame, styleMask: .borderless, backing: .buffered, defer: false)
			window.isReleasedWhenClosed = false
			window.contentView = row
			window.orderFrontRegardless()
			row.layoutSubtreeIfNeeded()
			return window
		}

		/// Clicks at `point` of `window`: the press and the release, each sent to the window.
		private static func click(at point: CGPoint, in window: NSWindow) throws {
			// Sent, not posted: a release posted to the app's queue ended the tests' process (measured).
			func event(_ type: NSEvent.EventType) throws -> NSEvent {
				try #require(
					NSEvent.mouseEvent(
						with: type, location: point, modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime,
						windowNumber: window.windowNumber, context: nil, eventNumber: 0, clickCount: 1, pressure: 1))
			}
			window.sendEvent(try event(.leftMouseDown))
			window.sendEvent(try event(.leftMouseUp))
		}
	}
}
