// How the app gets a Knolo of this Mac running (KNOLO-1198, part A; every Knolo of This Mac since KNOLO-1220), as one
// explicit state machine per Knolo: a pure function from a state and an event to the next state and its effects, as the
// window's (WindowState.swift). The model (LocalKnolo.swift) runs the effects and tells their results as events.
//
// A start asks the Knolo's socket; a running Knolo is used as it is (Q8); otherwise the app copies its runtime out of the
// bundle (`copyRuntime`) while it reads the login shell's environment, runs the copy's Node once (KNOLO-1375, decision
// 6: macOS checks a new executable at its first run, 1.6 s, so the start after it takes 0.8 s), and runs the copy's
// `knolo-roam start` in that environment, which waits for a Knolo that is starting, leaves a supervisor that still runs in
// charge, and starts one only when there is none. A start runs at launch (the Knolos the person left switched on,
// LocalKnolos.swift) and when the person asks (a pick of a Knolo in a menu, its switch, the cover's Start Knolo or Try Again),
// never by itself later (owner, 2026-12-09, decision 1: over the socket a stop looks like a crash, and a stop must stay
// a stop). One at a time: an ask while one runs is the same start. A bundle without a payload (a Debug build) starts
// nothing. Where the app runs (the move to Applications) is the app's, before its first start (AppMove.swift), not the
// Knolo's.
//
// The start is beside the window's table, not in it: that table is shared with the Windows app and pinned by the host
// bridge's conformance traces, and a start is the Knolo's, which every window showing it shares (one start, one Try
// Again).
//
// The person also stops a Knolo of this Mac from the app (KNOLO-1220: its switch in the menu bar item's menu, the Stop
// answer to the question whether to keep the Knolos running, BackgroundState.swift): the copy's `knolo-roam [--knolo <name>]
// stop` (`stopAsked`, `stopping`), after which the Knolo is `stopped` whatever the stop said (a failed stop is logged, and
// the directory of Knolos says whether the Knolo still runs). A stop is asked of a settled start only, and a start of a
// stopping Knolo waits for the person's next ask; a bundle without a payload stops nothing, as it starts nothing. A Knolo the
// person left switched off is `stopped` from the app's launch (`leftOff`), so its cover offers Start Knolo.

import Foundation

/// Where the start is.
enum LocalKnoloState: Equatable {
	/// No start asked yet: the app is launching, or first decides or makes its move to Applications (AppMove.swift).
	case idle
	/// The Knolo's socket is asked.
	case checking
	/// A running Knolo answered: used as it is; nothing was started.
	case attached
	/// The runtime is copied out of the bundle (or found copied), and the login shell's environment read.
	case copying
	/// The copy's Node runs once; `knolo-roam start` runs in `environment` next.
	case warming(RuntimeCopy, environment: [String: String])
	/// The copy's `knolo-roam start` runs.
	case starting
	/// `knolo-roam start` ended: the Knolo runs.
	case started
	/// The start failed.
	case failed(LocalKnoloFailure)
	/// No Knolo answered and the app carries no runtime (a Debug build): nothing to start.
	case unavailable
	/// The copy's `knolo-roam stop` runs.
	case stopping
	/// The person stopped the Knolo (`knolo-roam stop` ended, or failed: logged), or left it switched off at the app's
	/// launch.
	case stopped

	/// Whether a start is under way: an ask for one now is the same start.
	var isStarting: Bool {
		switch self {
		case .checking, .copying, .warming, .starting: true
		case .idle, .attached, .started, .failed, .unavailable, .stopping, .stopped: false
		}
	}

	/// Whether a start or a stop is under way: the menu bar item's switch waits for it.
	var isBusy: Bool { isStarting || self == .stopping }
}

/// Why a start failed: the app's own reasons, which the cover says in its words (the details are in the app's log),
/// or Knolo Roam's, which it shows as Knolo Roam said it.
enum LocalKnoloFailure: Equatable {
	/// The runtime could not be copied out of the bundle.
	case copy
	/// The copy's Node did not run.
	case node
	/// The copy's `knolo-roam start` could not be run at all: the system did not start its process.
	case notSpawned
	/// `knolo-roam start` did not end in time.
	case timedOut
	/// `knolo-roam start` failed: its last line on standard error, if any, and the log that line names, if any.
	case roam(line: String?, log: URL?)
}

extension LocalKnoloFailure {
	/// Why the start failed, as the cover says it: the app's own reasons in its words, Knolo Roam's as Knolo Roam said it.
	var reason: String {
		switch self {
		case .copy: String(localized: "Knolo's files couldn't be set up.", bundle: .module)
		case .node: String(localized: "Knolo's Node couldn't run.", bundle: .module)
		case .notSpawned: String(localized: "Knolo's start command couldn't be run.", bundle: .module)
		case .timedOut: String(localized: "Knolo took too long to start.", bundle: .module)
		case .roam(let line?, _): line
		case .roam(nil, _): String(localized: "Knolo stopped while starting, without saying why.", bundle: .module)
		}
	}
}

extension LocalKnoloState: CustomStringConvertible {
	/// The state as the app's log says it, for whoever develops the app: plain words, not localized.
	var description: String {
		switch self {
		case .idle: "idle"
		case .checking: "checking"
		case .attached: "attached"
		case .copying: "copying"
		case .warming(let copy, _): "warming \(copy.key)"
		case .starting: "starting"
		case .started: "started"
		case .failed(let failure): "failed: \(failure)"
		case .unavailable: "unavailable"
		case .stopping: "stopping"
		case .stopped: "stopped"
		}
	}
}

/// The start's table: its state and the payload it starts from.
struct LocalKnoloMachine: Equatable {
	/// Where the start is.
	private(set) var state = LocalKnoloState.idle
	/// The bundle's payload (`Contents/Resources/runtime/`): a Release build carries one, a Debug build none.
	let payload: URL?

	init(payload: URL?) {
		self.payload = payload
	}

	/// What happened, as the model tells it.
	enum Event: Equatable {
		/// A start is asked for: the app's launch, or the person's pick, switch, Start Knolo or Try Again.
		case startAsked
		/// The socket was asked: `answered`, a running Knolo answered.
		case asked(answered: Bool)
		/// The runtime's copy is there, and the login shell's environment read.
		case copied(RuntimeCopy, environment: [String: String])
		/// The copy's Node ran once.
		case warmed
		/// `knolo-roam start` ended: the Knolo runs.
		case startEnded
		/// A step failed.
		case failed(LocalKnoloFailure)
		/// A stop is asked for: the person's switch, or their Stop answer.
		case stopAsked
		/// `knolo-roam stop` ended, or failed (logged).
		case stopEnded
		/// The app launched with the Knolo left switched off: it is not started.
		case leftOff
	}

	/// What the model does for a transition; each brings its result back as an event.
	enum Effect: Equatable {
		/// Ask the Knolo's socket: `asked`.
		case ask
		/// Copy the runtime at `payload` out of the bundle and read the login shell's environment: `copied` or
		/// `failed`.
		case copy(payload: URL)
		/// Run the copy's Node once: `warmed` or `failed`.
		case warm(RuntimeCopy)
		/// Run the copy's `knolo-roam start` in `environment`: `startEnded` or `failed`.
		case start(RuntimeCopy, environment: [String: String])
		/// Run the copy of the runtime at `payload`'s `knolo-roam stop`: `stopEnded`.
		case stop(payload: URL)
	}

	/// Takes `event`: the state it leads to, and what the model does for it.
	///
	/// An event the state does not wait for changes nothing.
	mutating func take(_ event: Event) -> [Effect] {
		switch (state, event) {
		case (_, .startAsked) where !state.isBusy:
			state = .checking
			return [.ask]
		case (.checking, .asked(let answered)):
			if answered {
				state = .attached
				return []
			}
			guard let payload else {
				state = .unavailable
				return []
			}
			state = .copying
			return [.copy(payload: payload)]
		case (.copying, .copied(let copy, let environment)):
			state = .warming(copy, environment: environment)
			return [.warm(copy)]
		case (.warming(let copy, let environment), .warmed):
			state = .starting
			return [.start(copy, environment: environment)]
		case (.starting, .startEnded):
			state = .started
			return []
		case (.copying, .failed(let failure)), (.warming, .failed(let failure)), (.starting, .failed(let failure)):
			state = .failed(failure)
			return []
		case (_, .stopAsked) where !state.isBusy:
			guard let payload else { return [] }
			state = .stopping
			return [.stop(payload: payload)]
		case (.stopping, .stopEnded), (.idle, .leftOff):
			state = .stopped
			return []
		default:
			return []
		}
	}
}
