// The app's starts of the Knolos of this Mac (KNOLO-1220; owner-approved, reversing "the app starts only the default Knolo"):
// one start (LocalKnolo.swift) per Knolo of This Mac, keyed by its identity, made when first needed and kept for the app's
// run, all from one copy of the runtime (RuntimeCopies.swift, shared with the knolo-roam that lists this Mac's Knolos). The
// default Knolo's start is made with them: the app starts it at launch, and the Radius source and the menu bar's Radius
// sign-in ask its command channel. Another Knolo starts only when the person asks (a pick of a Knolo that does not run in a
// menu of Knolos, `picked`: the switcher, File › New Window for Knolo, the Dock's menu, the menu bar item; its switch; its
// window's Start Knolo or Try Again), or at a launch at login once they switched it on. A Knolo of the Radius account is
// never started by the app, and a build without a runtime (Debug) starts and stops none: its covers keep the command
// that starts a named Knolo.
//
// The person switches each Knolo of This Mac on and off (KNOLO-1220, the switches of the menu bar item's menu): on starts
// it, as a pick of a Knolo that does not run does (`switchOn`, also the cover's Start Knolo and Try Again); off stops it
// (`switchOff`: `knolo-roam [--knolo <name>] stop`). The app remembers each choice in the user defaults (`knolosSwitchedOn`, by
// name): a launch starts the default Knolo unless the person left it switched off, and a launch at login every Knolo left
// switched on (`launched`). The default Knolo is on until the person switches it off; another Knolo is off until they switch
// it on. The Stop answer to the question whether to keep the Knolos running stops every Knolo of This Mac that runs (`stop`),
// for now: it changes no choice, so the next launch starts the default Knolo again.
//
// The directory of Knolos follows every start and stop through `follow` (it refreshes once one ended).

import Foundation

/// The app's starts of this Mac's Knolos, one per Knolo.
///
/// Observable only so the windows read it from the environment, as the app's other models: nothing of it changes that a
/// view shows (each start is observable itself).
@MainActor
@Observable
public final class LocalKnolos {
	/// The default Knolo's start.
	@ObservationIgnored let defaultKnolo: LocalKnolo
	/// Each Knolo's start made so far, the default Knolo's among them.
	@ObservationIgnored private var starts: [Knolo.ID: LocalKnolo]
	/// Who follows every start's state, in the order they began.
	@ObservationIgnored private var followers: [(id: UUID, handler: @MainActor (Knolo.ID, LocalKnoloState) -> Void)] = []

	/// Makes the start of the Knolo `name`.
	@ObservationIgnored private let make: @MainActor (String) -> LocalKnolo
	/// Where the person's choices are kept.
	@ObservationIgnored private let defaults: UserDefaults

	/// The user default of the person's choices: whether each Knolo is switched on, by name.
	static let switchedOnKey = "knolosSwitchedOn"

	/// The starts `make` makes for a Knolo's name, the default Knolo's made now; the person's choices kept in `defaults`.
	init(defaults: UserDefaults, make: @escaping @MainActor (String) -> LocalKnolo) {
		self.make = make
		self.defaults = defaults
		defaultKnolo = make(Knolo.defaultName)
		starts = [.defaultKnolo: defaultKnolo]
		followStart(of: .defaultKnolo, defaultKnolo)
	}

	/// The starts of the Knolos where Knolo Roam keeps them in the app's home folder, from the bundle's payload `payload`,
	/// its copies `copies` (the ones This Mac's knolo-roam shares).
	static func forApp(payload: URL?, copies: RuntimeCopies) -> LocalKnolos {
		LocalKnolos(defaults: .standard) { name in
			LocalKnolo(
				name: name, dataDirectory: Knolo.dataDirectory(of: name, home: .homeDirectory), payload: payload,
				copies: copies)
		}
	}

	/// Whether the app can start Knolos: it carries a runtime (a Debug build does not).
	var canStart: Bool { defaultKnolo.canStart }

	/// The start of the Knolo `id` names, made now if it was not.
	///
	/// One for a Knolo of this Mac with a name Knolo Roam takes; none for a Radius Knolo, which the app never starts.
	func start(of id: Knolo.ID) -> LocalKnolo? {
		if let start = starts[id] { return start }
		guard case .local(let name) = id, Knolo.isKnoloName(name) else { return nil }
		let start = make(name)
		starts[id] = start
		followStart(of: id, start)
		return start
	}

	/// The person picked `knolo` in a menu of Knolos to show it: a Knolo of this Mac that does not run or start is switched on.
	///
	/// As the directory last saw it, and in a build that carries a runtime only. The start asks the Knolo's socket first,
	/// so a Knolo that runs by now is used as it is.
	func picked(_ knolo: Knolo) {
		switch knolo.state {
		case .running, .starting: return
		case .stopped, .notAnswering, .unknown: switchOn(knolo.id)
		}
	}

	/// The person switched the Knolo `id` on: remembered, and started, in a build that carries a runtime.
	func switchOn(_ id: Knolo.ID) {
		guard canStart, let start = start(of: id) else { return }
		remember(start.name, on: true)
		start.startAsked()
	}

	/// The person switched the Knolo `id` off: remembered, and stopped, in a build that carries a runtime.
	func switchOff(_ id: Knolo.ID) {
		guard canStart, let start = start(of: id) else { return }
		remember(start.name, on: false)
		start.stopAsked()
	}

	/// Whether the person left the Knolo `name` switched on: the default Knolo until they switch it off, another once they
	/// switched it on.
	func isSwitchedOn(_ name: String) -> Bool {
		choices[name] ?? (name == Knolo.defaultName)
	}

	/// Whether the person left any Knolo switched on.
	var anySwitchedOn: Bool { isSwitchedOn(Knolo.defaultName) || choices.values.contains(true) }

	/// The app launched, at login (`login`) or not: starts the Knolos the person left switched on, at login, else the
	/// default Knolo if they did; a default Knolo left switched off is stopped.
	func launched(login: Bool) {
		if isSwitchedOn(Knolo.defaultName) { defaultKnolo.startAsked() } else { defaultKnolo.leftOff() }
		guard login else { return }
		for (name, on) in choices where on && name != Knolo.defaultName {
			start(of: .local(name: name))?.startAsked()
		}
	}

	/// Stops each of `knolos` that is a Knolo of this Mac, all at once, its choice kept: the person's Stop answer; returns
	/// once each stop ended.
	func stop(_ knolos: [Knolo]) async {
		let stops = knolos.compactMap { start(of: $0.id) }
		await withTaskGroup { group in
			for start in stops { group.addTask { await start.stop() } }
		}
	}

	/// The person's choices so far, by name.
	///
	/// A trust boundary: the user defaults may hold anything under the key.
	private var choices: [String: Bool] {
		(defaults.dictionary(forKey: Self.switchedOnKey) ?? [:]).compactMapValues { $0 as? Bool }
	}

	/// Remembers that the person switched the Knolo `name` on (`on`) or off.
	private func remember(_ name: String, on: Bool) {
		var choices = choices
		choices[name] = on
		defaults.set(choices, forKey: Self.switchedOnKey)
	}

	/// Calls `handler` with the Knolo and its state at each change of state of any start or stop, on the main actor as it
	/// happens, until `unfollow` with the answer.
	func follow(_ handler: @escaping @MainActor (Knolo.ID, LocalKnoloState) -> Void) -> UUID {
		let id = UUID()
		followers.append((id, handler))
		return id
	}

	func unfollow(_ id: UUID) {
		followers.removeAll { $0.id == id }
	}

	/// Passes each change of the state of `start`, the start of the Knolo `id`, on to the followers.
	private func followStart(of id: Knolo.ID, _ start: LocalKnolo) {
		_ = start.follow { [weak self] state in
			guard let self else { return }
			for follower in followers { follower.handler(id, state) }
		}
	}
}
