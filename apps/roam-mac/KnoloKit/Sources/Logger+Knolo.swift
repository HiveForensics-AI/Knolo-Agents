// The app's loggers, one per area of KnoloKit (its folders) and one for Radius, each named after its category in the
// subsystem `com.knolo.agent` (AppTests' LaunchTests reads `window` and `local-knolo`). Each message starts with what
// it is about ("drag:", "move:", "This Mac:"), so a category holds several parts' lines apart.

import OSLog

extension Logger {
	/// The windows and their pages (Window/, Page/): the window's states (PageModel.swift), the host bridge
	/// (HostBridge.swift), drags (FileDrag.swift, FilePromise.swift, WebViewDrags.swift) and downloads
	/// (Downloads.swift).
	static let window = Logger(subsystem: knoloSubsystem, category: "window")
	/// The app's directory of Knolos and This Mac's listing (KnoloDirectory.swift, ThisMacSource.swift).
	static let knolos = Logger(subsystem: knoloSubsystem, category: "knolos")
	/// The app's starts of this Mac's Knolos (LocalKnolo.swift).
	static let localKnolo = Logger(subsystem: knoloSubsystem, category: "local-knolo")
	/// Radius: its commands, its listing, the connection to its Knolos and the default Knolo's sign-in (RadiusCommands.swift,
	/// RadiusSource.swift, RadiusConnection.swift, RadiusAccountSignIn.swift, BrowserSignIn.swift).
	static let radius = Logger(subsystem: knoloSubsystem, category: "radius")
	/// The app's own life (Installation/, Background.swift): the move to Applications (AppMove.swift), its updates
	/// (Updater.swift) and whether Knolo keeps running in the background (Background.swift).
	static let app = Logger(subsystem: knoloSubsystem, category: "app")
}

/// The app's log subsystem, which the scripts' predicates name.
private let knoloSubsystem = "com.knolo.agent"
