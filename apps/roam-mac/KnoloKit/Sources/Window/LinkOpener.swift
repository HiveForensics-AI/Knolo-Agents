// Opening a Knolo's page in the app from a link (a deep link of the app's scheme naming the Knolo's id and a route,
// DeepLink.swift). A shared Knolo's link opens in the browser; the person may open its page in the app instead. Planned,
// not built yet: the "Open in Knolo" offer beside the link, made by the Radius shell or by the radius plugin's page,
// either offering the release's scheme and the dev build's. The app is a host: it never resolves the id. It asks the
// default Knolo which Knolo the id names (`knolo-look-up`, KnoloLookUp.swift) and opens a fresh page of that Knolo at the link's route
// (`LinkedPage`) through SwiftUI's `openWindow`, as the menu bar item opens a Knolo (`OpenKnoloAction`, `existingOrNew`, the
// background told first): the window already showing that Knolo comes forward, its page made anew at the route, else a
// new window loads the route first (KnoloWindow.swift). On the answer, with no check of the app's own (owner): `knolo` means
// Radius listed that Knolo for the account just now. A Radius identity a Knolo of This Mac registered as opens that Knolo of
// This Mac where the directory knows it so; else the window takes the local identity once the directory does, carrying
// the route (KnoloWindow.swift). A Knolo that does not answer, its window says so (its cover); a link to a p2 Knolo opens a
// window that cannot show its page (owner, accepted).
//
// A link either opens its Knolo or nothing happens (owner): any other outcome (a URL that is no deep link, an id no relay
// the app opens knows, Radius out of reach or signed out, the default Knolo not running, still starting or too old) opens
// no window and shows nothing; its reason (`LinkFailure`) is logged, here only. With none of its windows on screen, the
// app steps back (`NSApp.hide`: macOS activates the app before it, as the link stays open there); with one on screen,
// Knolo stays in front (owner, accepted: the browser then does not get the focus back). A link a later one superseded
// leaves that to the later one. A link never starts, stops, signs in or signs out anything by itself.
//
// How a deep link comes: to the app's delegate (`application(_:open:)`), not to a window. SwiftUI routes an external
// URL only to a scene's window and makes one when none takes it, which a link that opens nothing must not; so the
// window group takes no external event (`handlesExternalEvents(matching: [])`, App/KnoloApp.swift), and the delegate hands
// the URLs here (`receive`). Measured on macOS 27.2.1: so, a URL with a window open opens no second window, with none
// open makes none, and a launch by a URL opens none; the delegate gets each URL, at a launch before
// `applicationDidFinishLaunching`. A launch by a link that opens nothing leaves the app running with no window, in the
// Dock (owner, accepted); a click there opens the default window (SwiftUI's own reopen).
//
// When: one queue (an `AsyncStream` of the URLs) that one task drains, so links are handled one at a time in arrival
// order and the latest wins; a link that failed once a later one had come is superseded. A link waits on state the app
// has, never on a timer, through Observation's `Observations`: the launch's end (the directory of Knolos leaves `waiting`
// exactly then, KnoloDirectoryState.swift), before which nothing acts, a URL that is no deep link neither; then, while the
// app's start of the default Knolo checks, copies, warms or starts (LocalKnolo.swift; the start is bounded itself, its
// programs' deadlines), the link waits; then the default Knolo is asked on its socket, whatever the start's end: one
// started in Terminal meanwhile answers (the app never starts it for a link).

import AppKit
import OSLog

/// The page a link names: its Knolo and the route of the page.
struct LinkedPage: Equatable {
	/// Its Knolo, as the directory knows it.
	let knolo: Knolo.ID
	/// The route of its page: a path with its query and fragment.
	let route: String
}

/// Opens the Knolos' pages the app's deep links name, one at a time in arrival order: each opens its Knolo, or nothing
/// happens.
@MainActor
final class LinkOpener {
	/// What a link does in the app.
	struct Actions {
		/// Opens `page`: a fresh page of its Knolo at its route, in the window showing that Knolo, else in a new window.
		var open: @MainActor (LinkedPage) -> Void
		/// A link opened nothing, for the reason given (logged already): none of the app's windows on screen, the app
		/// steps back for the one in front before the link; a link a later one superseded leaves that to the later.
		var openedNothing: @MainActor (LinkFailure) -> Void
	}

	/// The links to handle, in arrival order: one task takes them one at a time, holding the opener weakly between
	/// links (strongly while it handles one).
	private let links: AsyncStream<URL>.Continuation
	/// How many links came.
	private var arrived = 0
	/// How many links were taken to be handled: the number of the one being handled.
	private var taken = 0
	/// The default Knolo's start, whose command channel is asked.
	private let defaultKnolo: LocalKnolo
	/// The app's directory of Knolos: its table says the launch's end, and a Radius identity a Knolo of This Mac registered
	/// as opens that Knolo of This Mac.
	private let directory: KnoloDirectory
	/// The app's URL scheme: its bundle identifier.
	private let scheme: String
	/// What a link does in the app.
	private let actions: Actions

	/// The opener of the deep links of the scheme `scheme` (the app's bundle identifier), asking the default Knolo
	/// `defaultKnolo` starts, finding the Knolos in `directory`, doing what `actions` say.
	init(defaultKnolo: LocalKnolo, directory: KnoloDirectory, scheme: String, actions: Actions) {
		self.defaultKnolo = defaultKnolo
		self.directory = directory
		self.scheme = scheme
		self.actions = actions
		let (stream, links) = AsyncStream.makeStream(of: URL.self)
		self.links = links
		// Weakly while it waits for the next link: the opener goes once no one holds it and no link is being handled,
		// its stream finished then (`deinit`), which ends the task.
		Task { [weak self] in
			for await url in stream {
				await self?.handle(url)
			}
		}
	}

	deinit {
		links.finish()
	}

	/// The app was asked to open `urls` (its delegate's `application(_:open:)`): each opens its Knolo, else nothing
	/// happens (logged), in arrival order.
	func receive(_ urls: [URL]) {
		for url in urls {
			arrived += 1
			links.yield(url)
		}
	}

	/// Handles the deep link `url`, the next in arrival order: opens its Knolo's page, else logs why not and says so (as
	/// `superseded` once a later link came).
	private func handle(_ url: URL) async {
		taken += 1
		let number = taken
		do throws(LinkFailure) {
			actions.open(try await page(of: url))
		} catch {
			let failure = arrived > number ? .superseded : error
			Logger.knolos.info("link: opened nothing: \(String(describing: failure), privacy: .public)")
			actions.openedNothing(failure)
		}
	}

	/// The Knolo's page the deep link `url` names, once the launch's steps ran (nothing acts before, a URL that is no deep
	/// link neither) and the default Knolo answered.
	private func page(of url: URL) async throws(LinkFailure) -> LinkedPage {
		for await launched in Observations({ self.directory.machine.phase != .waiting }) where launched { break }
		let link = try DeepLink(url, scheme: scheme)
		// The app's start runs: its end decides nothing, the socket's answer does (a Knolo started in Terminal meanwhile).
		for await starting in Observations({ self.defaultKnolo.state.isStarting }) where !starting { break }
		switch try await lookUp(link) {
		case .knolo(let id):
			// Radius listed it for the account just now: opened as named, This Mac's if the directory knows it so (else
			// the window takes the local identity once it does). A Knolo that does not answer, its window says so.
			let knolo = directory.knolo(id)?.id ?? id
			Logger.knolos.info("link: opens \(knolo.name, privacy: .public)")
			return LinkedPage(knolo: knolo, route: link.route)
		case .otherRelay(let relay): throw .otherRelay(relay)
		case .notClaimed: throw .notClaimed
		case .unreachable: throw .unreachable
		case .signedOut: throw .signedOut
		}
	}

	/// The default Knolo's answer about the Knolo `link` names at its route.
	private func lookUp(_ link: DeepLink) async throws(LinkFailure) -> KnoloLookUp {
		do {
			return try await defaultKnolo.channel.lookUp(knolo: link.knolo, route: link.route)
		} catch CommandChannelError.starting {
			throw .starting
		} catch CommandChannelError.noKnolo, CommandChannelError.silent {
			throw .notRunning
		} catch CommandChannelError.unknownCommand {
			throw .outdated
		} catch {
			throw .unreadable(String(describing: error))
		}
	}
}

extension LinkOpener.Actions {
	/// The app's: a page opens through SwiftUI's `openWindow`, which the scenes hand over (`windowOpener`), as the menu
	/// bar item opens a Knolo, the app's open windows (`windows`) carrying the route and its background (`background`)
	/// told first (back into the Dock and forward); a link that opened nothing, unless a later one superseded it, hides
	/// the app while none of its windows is on screen (macOS then activates the app in front before), and leaves Knolo in
	/// front while one is.
	static func app(windowOpener: WindowOpener, windows: OpenWindows, background: Background) -> Self {
		Self(
			open: { page in
				guard let openWindow = windowOpener.openWindow else {
					return Logger.knolos.error("link: no window opens before the scenes are made")
				}
				OpenKnoloAction(openWindow: openWindow, windows: windows, background: background)(
					page.knolo, .existingOrNew, route: page.route)
			},
			openedNothing: { failure in
				if case .superseded = failure { return }
				// The windows a person uses: the menu bar item's and the alerts' cannot become main.
				let onScreen = NSApp.windows.contains { $0.isVisible && $0.canBecomeMain }
				// AppKit: SwiftUI has no way to step the app back for the app before it.
				guard !onScreen else { return }
				Logger.knolos.info("link: steps back, none of its windows on screen")
				NSApp.hide(nil)
			})
	}
}
