// The Knolo switcher: a toolbar menu at the window's leading edge, after the window buttons, Back and Forward and Home
// (`ToolbarItem(placement: .navigation)`, KnoloWindow.swift), always shown, also with one Knolo: the window's Knolo's state dot,
// its name and a chevron. It opens the menu of Knolos (KnoloMenuContent.swift) with the window's Knolo checked: a pick switches
// the window to that Knolo; ⌥ held as it is picked opens it in a new window instead. It is the bar's, above the page and
// its cover, so a window whose Knolo does not answer can switch.
//
// The pick goes through a binding of its own, not one to the window's value by key path: its setter reads the pick's
// event first, and with ⌥ opens a window rather than setting anything (`pick(_:in:with:)`).
//
// The page learns its rectangle as the region `knolo-switcher`, measured as the window buttons are (ToolbarControl.swift):
// the marker is on the menu, not in its label, which SwiftUI puts in no view of the window.

import AppKit
import SwiftUI

/// The switcher of the window whose value is `value`.
struct KnoloSwitcher: View {
	@Binding var value: KnoloWindow.Value
	/// The app's directory of Knolos (the app gives it), if any.
	@Environment(KnoloDirectory.self) private var directory: KnoloDirectory?
	@Environment(\.openKnolo) private var openKnolo

	var body: some View {
		let knolo = directory?.knolo(value.knolo)
		let name = knolo?.name ?? value.knolo.name
		Menu {
			if let directory {
				KnoloMenuContent(
					directory: directory,
					pick: .window(
						Binding(
							get: { value.knolo },
							set: { picked in
								switch Self.pick(picked, in: value.knolo, with: NSApp.currentEvent) {
								case .switchTo(let knolo): value.knolo = knolo
								case .open(let knolo): openKnolo?(knolo)
								case .none: break
								}
							})),
					menu: .switcher)
			}
		} label: {
			HStack(spacing: 6) {
				KnoloStateDot(state: knolo?.state ?? .unknown, pulsing: true)
				Text(verbatim: name)
				Image(systemName: "chevron.down")
					.font(.caption2.weight(.semibold))
					.foregroundStyle(.secondary)
			}
			// The dot clear of the capsule's rounded end.
			.padding(.leading, 4)
		}
		.menuIndicator(.hidden)
		.toolbarControl(.knoloSwitcher)
		.accessibilityLabel(Text("Switch Knolo", bundle: .module))
		.accessibilityValue(Text(verbatim: Self.value(name, knolo?.state ?? .unknown)))
	}

	/// What accessibility says of the switcher, closed: its Knolo's name and its state's words, "dev, Starting" (the dots
	/// of a starting and a running Knolo are both green).
	static func value(_ name: String, _ state: Knolo.State) -> String {
		String(
			localized: "Knolo switcher's value", defaultValue: "\(name), \(state.words)", bundle: .module,
			comment: "The Knolo switcher's value: the Knolo's name, its state")
	}

	/// What a pick does.
	enum Pick: Equatable {
		/// The window switches to the Knolo.
		case switchTo(Knolo.ID)
		/// A new window opens on the Knolo.
		case open(Knolo.ID)
	}

	/// What a pick of `picked` in the switcher of a window on `current` does, made with `event` (the pick's own): with
	/// ⌥ held a new window opens on it, else the window switches to it; its own Knolo changes nothing.
	static func pick(_ picked: Knolo.ID, in current: Knolo.ID, with event: NSEvent?) -> Pick? {
		if KnoloMenuContent.asksForNewWindow(event) { return .open(picked) }
		return picked == current ? nil : .switchTo(picked)
	}
}
