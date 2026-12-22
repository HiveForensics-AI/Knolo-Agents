// The app's one directory of Knolos: its sources in order, their Knolos merged by identity (one Knolo, its routes best first,
// whatever lists it, shown in the section of the source that lists it first), an own Knolo of the Radius account merged
// into the Knolo of an earlier source that registered as it (This Mac's, by its Radius server id, among the account's
// own Knolos: the same Knolo, reached on this Mac first), and when each source refreshes. The delegate owns it for the
// app's life; the windows and menus read it from the environment and update by themselves as it changes
// (`@Observable`): no view runs a refresh. Anything that knows the Knolos may have changed asks through the environment's
// `refreshKnolos` (RefreshKnolosAction.swift).
//
// It runs its table (KnoloDirectoryState.swift): the launch's end (`launched`, once the app runs where it stays), then the
// triggers it follows itself: the app becoming active, any menu beginning to track (one app-wide observer: AppKit tells
// no more; the Dock's menu as it opens, `dockMenuOpened`), and the end of any of its own starts or stops of this Mac's
// Knolos (LocalKnolos.swift). The menu bar item's menu is a menu like any other: it posts the same notification as it begins
// tracking (measured, 2026-12-17: `NSMenu.didBeginTrackingNotification` with the status item's own menu as its
// object). Each effect is a source's refresh, run in a task whose end tells the table.

import Foundation
import Observation

/// The app's directory of Knolos.
@MainActor
@Observable
public final class KnoloDirectory {
	/// Its sources, in the order the menus show them.
	let sources: [any KnoloSource]
	/// When the sources refresh.
	private(set) var machine: KnoloDirectoryMachine

	/// The starts it follows, if any.
	@ObservationIgnored let localKnolos: LocalKnolos?
	@ObservationIgnored private var localFollower: UUID?
	/// The app's activation and the menus' tracking, followed for the directory's life.
	@ObservationIgnored private var observers: Observers<KnoloDirectory>?

	/// The directory of `sources`; every source refreshes once a start of `localKnolos` ended.
	init(sources: [any KnoloSource], localKnolos: LocalKnolos? = nil) {
		self.sources = sources
		self.localKnolos = localKnolos
		machine = KnoloDirectoryMachine(sources: sources.count)
		localFollower = localKnolos?.follow { [weak self] _, state in
			switch state {
			case .started, .stopped: self?.apply(.settled)
			case .idle, .checking, .attached, .copying, .warming, .starting, .failed, .unavailable, .stopping: break
			}
		}
		let observers = Observers(self)
		observers.observe(.didBecomeActive) { $0.apply(.activated) }
		observers.observe(.menuDidBeginTracking) { $0.apply(.menuOpened) }
		self.observers = observers
	}

	isolated deinit {
		if let localFollower { localKnolos?.unfollow(localFollower) }
	}

	/// Every source's Knolos, merged by identity, in the sources' order (`merged`).
	var knolos: [Knolo] {
		merged.map(\.knolo)
	}

	/// The Knolos of this Mac that something runs (`Knolo.State.isOn`): the ones the question whether to keep the Knolos running
	/// is about.
	var onHere: [Knolo] {
		knolos.filter { knolo in
			switch knolo.id {
			case .local: knolo.state.isOn
			case .radius: false
			}
		}
	}

	/// The Knolos the menus show of `source`: the merged Knolos it lists first, so a Knolo listed by several sources shows once,
	/// in the section of its first.
	func knolos(of source: any KnoloSource) -> [Knolo] {
		merged.filter { $0.source == source.identity }.map(\.knolo)
	}

	/// The Knolo `id` names, if a source lists it; for an own Knolo of the Radius account a Knolo of another source registered
	/// as, that Knolo (`merged`), so a window restored on its Radius identity finds it.
	func knolo(_ id: Knolo.ID) -> Knolo? {
		let found = links[id] ?? id
		return merged.first { $0.knolo.id == found }?.knolo
	}

	/// Every source's Knolos, merged by identity, in the sources' order, each with the source that lists it first.
	///
	/// A Knolo listed by several sources is one, named as its first source says, in the state the sources know best
	/// (`state(_:_:)`), its routes those of each source in turn. An own Knolo of the Radius account a Knolo of an earlier
	/// source registered as (`links`: This Mac's, the same Knolo reached on this Mac) is that Knolo, its Radius route after
	/// that Knolo's own; the app's sources list This Mac first.
	private var merged: [(knolo: Knolo, source: ObjectIdentifier)] {
		let links = self.links
		var merged: [(knolo: Knolo, source: ObjectIdentifier)] = []
		var index: [Knolo.ID: Int] = [:]
		for source in sources {
			for knolo in source.listing.knolos {
				let id = links[knolo.id] ?? knolo.id
				guard let at = index[id] else {
					index[id] = merged.count
					merged.append((knolo, source.identity))
					continue
				}
				let first = merged[at].knolo
				merged[at].knolo = Knolo(
					id: first.id, name: first.name, state: Self.state(first.state, knolo.state),
					routes: first.routes + knolo.routes.filter { !first.routes.contains($0) },
					radiusServer: first.radiusServer ?? knolo.radiusServer, showable: first.showable)
			}
		}
		return merged
	}

	/// The state of a Knolo as the sources know it best, from `first`, its first source's, and `later`, another's: the
	/// first's, unless it could not tell (unknown, not answering) and the other saw it run.
	///
	/// A Knolo this Mac lists stopped and Radius online stays stopped: one Knolo can't be both, so the link is stale (Radius
	/// still names a server id this Knolo no longer connects as), and this Mac's word, read here, holds. Radius offline
	/// tells no state: a Knolo runs offline while its remote access is off.
	private static func state(_ first: Knolo.State, _ later: Knolo.State) -> Knolo.State {
		switch (first, later) {
		case (.unknown, .running), (.notAnswering, .running): .running
		default: first
		}
	}

	/// The Radius identities of the sources' Knolos linked to another of their Knolos, each with that Knolo's identity: an own
	/// Knolo of the Radius account (in its organization, not shared with it) to the first Knolo that registered as its
	/// server id.
	///
	/// The same server id is not enough: Radius keeps a server id unique only within an organization, so a Knolo shared
	/// with the account from another organization may have the id This Mac's Knolo registered as. A Knolo makes a new server
	/// id for any other gateway, organization or account (the Radius plugin's `remote.ts`, `serverOf`), so the
	/// account's own Knolo with that id is This Mac's registration; a Knolo shared with the account is never This Mac's own.
	private var links: [Knolo.ID: Knolo.ID] {
		let knolos = sources.flatMap(\.listing.knolos)
		var registered: [String: Knolo.ID] = [:]
		for knolo in knolos {
			if let server = knolo.radiusServer, registered[server] == nil { registered[server] = knolo.id }
		}
		var links: [Knolo.ID: Knolo.ID] = [:]
		for knolo in knolos where !knolo.shared {
			if case .radius(_, _, let server) = knolo.id, let local = registered[server] { links[knolo.id] = local }
		}
		return links
	}

	/// The launch's steps ended (the app runs where it stays): every source refreshes.
	public func launched() {
		apply(.launched)
	}

	/// Asks every source anew (`RefreshKnolosAction`): now, or once more after a refresh under way.
	func refresh() {
		apply(.asked)
	}

	/// The Dock's menu is opening: AppKit may tell no menu's tracking for it.
	public func dockMenuOpened() {
		apply(.menuOpened)
	}

	/// Moves the table with `event` and runs what it asks for.
	private func apply(_ event: KnoloDirectoryMachine.Event) {
		var next = machine
		let effects = next.take(event)
		machine = next
		for effect in effects {
			switch effect {
			case .refresh(let index):
				let source = sources[index]
				Task {
					await source.refresh()
					apply(.refreshed(source: index))
				}
			}
		}
	}
}
