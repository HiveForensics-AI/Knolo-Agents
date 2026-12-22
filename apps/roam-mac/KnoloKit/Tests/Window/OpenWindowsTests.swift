// The app's open windows (OpenWindows.swift), by their values: a window shown is held once, by its window, latest last,
// its Knolo updated by a switch; a closed one is gone; the window showing a Knolo is the one that showed it latest, none for
// a Knolo no open window shows; a Knolo opens in a new window, or with `existingOrNew` in the one showing it, else a new one;
// a link's page waits for its window, which takes it once, the latest ask replacing one not taken, only while it shows
// that Knolo (also as the local identity a Radius identity resolves to, either way), dropping one for another Knolo, and goes
// with a window that closed before taking it.

import Foundation
import Testing

@testable import KnoloKit

@Suite @MainActor struct OpenWindowsTests {
	@Test func aWindowShownIsHeldOnceByItsWindowLatestLastItsKnoloUpdatedByASwitch() {
		let windows = OpenWindows()
		var first = KnoloWindow.Value(knolo: .defaultKnolo)
		let second = KnoloWindow.Value(knolo: .local(name: "dev"))
		windows.show(first)
		windows.show(second)
		first.knolo = .local(name: "test")
		windows.show(first)
		#expect(windows.values == [second, first])
	}

	@Test func aClosedWindowIsGone() {
		let windows = OpenWindows()
		let value = KnoloWindow.Value(knolo: .defaultKnolo)
		windows.show(value)
		windows.close(value)
		#expect(windows.values.isEmpty)
	}

	@Test func aLinksPageGoesWithAWindowThatClosedBeforeTakingIt() {
		let windows = OpenWindows()
		let value = KnoloWindow.Value(knolo: .defaultKnolo)
		windows.show(value)
		windows.link(of: value.window).ask(LinkedPage(knolo: .defaultKnolo, route: "/w/a"))
		windows.close(value)
		#expect(windows.links.isEmpty)
	}

	@Test func theWindowShowingAKnoloIsTheOneThatShowedItLatestNoneForAKnoloNoWindowShows() {
		let windows = OpenWindows()
		let (back, front) = (KnoloWindow.Value(knolo: .local(name: "dev")), KnoloWindow.Value(knolo: .local(name: "dev")))
		windows.show(back)
		windows.show(front)
		windows.show(KnoloWindow.Value(knolo: .defaultKnolo))
		#expect(windows.showing(.local(name: "dev")) == front)
		#expect(windows.showing(.local(name: "test")) == nil)
	}

	@Test func aKnoloOpensInANewWindowOrInTheOneShowingItElseANewOne() {
		let windows = OpenWindows()
		let dev = KnoloWindow.Value(knolo: .local(name: "dev"))
		windows.show(dev)
		let new = windows.window(for: .local(name: "dev"), .newWindow)
		#expect(new.knolo == .local(name: "dev") && new.window != dev.window)
		#expect(windows.window(for: .local(name: "dev"), .existingOrNew) == dev)
		let other = windows.window(for: .defaultKnolo, .existingOrNew)
		#expect(other.knolo == .defaultKnolo && other.window != dev.window)
	}

	@Test func aLinksPageWaitsForItsWindowWhichTakesItOnceTheLatestAskReplacingOneNotTaken() {
		let windows = OpenWindows()
		let (one, two) = (windows.link(of: UUID()), windows.link(of: UUID()))
		let (b, c) = (LinkedPage(knolo: .defaultKnolo, route: "/w/b"), LinkedPage(knolo: .defaultKnolo, route: "/w/c"))
		one.ask(LinkedPage(knolo: .defaultKnolo, route: "/w/a"))
		one.ask(b)
		two.ask(c)
		#expect(one.take(showing: .defaultKnolo, in: nil) == b)
		#expect(one.take(showing: .defaultKnolo, in: nil) == nil)
		#expect(two.take(showing: .defaultKnolo, in: nil) == c)
	}

	@Test func aLinksPageForAnotherKnoloIsDroppedByAWindowThatSwitchedBeforeTakingIt() {
		let link = OpenWindows().link(of: UUID())
		link.ask(LinkedPage(knolo: .local(name: "one"), route: "/w/a"))
		#expect(link.take(showing: .local(name: "two"), in: nil) == nil)
		#expect(link.waiting == nil, "dropped")
	}

	@Test func aLinksPageIsTakenByAWindowOnTheSameKnoloUnderItsRadiusOrItsLocalIdentity() {
		let server = "0b5f2c3e-1a2b-4c3d-8e9f-a0b1c2d3e4f5"
		let radius = Knolo.ID.radius(gateway: "https://radius.example.invalid", organization: "org", server: server)
		var two = Knolo.standIn("two")
		two.radiusServer = server
		let own = Knolo(id: radius, name: "two", state: .stopped, routes: [radius.presumedRoute()])
		let directory = KnoloDirectory(sources: [StandInSource(.loaded([two])), StandInSource(.loaded([own]))])
		let link = OpenWindows().link(of: UUID())
		let (forRadius, forLocal) = (LinkedPage(knolo: radius, route: "/w/a"), LinkedPage(knolo: two.id, route: "/w/b"))
		link.ask(forRadius)
		#expect(link.take(showing: two.id, in: directory) == forRadius)
		link.ask(forLocal)
		#expect(link.take(showing: radius, in: directory) == forLocal)
	}
}
