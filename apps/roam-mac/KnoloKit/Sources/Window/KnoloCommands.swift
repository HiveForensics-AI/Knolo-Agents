// The File menu's window: New Window (⌘N) opens a window on the Knolo of the window in front, else on the default Knolo.
// Another Knolo opens in a new window from the switcher (with ⌥) and the Dock's menu (KnoloMenuContent.swift). Commands are
// outside every window's environment: they get the open windows through their initializer.

import SwiftUI

/// The File menu's window.
public struct KnoloCommands: Commands {
	private let windows: OpenWindows
	/// The Knolo of the window in front, if a window of the app is.
	@FocusedValue(\.windowKnolo) private var windowKnolo
	@Environment(\.openWindow) private var openWindow

	/// The command opening windows among the open windows `windows`.
	public init(windows: OpenWindows) {
		self.windows = windows
	}

	/// New Window, in place of File's first group.
	public var body: some Commands {
		let open = OpenKnoloAction(openWindow: openWindow, windows: windows)
		CommandGroup(replacing: .newItem) {
			Button(String(localized: "New Window", bundle: .module)) { open(windowKnolo ?? .defaultKnolo) }
				.keyboardShortcut("n")
		}
	}
}
