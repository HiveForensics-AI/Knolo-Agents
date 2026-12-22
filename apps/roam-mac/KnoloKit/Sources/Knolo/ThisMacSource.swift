// The source "This Mac": the Knolos of this Mac, as `knolo-roam list --json` gives them (Knolo Roam owns what a Knolo is), run
// through KnoloRoamCommand.swift. Its answer is wire input, a trust boundary: version 1 only, a state Knolo Roam has no code
// for is `unknown` (the codes, not the text's words), a Knolo without its data directory or with a name Knolo Roam does not
// take (`Knolo.isKnoloName`: the name goes into the cover's command) is left out and logged; a bad answer, or a run that
// failed, keeps the Knolos before in the listing `failed` and is logged.
//
// The default Knolo is always listed, first: the app starts it, and no other. Its data directory is the one the app's
// start asks (`Knolo.ID.presumedRoute`, LocalKnolo.swift), whatever Knolo Roam says, so its windows and its start reach the same
// Knolo; its state is as Knolo Roam lists it, else `unknown`.
//
// Each Knolo says the Radius server id it registered as (`radiusServer`), so the directory makes one Knolo of it and the Knolo
// the Radius account lists as its own with that id, This Mac's (KnoloDirectory.swift). This source finds it, as it alone
// knows each Knolo's data directory and state: a running Knolo is asked (`radius-status`, RadiusCommands.swift; all at once,
// after `knolo-roam list`), and its answer kept per data directory in the user defaults (`radiusServers`), for the Knolo once
// it stopped. A Knolo that says it has none (never linked) is forgotten; one that could not say (an older Knolo, a Knolo that
// stopped meanwhile) keeps what was kept. A stale id at worst shows a Knolo twice until it runs again.
//
// A running Knolo is named by the name an owner gave it at Radius, from the same answer (never by Radius's copy, which
// can't tell it from the device's name); one that has none, an older one that does not say, and a Knolo that does not
// run are named by their local name. The name is kept in memory for a running Knolo that could not say, and dropped once
// it stops: a stopped Knolo can't be asked whether it was renamed.

import Foundation
import OSLog

/// This Mac's Knolos.
@MainActor
@Observable
final class ThisMacSource: KnoloSource {
	/// "This Mac".
	var title: String { String(localized: "This Mac", bundle: .module) }

	private(set) var listing = KnoloListing.loading

	@ObservationIgnored private let roam: KnoloRoamCommand
	/// The app's home folder, whose Knolos folder holds the default Knolo.
	@ObservationIgnored private let home: URL
	/// Where the Knolos' Radius server ids are kept.
	@ObservationIgnored private let defaults: UserDefaults
	/// The names owners gave the running Knolos at Radius, by their data directories' paths.
	@ObservationIgnored private var radiusNames: [String: String] = [:]

	/// How long `knolo-roam list` may take: it asks each Knolo's sockets, at most a few seconds each when one does not
	/// answer.
	static let deadline = Duration.seconds(10)

	/// This Mac's Knolos as `knolo-roam` lists them, the default Knolo in the home folder `home` (the app's) always among them,
	/// their Radius server ids kept in `defaults`.
	init(roam: KnoloRoamCommand, home: URL = .homeDirectory, defaults: UserDefaults = .standard) {
		self.roam = roam
		self.home = home
		self.defaults = defaults
	}

	/// This Mac's Knolos, by their names.
	func lists(_ id: Knolo.ID) -> Bool {
		if case .local = id { true } else { false }
	}

	func refresh() async {
		do {
			let outcome = try await roam.run(["list", "--json"], deadline: Self.deadline)
			guard outcome.end == .exited(0) else {
				throw ListFailure.ended(outcome.end, line: outcome.lastErrorLine)
			}
			let listed = try await Self.read(outcome.output)
			let knolos = Self.knolos(listed, home: home)
			await askRadius(of: knolos)
			listing = .loaded(withRadius(knolos))
			Logger.knolos.info("This Mac: \(listed.count, privacy: .public) Knolos listed")
		} catch {
			let why = String(describing: error)
			Logger.knolos.error("This Mac: knolo-roam list failed: \(why, privacy: .public)")
			let before = listing.knolos
			listing = .failed(why: why, before.isEmpty ? withRadius(Self.knolos([], home: home)) : before)
		}
	}

	/// The user default that keeps the Knolos' Radius server ids, by their data directories' paths.
	static let radiusServersKey = "radiusServers"

	/// Asks each running Knolo of `knolos` its Radius server id and name, all at once, and keeps the answers: an id kept,
	/// none forgotten, a Knolo that could not say keeping what was kept; the names of the running Knolos alone.
	private func askRadius(of knolos: [Knolo]) async {
		let asked = await withTaskGroup(of: (String, RadiusStatus?).self) { group in
			for knolo in knolos where knolo.state == .running {
				guard let directory = Self.dataDirectory(of: knolo) else { continue }
				group.addTask {
					do {
						return (
							directory.path(percentEncoded: false),
							try await CommandChannel(dataDirectory: directory).radiusStatus()
						)
					} catch {
						let why = String(describing: error)
						Logger.knolos.info(
							"This Mac: \(knolo.name, privacy: .public) said no server id: \(why, privacy: .public)")
						return (directory.path(percentEncoded: false), nil)
					}
				}
			}
			var said: [String: RadiusStatus] = [:]
			for await case (let path, let status?) in group { said[path] = status }
			return said
		}
		let before = defaults.dictionary(forKey: Self.radiusServersKey) as? [String: String] ?? [:]
		var kept = before
		for (path, status) in asked { kept[path] = status.server }
		if kept != before { defaults.set(kept, forKey: Self.radiusServersKey) }
		var names: [String: String] = [:]
		for knolo in knolos where knolo.state == .running {
			guard let path = Self.dataDirectory(of: knolo)?.path(percentEncoded: false) else { continue }
			// A Knolo that said it has none has none; one that could not say keeps its name.
			names[path] = asked[path].map(\.name) ?? radiusNames[path]
		}
		radiusNames = names
	}

	/// `knolos`, each with the Radius server id kept for its data directory, and named by the name its owner gave it at
	/// Radius while it runs.
	private func withRadius(_ knolos: [Knolo]) -> [Knolo] {
		let kept = defaults.dictionary(forKey: Self.radiusServersKey) as? [String: String] ?? [:]
		return knolos.map { knolo in
			let path = Self.dataDirectory(of: knolo)?.path(percentEncoded: false)
			return Knolo(
				id: knolo.id, name: path.flatMap { radiusNames[$0] } ?? knolo.name, state: knolo.state, routes: knolo.routes,
				radiusServer: path.flatMap { kept[$0] })
		}
	}

	/// The data directory of `knolo`, a Knolo of this Mac, as the app knows it (`knoloDataDirectory`): the key of its kept id.
	nonisolated private static func dataDirectory(of knolo: Knolo) -> URL? {
		switch knolo.routes.first {
		case .socket(let dataDirectory): knoloDataDirectory(dataDirectory)
		case .radius, nil: nil
		}
	}

	/// A Knolo as `knolo-roam list --json` gives it.
	struct Listed: Equatable {
		let name: String
		let state: Knolo.State
		let dataDirectory: URL
	}

	/// Why a list was not taken.
	enum ListFailure: Error, Equatable {
		/// Knolo Roam ended otherwise than with 0: how, and its last line on standard error.
		case ended(ChildEnd, line: String?)
		/// The answer is no JSON object of version 1 with its `knolos`.
		case badAnswer
		/// The answer is of another version.
		case version(Int)
	}

	/// The Knolos `knolo-roam list --json` printed as `output`.
	///
	/// Its shape: `{ "v": 1, "knolos": [{ "name", "state", "port", "dataDir", "error"? }] }`.
	///
	/// A trust boundary: another version or a malformed answer throws; a state Knolo Roam has no code for is `unknown`; a
	/// Knolo without a name Knolo Roam takes, or without a data directory as an absolute path with no NUL, is left out
	/// (logged). Off the caller's actor (`@concurrent`): it parses up to `ChildProcess.outputLimit`.
	@concurrent static func read(_ output: Data) async throws -> [Listed] {
		struct Version: Decodable { let v: Int }
		struct Answer: Decodable {
			struct Knolo: Decodable {
				let name: String?
				let state: String?
				let dataDir: String?
			}
			let knolos: [Knolo]
		}
		let decoder = JSONDecoder()
		guard let version = try? decoder.decode(Version.self, from: output) else { throw ListFailure.badAnswer }
		guard version.v == 1 else { throw ListFailure.version(version.v) }
		guard let answer = try? decoder.decode(Answer.self, from: output) else { throw ListFailure.badAnswer }
		return answer.knolos.compactMap { knolo in
			guard let name = knolo.name else { return nil }
			// No NUL: the file system's calls end a path at it (`/tmp\0/other` is `/tmp`).
			guard let path = knolo.dataDir, path.hasPrefix("/"), !path.contains("\0") else {
				Logger.knolos.error(
					"This Mac: knolo-roam listed \(name, privacy: .public) with no absolute data directory: left out")
				return nil
			}
			guard Knolo.isKnoloName(name) else {
				Logger.knolos.error(
					"This Mac: knolo-roam listed a Knolo named \(name, privacy: .public), no Knolo's name: left out")
				return nil
			}
			return Listed(
				name: name, state: knolo.state.flatMap { states[$0] } ?? .unknown,
				dataDirectory: URL(filePath: path, directoryHint: .isDirectory))
		}
	}

	/// The states `knolo-roam list --json` gives, by their codes (stable, unlike the text's words).
	///
	/// Something holding the Knolo's channel that cannot be used leaves the Knolo not answering: its server or its supervisor
	/// that does not answer, or a process that could not prove it is the Knolo's (its server's socket, or its supervisor's
	/// pipe).
	nonisolated private static let states: [String: Knolo.State] = [
		"running": .running, "starting": .starting, "stopped": .stopped, "notAnswering": .notAnswering,
		"supervisorNotAnswering": .notAnswering, "unproven": .notAnswering, "supervisorUnproven": .notAnswering,
		"unknown": .unknown,
	]

	/// The Knolos of `listed`: the default Knolo first, in the home folder `home`, its state as listed, else `unknown`; then
	/// the other Knolos as listed, a name listed twice once.
	private static func knolos(_ listed: [Listed], home: URL) -> [Knolo] {
		var knolos = [
			Knolo(
				id: .defaultKnolo, name: Knolo.defaultName,
				state: listed.first { $0.name == Knolo.defaultName }?.state ?? .unknown,
				routes: [Knolo.ID.defaultKnolo.presumedRoute(home: home)])
		]
		var names: Set = [Knolo.defaultName]
		for knolo in listed where names.insert(knolo.name).inserted {
			knolos.append(
				Knolo(
					id: .local(name: knolo.name), name: knolo.name, state: knolo.state,
					routes: [.socket(dataDirectory: knolo.dataDirectory)]))
		}
		return knolos
	}
}
