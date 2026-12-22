// The app menu's own items (KNOLO-1220): About Knolo Roam in place of SwiftUI's own, its panel with a License link
// (AboutPanel.swift). After its Settings place, where app-wide settings go (HIG, "App menu"), Allow Knolo Roam to Open at
// Login… while macOS waits for the person's approval of the login item (Background.swift), and Show in Menu Bar,
// checked while the menu bar item is there (`showsMenuBarItem`, the user default the item follows, MenuBarItem.swift:
// a ⌘-drag out of the menu bar unchecks it, this item brings the item back). And Quit Knolo Roam (⌘Q) in place of
// SwiftUI's own: the person's quit, which the app may ask about first, while Knolos of This Mac run (SwiftUI's app menu
// has no Quit and Keep Windows alternate to keep: measured).

import SwiftUI

/// The app menu's About Knolo Roam, its settings and its Quit.
public struct AppCommands: Commands {
	private let background: Background
	/// Whether the menu bar item is there.
	@AppStorage(MenuBarItem.showsKey) private var showsMenuBarItem = true

	/// The app menu's items for `background`.
	public init(background: Background) {
		self.background = background
	}

	/// About Knolo Roam in the app-info group, the settings after the Settings place, Quit Knolo Roam in the termination
	/// group.
	public var body: some Commands {
		CommandGroup(replacing: .appInfo) {
			Button(LocalizedStringResource("About Knolo Roam", bundle: #bundle)) { AboutPanel.show() }
		}
		CommandGroup(after: .appSettings) {
			if background.loginItemNeedsApproval {
				Button(LocalizedStringResource("Allow Knolo Roam to Open at Login…", bundle: #bundle)) {
					background.openLoginItemsSettings()
				}
			}
			Toggle(LocalizedStringResource("Show in Menu Bar", bundle: #bundle), isOn: $showsMenuBarItem)
		}
		CommandGroup(replacing: .appTermination) {
			Button(LocalizedStringResource("Quit Knolo Roam", bundle: #bundle)) { background.quitChosen() }
				.keyboardShortcut("q")
		}
	}
}
