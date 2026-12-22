// The Knolo switcher (KnoloSwitcher.swift). Its pick: with ⌥ held, by the pick's own event, a new window opens on the Knolo,
// also its own; without, the window switches to it, and its own Knolo changes nothing. Its control says to accessibility
// its Knolo's name and state, a starting Knolo told from a running one (the control itself, in KnoloUITests). Its toolbar item
// as a region of the page is ChromeTrackerTests'.

import AppKit
import Testing

@testable import KnoloKit

@Suite(.app) @MainActor struct KnoloSwitcherTests {
	/// A click's event, with `flags` held.
	private static func click(_ flags: NSEvent.ModifierFlags) -> NSEvent? {
		NSEvent.mouseEvent(
			with: .leftMouseUp, location: .zero, modifierFlags: flags, timestamp: 0, windowNumber: 0, context: nil,
			eventNumber: 0, clickCount: 1, pressure: 0)
	}

	@Test func aPickWithOptionOpensANewWindowOnTheKnoloAlsoItsOwn() {
		let dev = Knolo.ID.local(name: "dev")
		#expect(KnoloSwitcher.pick(dev, in: .defaultKnolo, with: Self.click(.option)) == .open(dev))
		#expect(KnoloSwitcher.pick(.defaultKnolo, in: .defaultKnolo, with: Self.click(.option)) == .open(.defaultKnolo))
	}

	@Test func itsValueIsItsKnolosNameAndStateWords() {
		#expect(KnoloSwitcher.value("dev", .starting) == "dev, Starting")
		#expect(KnoloSwitcher.value("dev", .running) == "dev, Running")
	}

	@Test func aPickWithoutOptionSwitchesTheWindowItsOwnKnoloChangesNothing() {
		let dev = Knolo.ID.local(name: "dev")
		#expect(KnoloSwitcher.pick(dev, in: .defaultKnolo, with: Self.click([])) == .switchTo(dev))
		#expect(KnoloSwitcher.pick(dev, in: .defaultKnolo, with: nil) == .switchTo(dev))
		#expect(KnoloSwitcher.pick(.defaultKnolo, in: .defaultKnolo, with: Self.click([])) == nil)
	}
}
