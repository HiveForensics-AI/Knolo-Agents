// A window of the app: its value, the window and its Knolo, which SwiftUI keeps for state restoration and gives back at
// relaunch ("SwiftUI persists the value of the binding for the purposes of state restoration, and reapplies the same
// value when restoring the window", WindowGroup's documentation), so each window comes back on its Knolo; the page of that
// Knolo (KnoloPage.swift), made anew for each Knolo the window switches to and each link to it (`.id`), the page before dropped;
// the transparent bar with Back and Forward at its leading edge, after the window buttons (PageHistory.swift), then
// Home (PageHistory.swift) and the Knolo switcher (KnoloSwitcher.swift), and at its trailing edge the Downloads button once
// the app has a download (DownloadsList.swift); its title, the Knolo's name (the Window menu, Mission Control, the Dock's
// window list), hidden in the bar. The bar holds a flexible space after the switcher, which makes it 52 points tall, as
// it will be with the native controls to come (Share), so the page's top bar fits in it; the space lets left clicks
// through to the page but takes right-clicks across the middle of the bar (measured in the spike).
//
// The window's own UUID is in its value because SwiftUI brings forward a window that already has the value `openWindow`
// is given (same page: "If a window with a binding to the same value … already appears … the system brings the existing
// window to the front"), and a Knolo may have several windows. Switching the window's Knolo changes `knolo` only. The window
// remembers, in memory, the last route it showed of each Knolo: switching back loads it. A window whose Knolo the directory
// finds under another identity takes that one: an own Knolo of the account that This Mac's Knolo registered as
// (KnoloDirectory.swift) is the local Knolo, its value rewritten to the local identity, which restoration then stores, its
// page made anew at the route the one before showed. It tells the app's open windows (OpenWindows.swift) its value
// while it is open, and its Knolo, its page and how the app's downloads stand for it to the menu bar's commands while it
// is in front (`windowKnolo`, `windowPage`, `windowDownloads`).
//
// A link's page (LinkOpener.swift) reaches it through the app's open windows, never its value: the Knolo it is for and its
// route, which the window takes only while it shows that Knolo (or the local identity it resolves to), dropping one for
// another Knolo (the window switched before taking it). A page not made yet loads the route first; a page there is made
// anew at it (`linked`, part of the page's identity), as for a switch to another Knolo, the route handed to the new page
// as it is made (owner: the page reloads, its unsaved state lost, rather than a page moved in place). The page before
// tells its route as it goes (KnoloPage.swift), which the new page never reads.

import SwiftUI

/// A window of the app: the page of its Knolo under the bar.
public struct KnoloWindow: View {
	/// A window and the Knolo it shows.
	///
	/// A stored format (SwiftUI's state restoration keeps it): a field renamed is a window restored on the default Knolo.
	public struct Value: Codable, Hashable, Sendable {
		/// The window, apart from every other window, also of the same Knolo.
		public let window: UUID
		/// The Knolo it shows.
		public var knolo: Knolo.ID

		/// A new window on the Knolo `knolo` names.
		public init(knolo: Knolo.ID) {
			window = UUID()
			self.knolo = knolo
		}
	}

	@Binding private var value: Value
	/// The route the window last showed of each Knolo.
	@State private var routes: [Knolo.ID: String] = [:]
	/// The link's page the window's page was made anew for, if any: part of the page's identity, its route handed to
	/// the page as it is made.
	@State private var linked: Linked?
	/// The page the window shows, for Back and Forward.
	@State private var windowPage = WindowPage()
	/// The app's open windows (the app gives them), if any.
	@Environment(OpenWindows.self) private var windows: OpenWindows?
	/// The app's directory of Knolos (the app gives it), if any.
	@Environment(KnoloDirectory.self) private var directory: KnoloDirectory?
	/// The app's downloads (the app gives them), if any.
	@Environment(Downloads.self) private var downloads: Downloads?
	@Environment(\.openWindow) private var openWindow

	/// The window whose value is `value`.
	public init(value: Binding<Value>) {
		_value = value
	}

	/// The page of the window's Knolo under the bar.
	public var body: some View {
		// A page of the window's Knolo, made anew for each Knolo it switches to and each link's page of that Knolo. The link's
		// page only for the Knolo it was taken on: else a switch to another Knolo would first build that Knolo's page at the
		// link's route, then the `onChange` clearing `linked` a second page.
		let link = linked?.knolo == value.knolo ? linked : nil
		KnoloPage(knolo: value.knolo, route: $routes[value.knolo], linkedRoute: link?.route, windowPage: windowPage)
			.id(PageIdentity(knolo: value.knolo, link: link?.id))
			.toolbar { WindowToolbar(windowPage: windowPage, value: $value, downloads: downloads) }
			.toolbar(removing: .title)
			.toolbarBackgroundVisibility(.hidden, for: .windowToolbar)
			// A Knolo of this Mac is named by its identity, a Radius Knolo by its listing while the directory has it.
			.navigationTitle(Text(verbatim: directory?.knolo(value.knolo)?.name ?? value.knolo.name))
			.focusedSceneValue(\.windowKnolo, value.knolo)
			.focusedSceneValue(\.windowPage, windowPage)
			.historyMoves(of: windowPage)
			.pageReload(of: windowPage)
			.windowDownloads(downloads, window: value.window)
			.environment(\.openKnolo, windows.map { OpenKnoloAction(openWindow: openWindow, windows: $0) })
			// An own Knolo of the account that This Mac's Knolo registered as is This Mac's: a window on its Radius identity
			// (restored, say) takes the local one, so its switcher, its start, its cover and its routes are those of a
			// window opened on it.
			.onChange(of: directory?.knolo(value.knolo)?.id, initial: true) { _, found in
				guard let found, found != value.knolo else { return }
				// The same Knolo: its page made anew at the route this one shows (a link's until it shows another). Only a
				// page of this Knolo tells it: after a switch the model may still be the Knolo before's (SwiftUI has not
				// made the new page yet). Else the route remembered for this identity, else for the local one.
				routes[found] = windowPage.shownRoute(of: value.knolo) ?? routes[value.knolo] ?? routes[found]
				value.knolo = found
			}
			// A link's page (LinkOpener.swift) for the Knolo the window shows: a page not made yet loads its route first,
			// one there is made anew at it. One for another Knolo (the window switched before taking it) is dropped.
			.onChange(of: windows?.link(of: value.window).waiting, initial: true) {
				guard let page = windows?.link(of: value.window).take(showing: value.knolo, in: directory) else { return }
				if windowPage.model == nil {
					routes[value.knolo] = page.route
				} else {
					linked = Linked(knolo: value.knolo, route: page.route)
				}
			}
			.onAppear { windows?.show(value) }
			.onChange(of: value) {
				windows?.show(value)
				// Another Knolo: the link's page is no more the one to make again on coming back.
				if let link = linked, link.knolo != value.knolo { linked = nil }
			}
			.onDisappear { windows?.close(value) }
	}
}

/// A link's page a window made its page anew for: the window's Knolo and the link's route, a page of its own each time.
private struct Linked {
	/// This link's page, apart from an earlier one at the same route.
	let id = UUID()
	/// The window's Knolo as the window took the link.
	let knolo: Knolo.ID
	/// The link's route.
	let route: String
}

/// The identity of a window's page: its Knolo, and the link's page it was made for, if any.
private struct PageIdentity: Hashable {
	/// The window's Knolo.
	let knolo: Knolo.ID
	/// The link's page it was made for (`Linked.id`), if any.
	let link: UUID?
}

/// The page a window shows, for its bar and the History menu.
///
/// It holds the page's model weakly: a page switched away from goes with its own view, once its requests end, as one
/// in a closed window does; the view graph keeps a strong one past both (measured).
@MainActor
@Observable
final class WindowPage {
	/// The model of the page, while it is the window's.
	private(set) weak var model: KnoloWindowModel?
	/// The Knolo the page shows, as its window named it when the page was made.
	@ObservationIgnored private var knolo: Knolo.ID?

	/// The page of `model`, showing the Knolo `knolo`, is the window's.
	func show(_ model: KnoloWindowModel, of knolo: Knolo.ID) {
		self.model = model
		self.knolo = knolo
	}

	/// The page of `model` went: the window has none, unless the page of the Knolo switched to told its own already.
	func went(_ model: KnoloWindowModel?) {
		if self.model === model { self.model = nil }
	}

	/// The route the window's page shows if it is a page of the Knolo `knolo`; none for another Knolo's (a switch under way).
	func shownRoute(of knolo: Knolo.ID) -> String? {
		self.knolo == knolo ? model?.pageModel.shownRoute : nil
	}
}

/// The window's bar, from its leading edge: Back and Forward, Home, the Knolo switcher, then the flexible space; at its
/// trailing edge, Downloads once the app has a download.
struct WindowToolbar: ToolbarContent {
	/// The page the window shows.
	let windowPage: WindowPage
	/// The window and its Knolo.
	@Binding var value: KnoloWindow.Value
	/// The app's downloads, if any.
	let downloads: Downloads?

	var body: some ToolbarContent {
		ToolbarItem(placement: .navigation) { BackForwardControl(windowPage: windowPage) }
		ToolbarItem(placement: .navigation) { HomeControl(windowPage: windowPage) }
		ToolbarItem(placement: .navigation) { KnoloSwitcher(value: $value) }
		ToolbarSpacer(.flexible)
		if let downloads, !downloads.items.isEmpty {
			ToolbarItem(placement: .primaryAction) { DownloadsControl(downloads: downloads, window: value.window) }
		}
	}
}

extension FocusedValues {
	/// The Knolo of the window in front, for the menu bar's commands.
	@Entry public var windowKnolo: Knolo.ID?
	/// The page of the window in front, for the History menu and View › Reload.
	@Entry var windowPage: WindowPage?
}
