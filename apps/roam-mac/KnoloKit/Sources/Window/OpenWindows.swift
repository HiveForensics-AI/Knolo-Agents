// The app's open windows, by their values only: each window tells its value as it appears and as it switches its Knolo,
// and takes it back as it goes (KnoloWindow.swift). Opening a Knolo asks it which window to open (OpenKnoloAction.swift): one
// already showing the Knolo, which `openWindow` then brings forward, or a new one. It holds no window: SwiftUI finds the
// window by its value. It also carries a link's page to the window that opens it (LinkOpener.swift): `openWindow`
// takes only the window's value, a stored format (state restoration keeps it) that a route has no place in, so the
// page waits under the window's id (`WindowLink`, which only that window observes) until the window takes it
// (KnoloWindow.swift): a new window loads its route first, one already open makes its page anew there. The page names the
// Knolo it is for: a window that switched to another Knolo before taking it drops it.

import Foundation
import Observation

/// The app's open windows, by their values.
@MainActor
@Observable
public final class OpenWindows {
	/// The values of the open windows, the latest shown last.
	private(set) var values: [KnoloWindow.Value] = []
	/// The links' pages waiting for their windows, by window: each window observes its own only.
	@ObservationIgnored private(set) var links: [UUID: WindowLink] = [:]

	/// The open windows of none.
	public init() {}

	/// The window of `value` is open, showing its Knolo: shown last.
	func show(_ value: KnoloWindow.Value) {
		values.removeAll { $0.window == value.window }
		values.append(value)
	}

	/// The window of `value` went, with any link's page waiting for it.
	func close(_ value: KnoloWindow.Value) {
		values.removeAll { $0.window == value.window }
		links[value.window] = nil
	}

	/// The value of a window showing the Knolo `knolo`: the one that showed it latest; none if no open window does.
	func showing(_ knolo: Knolo.ID) -> KnoloWindow.Value? {
		values.last { $0.knolo == knolo }
	}

	/// The link's page waiting for the window `window`: made on first use, by whichever comes first, a link's ask or
	/// the window reading it in its `body` (`links` is not observed, so that invalidates nothing), gone once the window
	/// closed.
	func link(of window: UUID) -> WindowLink {
		if let link = links[window] { return link }
		let link = WindowLink()
		links[window] = link
		return link
	}

	/// The window to open on the Knolo `knolo` in `placement`: one showing it already, for `existingOrNew`, else a new one.
	func window(for knolo: Knolo.ID, _ placement: OpenKnoloAction.Placement) -> KnoloWindow.Value {
		switch placement {
		case .existingOrNew: showing(knolo) ?? KnoloWindow.Value(knolo: knolo)
		case .newWindow: KnoloWindow.Value(knolo: knolo)
		}
	}
}

/// A link's page waiting for one window: the Knolo it is for and its route.
@MainActor
@Observable
final class WindowLink {
	/// The page waiting, the latest ask replacing one not taken.
	private(set) var waiting: LinkedPage?

	/// A link asks the window to show `page`.
	func ask(_ page: LinkedPage) {
		waiting = page
	}

	/// Takes the page waiting, once: if it is for the Knolo `knolo` the window shows, the same Knolo in `directory` (a Radius
	/// identity and the local one it resolves to) included; a page for another Knolo (the window switched before taking
	/// it) is dropped.
	func take(showing knolo: Knolo.ID, in directory: KnoloDirectory?) -> LinkedPage? {
		guard let page = waiting else { return nil }
		waiting = nil
		let resolved = { (id: Knolo.ID) in directory?.knolo(id)?.id ?? id }
		return resolved(page.knolo) == resolved(knolo) ? page : nil
	}
}
