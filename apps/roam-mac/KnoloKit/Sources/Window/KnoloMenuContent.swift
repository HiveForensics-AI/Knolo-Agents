// The content of the SwiftUI menus of Knolos: the switcher's (KnoloSwitcher.swift) and the Dock's (KnoloAppDelegate.swift,
// through `NSHostingMenu`). One SwiftUI view: a section per source, in the directory's order, titled as the source,
// with a line while it has no answer yet or its last refresh failed (its Knolos then the ones it had), and each Knolo by its
// name and its state (`KnoloMenuLabel`): its dot before the name in the switcher; a line under the name while it does not
// run in the Dock's menu, which draws no item's image (measured). The menu bar item's menu is AppKit's, its Knolos rows of
// their own (KnoloMenuRow.swift). A source of an account that is signed out offers its sign-in instead ("Sign In to
// Radius…": in the person's browser, BrowserSignIn.swift, no window of the app's). One whose account is not offered
// Knolos, or that cannot list where it asks (an older default Knolo), is left out. Which menu it fills is a value of its own
// (`Menu`). The Knolos are the directory's of the source (`KnoloDirectory.knolos(of:)`: an own Knolo of the account that This
// Mac's Knolo registered as is This Mac's); the Knolos others share with the account follow its own in a section of their
// own, "Shared with you". A Knolo the app cannot show (a p2 Knolo of the Radius account) is listed, disabled, with a line
// saying so. SwiftUI keeps the menu AppKit draws in step with the directory, also while it is open: when it opens, the
// directory refreshes by itself (any menu's tracking, KnoloDirectory.swift), and an answer that comes meanwhile shows in
// place.
//
// A pick either sets the window's Knolo, through toggles that check the window's Knolo (the switcher), or opens a Knolo in a
// window (the Dock). Either way a picked Knolo of this Mac that does not run is started (LocalKnolos.swift, `picked`): its
// window shows the start's progress on its cover. ⌥ held as an item is picked opens a new window instead: read from the
// pick's own event (`NSApp.currentEvent`), as an item's action runs once the menu closed, when the keys may be released
// already (`NSEvent.modifierFlags` misses a quick ⌥). No alternate items: the item stays as it is while ⌥ is held.

import AppKit
import SwiftUI

/// The content of a menu of Knolos.
struct KnoloMenuContent: View {
	/// What a pick does.
	enum Pick {
		/// Sets the window's Knolo, checked in the menu.
		case window(Binding<Knolo.ID>)
		/// Opens the Knolo with `open` in `placement`, else in a new window with ⌥.
		case open(OpenKnoloAction?, OpenKnoloAction.Placement)
	}

	/// Which menu it fills.
	enum Menu {
		/// The window's switcher: each Knolo's state dot before its name; a signed-out account's section offers its
		/// sign-in.
		case switcher
		/// The Dock's menu: each Knolo's state a line under its name (the Dock draws no item's image: measured).
		case dock

		/// How its items show a Knolo's state.
		var look: KnoloMenuLabel.Look {
			switch self {
			case .switcher: .dot
			case .dock: .subtitle
			}
		}
	}

	let directory: KnoloDirectory
	let pick: Pick
	/// Which menu it fills.
	let menu: Menu

	var body: some View {
		ForEach(directory.sources, id: \.identity) { source in
			switch source.listing {
			case .notEnabled, .unavailable: EmptyView()
			case .loading, .loaded, .failed, .signedOut: section(of: source)
			}
		}
	}

	/// The section of `source`: its header, its line, its own Knolos; then the Knolos shared with its account, under a
	/// section of their own.
	@ViewBuilder private func section(of source: any KnoloSource) -> some View {
		let knolos = directory.knolos(of: source)
		Section(source.title) {
			switch source.listing {
			case .loading: Text("Looking for Knolos…", bundle: .module)
			case .failed: Text("Couldn't list the Knolos.", bundle: .module)
			case .signedOut(let signIn):
				Button(String(localized: "Sign In to \(source.title)…", bundle: .module)) { BrowserSignIn.app(signIn) }
			case .loaded, .notEnabled, .unavailable: EmptyView()
			}
			items(knolos.filter { !$0.shared })
		}
		let shared = knolos.filter(\.shared)
		if !shared.isEmpty {
			Section(String(localized: "Shared with you", bundle: .module)) { items(shared) }
		}
	}

	/// An item for each of `knolos`.
	@ViewBuilder private func items(_ knolos: [Knolo]) -> some View {
		switch pick {
		case .window(let selection):
			// Toggles, not an inline picker: a picker is a section of its own, drawn with a line under the source's
			// header.
			ForEach(knolos) { knolo in
				Toggle(
					isOn: Binding(
						get: { selection.wrappedValue == knolo.id },
						set: { _ in
							selection.wrappedValue = knolo.id
							directory.localKnolos?.picked(knolo)
						})
				) {
					KnoloMenuLabel(knolo: knolo, look: menu.look)
				}
				.disabled(!knolo.showable)
			}
		case .open(let open, let placement):
			ForEach(knolos) { knolo in
				Button {
					open?(knolo.id, Self.placement(placement, for: NSApp.currentEvent))
					directory.localKnolos?.picked(knolo)
				} label: {
					KnoloMenuLabel(knolo: knolo, look: menu.look)
				}
				.disabled(!knolo.showable)
			}
		}
	}

	/// Whether `event`, a pick's own, asks for a new window: ⌥ held.
	static func asksForNewWindow(_ event: NSEvent?) -> Bool {
		event?.modifierFlags.contains(.option) == true
	}

	/// Where a pick made with `event` opens its Knolo, in a menu that opens it in `placement`: a new window with ⌥.
	static func placement(_ placement: OpenKnoloAction.Placement, for event: NSEvent?) -> OpenKnoloAction.Placement {
		asksForNewWindow(event) ? .newWindow : placement
	}
}

/// A Knolo in a menu: its name and its state, in one of two looks, with a line under it for a Knolo the app cannot show
/// (the item's subtitle: AppKit's, from the second text).
struct KnoloMenuLabel: View {
	/// How a menu's item shows a Knolo's state.
	enum Look {
		/// Its state dot before its name: the switcher's.
		///
		/// Shown always: from macOS 27 AppKit hides a menu item's image unless the item asks for it
		/// (`NSMenuItem.preferredImageVisibility`), and the dot is the Knolo's state, no decoration. SwiftUI asks for it
		/// for a label styled title and icon (measured: `.visible`; `.automatic` without, and no dot drawn).
		case dot
		/// Its name alone, its state a line under it while it does not run, and the state's words as the item's help:
		/// the Dock's, which draws no item's image.
		case subtitle
	}

	let knolo: Knolo
	let look: Look

	var body: some View {
		switch look {
		case .dot:
			Label {
				Text(verbatim: knolo.name)
			} icon: {
				KnoloStateDot(state: knolo.state)
			}
			.labelStyle(.titleAndIcon)
			if !knolo.showable { Text("This app can't show this Knolo.", bundle: .module) }
		case .subtitle:
			Text(verbatim: knolo.name)
				// The item's help (its tooltip, measured), which VoiceOver reads: the state of a running Knolo too, which
				// has no line under it. An accessibility label reaches no menu item (measured: its label stays empty).
				.help(Text(verbatim: knolo.state.words))
			if let line = Self.line(of: knolo) { Text(line) }
		}
	}

	/// The line under a Knolo in the subtitle look: why the app cannot show it, else its state while it does not run;
	/// none for a running Knolo, nor for one whose state is not known (nothing to say of it).
	///
	/// A Knolo the app cannot show runs (Radius knows its page only while it is online): its line is that one.
	static func line(of knolo: Knolo) -> LocalizedStringResource? {
		guard knolo.showable else { return LocalizedStringResource("This app can't show this Knolo.", bundle: #bundle) }
		switch knolo.state {
		case .running, .unknown: return nil
		// A key of its own: "Starting" is the state's word, which would make the same symbol.
		case .starting:
			return LocalizedStringResource(
				"Starting line", defaultValue: "Starting…", bundle: #bundle,
				comment: "The line under a starting Knolo's name in the Dock's menu")
		case .stopped: return LocalizedStringResource("Not running", bundle: #bundle)
		case .notAnswering: return LocalizedStringResource("Not answering", bundle: #bundle)
		}
	}
}
