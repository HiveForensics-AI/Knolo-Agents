// The environment's action that opens a Knolo in a window, as SwiftUI's own actions are made: data (SwiftUI's `openWindow`
// and the app's open windows) and `callAsFunction`, no stored closure. A new window (⌥ in the switcher, the Dock's menu
// or the menu bar item), or the window already showing the Knolo, which `openWindow` brings forward when given its value
// (the Dock's menu: SwiftUI's WindowGroup documentation, "If a window with a binding to the same value … already
// appears … the system brings the existing window to the front"), else a new one. From the menu bar item, the app may
// be in the background, with no Dock icon: it tells the app's background (Background.swift) first, which brings the
// Dock icon back and the app forward (a click in the menu bar does not activate the app). A link (LinkOpener.swift)
// opens a fresh page of its Knolo at its route: the app's open windows carry the route to the window (OpenWindows.swift).

import SwiftUI

/// Opens a Knolo in a window.
public struct OpenKnoloAction {
	/// Which window shows the Knolo.
	public enum Placement: Sendable {
		/// A new window.
		case newWindow
		/// The window showing it already, brought forward, else a new one.
		case existingOrNew
	}

	/// Opens the windows.
	let openWindow: OpenWindowAction
	/// The open windows, which say the one showing a Knolo.
	let windows: OpenWindows
	/// The app's background, told before a window opens: the menu bar item's; none where the app is in the Dock
	/// anyway (a window's, the menu bar's menus, the Dock's menu).
	var background: Background? = nil

	/// Opens the Knolo `knolo` in `placement`, at `route` when given (a link's): a new window loads it first, one already
	/// showing that Knolo makes its page anew there.
	@MainActor
	public func callAsFunction(_ knolo: Knolo.ID, _ placement: Placement = .newWindow, route: String? = nil) {
		background?.windowOpening()
		let value = windows.window(for: knolo, placement)
		if let route { windows.link(of: value.window).ask(LinkedPage(knolo: knolo, route: route)) }
		openWindow(value: value)
	}
}

extension EnvironmentValues {
	/// Opens a Knolo in a window: none outside a window of the app.
	@Entry public var openKnolo: OpenKnoloAction?
}
