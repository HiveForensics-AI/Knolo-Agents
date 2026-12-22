// The model that gets one Knolo of this Mac running: it runs the effects of the start's table (LocalKnoloState.swift) and
// tells their results as its events. One per Knolo of This Mac, the app's starts (LocalKnolos.swift) making each when first
// needed: the windows showing the Knolo share it, their covers showing its state while they wait for the Knolo
// (WindowCover.swift); the directory of Knolos refreshes once it started (KnoloDirectory.swift).
//
// The effects:
// - `ask`: the Knolo's command channel (CommandChannel.swift): only a running Knolo is used as it is;
// - `copy`: the copy of the bundle's payload in the runtime root, made once per run and shared with the knolo-roam that
//   lists this Mac's Knolos (RuntimeCopies.swift: a start runs the copy of the app's own payload; `Current`, backups and
//   pruning are the updater's, KNOLO-1385), and meanwhile the login shell's environment (LoginEnvironment.swift: about
//   a second, measured);
// - `warm`: the copy's `node --version`;
// - `start`: the copy's `knolo-roam start` (`knolo-roam --knolo <name> start` for a named Knolo) in that environment with the app's
//   home folder as `HOME` (KnoloRoamCommand.swift's `knoloRoamEnvironment`), from the home folder, as a person's `knolo-roam` starts it.
//   Its standard output carries an owner link: never read. A failure shows Knolo Roam's last line, and the log it names
//   (`… see <path>`): the app hardcodes no path of the Knolo's files;
// - `stop`: the copy's `knolo-roam [--knolo <name>] stop`, bounded, in the app's own environment, when the person switches
//   the Knolo off or answers Stop to the question whether to keep the Knolos running (LocalKnolos.swift); `stop()` returns once
//   it ended, for the quit that waits for it.
// Each step's failure of the app's own is logged with its details; the cover says it in its words.

import Foundation
import OSLog

/// The app's start of one Knolo of this Mac.
@MainActor
@Observable
final class LocalKnolo {
	/// The Knolo's name, as Knolo Roam names it (`default` for the default Knolo).
	@ObservationIgnored let name: String
	/// The start's table.
	private(set) var machine: LocalKnoloMachine

	/// Where the start is.
	var state: LocalKnoloState { machine.state }

	/// The Knolo's command channel; the default Knolo's is the one the Radius source asks too (the same Knolo by construction).
	@ObservationIgnored let channel: CommandChannel
	/// The runtime's copies, which the knolo-roam that lists this Mac's Knolos shares.
	@ObservationIgnored private let copies: RuntimeCopies
	@ObservationIgnored private let environment: @Sendable () async -> [String: String]
	/// How long `knolo-roam start` may take.
	@ObservationIgnored private let startDeadline: Duration
	/// The stop under way, if any: `stop()` waits for it.
	@ObservationIgnored private var stopping: Task<Void, Never>?
	/// Who follows the state, in the order they began.
	@ObservationIgnored private var followers: [(id: UUID, handler: @MainActor (LocalKnoloState) -> Void)] = []

	/// How long the copy's first `node --version` may take: 1.6 s on a new copy, 0.03 s after.
	static let warmDeadline = Duration.seconds(30)

	/// How long `knolo-roam start` may take by default: Knolo Roam gives its server 30 s itself.
	static let defaultStartDeadline = Duration.seconds(60)

	/// How long `knolo-roam stop` may take: Knolo Roam gives the server 10 s, kills what is left and waits for it again.
	static let stopDeadline = Duration.seconds(30)

	/// The start of the Knolo `name` (the default Knolo's unless given), its data directory `dataDirectory`.
	///
	/// From the bundle's payload `payload` (nil: none), its copies `copies`; `knolo-roam start` runs in what `environment`
	/// gives, at most `startDeadline`.
	init(
		name: String = Knolo.defaultName, dataDirectory: URL, payload: URL?, copies: RuntimeCopies,
		startDeadline: Duration = LocalKnolo.defaultStartDeadline,
		environment: @escaping @Sendable () async -> [String: String] = { await LoginEnvironment.read() }
	) {
		self.name = name
		channel = CommandChannel(dataDirectory: knoloDataDirectory(dataDirectory))
		self.copies = copies
		self.startDeadline = startDeadline
		self.environment = environment
		machine = LocalKnoloMachine(payload: payload)
	}

	/// Whether the app can start the Knolo: it carries a runtime (a Debug build does not).
	var canStart: Bool { machine.payload != nil }

	/// A start, unless a start or a stop runs: at the app's launch, and at the person's pick of the Knolo in a menu, its
	/// switch, Start Knolo or Try Again.
	func startAsked() {
		apply(.startAsked)
	}

	/// The app launched with the Knolo left switched off: it is not started, and its cover offers Start Knolo.
	func leftOff() {
		apply(.leftOff)
	}

	/// A stop, unless a start or a stop runs: the person's switch.
	func stopAsked() {
		apply(.stopAsked)
	}

	/// A stop, unless a start runs: the person's Stop answer; returns once the stop under way, this one or an earlier
	/// one, ended.
	func stop() async {
		apply(.stopAsked)
		await stopping?.value
	}

	/// Calls `handler` at each change of state, on the main actor as it happens, after the followers before it, until
	/// `unfollow` with the answer.
	func follow(_ handler: @escaping @MainActor (LocalKnoloState) -> Void) -> UUID {
		let id = UUID()
		followers.append((id, handler))
		return id
	}

	func unfollow(_ id: UUID) {
		followers.removeAll { $0.id == id }
	}

	/// Moves the table with `event` and runs what it asks for.
	private func apply(_ event: LocalKnoloMachine.Event) {
		let before = state
		var next = machine
		let effects = next.take(event)
		machine = next
		if state != before {
			// The state first: AppTests' LaunchTests reads each by its line's start.
			Logger.localKnolo.info(
				"local Knolo: \(self.state.description, privacy: .public) (\(self.name, privacy: .public))")
			for follower in followers { follower.handler(state) }
		}
		for effect in effects { run(effect) }
	}

	private func run(_ effect: LocalKnoloMachine.Effect) {
		switch effect {
		case .ask:
			let channel = channel
			Task {
				// Only a running Knolo is used as it is. Anything else is `knolo-roam start`'s: it waits for a Knolo that is
				// starting (its server, or its supervisor between two starts) and names one that does not answer, or a
				// directory that is not the owner's.
				apply(.asked(answered: (try? await channel.origin()) != nil))
			}
		case .copy(let payload):
			let environment = environment
			Task {
				async let read = environment()
				do {
					let copy = try await copies.copy(of: payload)
					apply(.copied(copy, environment: await read))
				} catch {
					Logger.localKnolo.error(
						"local Knolo: the runtime was not copied: \(String(describing: error), privacy: .public)")
					apply(.failed(.copy))
				}
			}
		case .warm(let copy):
			Task {
				let ended = (try? await ChildProcess.run(copy.node, ["--version"], deadline: Self.warmDeadline))?.end
				if ended == .exited(0) { return apply(.warmed) }
				Logger.localKnolo.error(
					"local Knolo: Node did not run: \(ended.map { "\($0)" } ?? "no start", privacy: .public)")
				apply(.failed(.node))
			}
		case .start(let copy, let environment):
			let arguments = Self.arguments(copy, name, "start")
			let startDeadline = startDeadline
			Task {
				let outcome: ChildOutcome
				do {
					outcome = try await ChildProcess.run(
						copy.node, arguments, environment: knoloRoamEnvironment(environment), directory: .homeDirectory,
						deadline: startDeadline)
				} catch {
					Logger.localKnolo.error(
						"local Knolo: knolo-roam did not start: \(String(describing: error), privacy: .public)")
					return apply(.failed(.notSpawned))
				}
				switch outcome.end {
				case .exited(0):
					apply(.startEnded)
				case .timedOut:
					apply(.failed(.timedOut))
				case .exited, .signalled:
					let line = outcome.lastErrorLine
					Logger.localKnolo.error(
						"local Knolo: knolo-roam start ended \(String(describing: outcome.end), privacy: .public)")
					apply(.failed(.roam(line: line, log: line.flatMap(Self.logNamed(in:)))))
				}
			}
		case .stop(let payload):
			stopping = Task {
				await runStop(payload)
				stopping = nil
				apply(.stopEnded)
			}
		}
	}

	/// Runs the copy's `knolo-roam stop`, at most `stopDeadline`; returns once it ended, also when it failed (logged).
	private func runStop(_ payload: URL) async {
		let name = name
		do {
			let copy = try await copies.copy(of: payload)
			let outcome = try await ChildProcess.run(
				copy.node, Self.arguments(copy, name, "stop"),
				environment: knoloRoamEnvironment(ProcessInfo.processInfo.environment), directory: .homeDirectory,
				deadline: Self.stopDeadline)
			Logger.localKnolo.info(
				"local Knolo \(name, privacy: .public): knolo-roam stop ended \(String(describing: outcome.end), privacy: .public)"
			)
		} catch {
			let why = String(describing: error)
			Logger.localKnolo.error(
				"local Knolo \(name, privacy: .public): knolo-roam stop did not run: \(why, privacy: .public)")
		}
	}

	/// The arguments of the copy's knolo-roam running `command` on the Knolo `name`: plain for the default Knolo, as a person's
	/// `knolo-roam` runs it; with `--knolo <name>` for another.
	nonisolated static func arguments(_ copy: RuntimeCopy, _ name: String, _ command: String) -> [String] {
		let knolo = name == Knolo.defaultName ? [] : ["--knolo", name]
		return [copy.roam.path(percentEncoded: false)] + knolo + [command]
	}

	/// The log a line of Knolo Roam's names: an absolute path after its last `; see` and the space after it.
	nonisolated static func logNamed(in line: String) -> URL? {
		guard let range = line.range(of: "; see ", options: .backwards) else { return nil }
		let path = String(line[range.upperBound...]).trimmingCharacters(in: .whitespaces)
		return path.hasPrefix("/") ? URL(filePath: path, directoryHint: .notDirectory) : nil
	}
}
