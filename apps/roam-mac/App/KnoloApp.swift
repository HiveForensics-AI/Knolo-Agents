// The app target: only the entry point and the app's assets (the icon, the accent colour). Everything else is in the
// KnoloKit package (KnoloKit/). Windows showing the page of a Knolo, each on its Knolo, its scene value, which SwiftUI restores at
// relaunch: a new window shows the default Knolo; File › New Window opens another (Knolo Roam is a multi-window app), the
// windows of one Knolo sharing its one sign-in. The menu bar item (KnoloKit's MenuBarItem.swift, made by the app's delegate)
// lists the Knolos with their switches, the default Knolo's Radius sign-in, the updates and Quit; its sign-in opens the
// person's browser (KnoloKit's BrowserSignIn.swift). At launch SwiftUI opens the default window unless it restored
// windows; a launch at login closes it (the background, KnoloKit's Background.swift); the app starts the Knolos left switched
// on (KnoloAppDelegate.swift), lists this Mac's Knolos (KnoloDirectory.swift), and updates itself through Sparkle when its build
// has a feed (KnoloKit's Updater.swift). The pages' downloads go into one list for every window (KnoloKit's Downloads.swift).
// A link opened in the app (a deep link of its URL scheme naming a Knolo's id and a route, App/Info.plist) goes to the
// delegate's link opener (KnoloKit's LinkOpener.swift), which opens its Knolo's window, or nothing.

import AppKit
import KnoloKit
import SwiftUI

@main
struct KnoloApp: App {
	/// Offers the move to Applications from a disk image, then starts the default Knolo when none runs and lists this
	/// Mac's Knolos, at launch; decides the background.
	@NSApplicationDelegateAdaptor(KnoloAppDelegate.self) private var delegate
	@Environment(\.openWindow) private var openWindow

	init() {
		// No system window tabs: any tabs are the page's (KNOLO-1107), and a tab bar grows the bar the page's
		// titlebar area is measured from. Off before the first window: windows tabbed together as they come on screen
		// (restored at launch, "Prefer tabs: Always") stay so (Opus, review rounds 25 and 26).
		NSWindow.allowsAutomaticWindowTabbing = false
	}

	var body: some Scene {
		WindowGroup("Knolo Roam", id: "knolo", for: KnoloWindow.Value.self) { $value in
			KnoloWindow(value: $value)
				.environment(delegate.localKnolos)
				.environment(delegate.appMove)
				.environment(delegate.directory)
				.environment(delegate.windows)
				.environment(delegate.downloads)
				.environment(\.refreshKnolos, RefreshKnolosAction(directory: delegate.directory))
		} defaultValue: {
			KnoloWindow.Value(knolo: .defaultKnolo)
		}
		.defaultSize(width: 1100, height: 720)
		// No window takes a URL the app is opened with, nor opens for one (SwiftUI's default): the delegate's
		// `application(_:open:)` gets it, and a link opens its Knolo's window only once it resolved (KnoloKit's
		// LinkOpener.swift).
		.handlesExternalEvents(matching: [])
		.windowToolbarStyle(.unified)
		// The menu bar item's way to open windows, handed over once, before the launch ends.
		.onChange(of: true, initial: true) { delegate.windowOpener.openWindow = openWindow }
		.commands {
			AppCommands(background: delegate.background)
			KnoloCommands(windows: delegate.windows)
			UpdateCommands(updater: delegate.updater)
			ReloadCommands()
			DownloadsCommands(downloads: delegate.downloads)
			HistoryCommands()
		}
	}
}
