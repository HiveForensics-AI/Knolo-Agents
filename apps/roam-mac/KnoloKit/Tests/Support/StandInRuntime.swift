// A payload the tests make (StandInRuntime), shared by the start's, the runtime copies', Knolo Roam's and This Mac's
// tests: its Node a stand-in script that records how it is run and acts as `node --version`, `knolo-roam start` and
// `knolo-roam list --json`.

import CryptoKit
import Darwin
import Foundation
import Testing

@testable import KnoloKit

/// A payload with a stand-in Node, a root for its copies and a data directory with no Knolo, in a temporary folder removed
/// by `done`.
///
/// Its Node also acts as `knolo-roam list --json` (the source's tests), with the knolo-roam command anywhere before `list`
/// (the copy's `knolo-roam.js`, or a checkout's `bin.ts` after Node's flags): it records the run, prints `listing`, and
/// fails while `fail` exists.
struct StandInRuntime {
	let folder: URL
	var payload: URL { folder.appending(path: "payload", directoryHint: .isDirectory) }
	var root: URL { folder.appending(path: "copies", directoryHint: .isDirectory) }
	var data: URL { folder.appending(path: "knolo", directoryHint: .isDirectory) }
	/// What the stand-in Node recorded, one line per run.
	var record: URL { folder.appending(path: "record") }
	/// While it exists, the stand-in `knolo-roam start` waits.
	var hold: URL { folder.appending(path: "hold") }
	/// While it exists, the stand-in `knolo-roam start` and `knolo-roam list` fail.
	var fail: URL { folder.appending(path: "fail") }
	/// What the stand-in `knolo-roam list --json` prints.
	var listing: URL { folder.appending(path: "listing") }
	/// The `HOME` each `knolo-roam list` and `knolo-roam start` ran with, one line per run.
	var homesRecord: URL { folder.appending(path: "homes") }

	/// The knolo-roam command's path in a payload.
	static let roam = "knolo-roam/node_modules/@knolo/roam/dist/knolo-roam.js"

	init(differing: Bool = false) throws {
		folder = URL(filePath: "/tmp", directoryHint: .isDirectory)
			.appending(path: "local-knolo-\(UUID().uuidString.prefix(8))", directoryHint: .isDirectory)
		let node = """
			#!/bin/sh
			exec 3>&1
			if [ "$1" = --version ]; then echo "$0 --version" >> '\(record.path)'; echo v26.13.1; exit 0; fi
			line="$0 $*"
			echo "$HOME" >> '\(homesRecord.path)'
			case " $* " in *" list --json ")
				printf '%s|cwd=%s|mark=%s\\n' "$line" "$(pwd)" "$KNOLO_TEST_MARK" >> '\(record.path)'
				if [ -e '\(fail.path)' ]; then /bin/cat '\(listing.path)'; echo "knolo-roam: the list failed" >&2; exit 1; fi
				exec /bin/cat '\(listing.path)'
				;;
			esac
			printf '%s|cwd=%s|mark=%s|out=%s\\n' "$line" "$(pwd)" "$KNOLO_TEST_MARK" "$(/usr/bin/stat -f %HT /dev/fd/3)" \\
				>> '\(record.path)'
			while [ -e '\(hold.path)' ]; do /bin/sleep 0.02; done
			if [ -e '\(fail.path)' ]; then
				echo "knolo-roam: the server did not start: it exited; see /tmp/knolo roam test/logs/server.log" >&2
				exit 1
			fi
			echo "Knolo Roam on x, port 1. Open http://127.0.0.1:1/_knolo-roam/sign-in/owner/#secret"
			"""
		let files = [
			"build.json": #"{ "commit": "abc123", "committedAt": "2026-12-01T15:04:05Z", "node": "v26.13.1" }"#,
			"node/bin/node": node,
			Self.roam: "the command",
		]
		var manifest = ""
		for path in files.keys.sorted() {
			let data = Data(files[path]!.utf8)
			let url = payload.appending(path: path)
			try FileManager.default.createDirectory(
				at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
			try data.write(to: url)
			let hash = SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined()
			manifest += "\(hash) \(differing && path == "build.json" ? data.count + 1 : data.count) \(path)\n"
		}
		try #require(chmod(payload.appending(path: "node/bin/node").path(percentEncoded: false), 0o755) == 0)
		try Data(manifest.utf8).write(to: payload.appending(path: "MANIFEST"))
	}

	/// The start of the default Knolo in `dataDirectory` (this fixture's without one), with `payload`, `knolo-roam start` in
	/// `environment` as the login shell's.
	@MainActor func localKnolo(
		_ dataDirectory: URL? = nil, payload: Bool = true, startDeadline: Duration = LocalKnolo.defaultStartDeadline,
		environment: [String: String] = ["PATH": "/usr/bin:/bin", "KNOLO_TEST_MARK": "login"]
	) -> LocalKnolo {
		LocalKnolo(
			dataDirectory: dataDirectory ?? data, payload: payload ? self.payload : nil,
			copies: RuntimeCopies(root: root),
			startDeadline: startDeadline, environment: { environment })
	}

	/// The starts of this fixture's Knolos, from one copy of the runtime: the default Knolo in this fixture's data directory
	/// without one (else in `dataDirectory`), another `<name>` in `knolos/<name>`; `knolo-roam start` in `environment` as the
	/// login shell's.
	@MainActor func localKnolos(
		_ dataDirectory: URL? = nil, payload: Bool = true,
		environment: [String: String] = ["PATH": "/usr/bin:/bin", "KNOLO_TEST_MARK": "login"]
	) -> LocalKnolos {
		let copies = RuntimeCopies(root: root)
		let payload = payload ? self.payload : nil
		let data = dataDirectory ?? data
		let folder = folder
		return LocalKnolos(defaults: defaults) { name in
			LocalKnolo(
				name: name,
				dataDirectory: name == Knolo.defaultName
					? data : folder.appending(path: "knolos/\(name)", directoryHint: .isDirectory),
				payload: payload, copies: copies, environment: { environment })
		}
	}

	/// The stand-in Node's runs, one line each.
	var runs: [String] {
		((try? String(contentsOf: record, encoding: .utf8)) ?? "").split(separator: "\n").map(String.init)
	}

	/// The `HOME` of each `knolo-roam list` and `knolo-roam start`, in order.
	var homes: [String] {
		((try? String(contentsOf: homesRecord, encoding: .utf8)) ?? "").split(separator: "\n").map(String.init)
	}

	/// The copies in the root, the lock aside.
	var copies: [String] {
		((try? FileManager.default.contentsOfDirectory(atPath: root.path(percentEncoded: false))) ?? [])
			.filter { $0 != ".lock" }
	}

	/// Writes `contents` into the payload's file `path` and lists it so in the manifest: another payload, one that
	/// matches its manifest.
	func rewrite(_ path: String, _ contents: String) throws {
		let data = Data(contents.utf8)
		try data.write(to: payload.appending(path: path))
		let manifest = payload.appending(path: "MANIFEST")
		let hash = SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined()
		let lines = try String(contentsOf: manifest, encoding: .utf8).split(separator: "\n").map {
			$0.hasSuffix(" \(path)") ? "\(hash) \(data.count) \(path)" : String($0)
		}
		try Data((lines.joined(separator: "\n") + "\n").utf8).write(to: manifest)
	}

	func touch(_ file: URL) {
		FileManager.default.createFile(atPath: file.path(percentEncoded: false), contents: nil)
	}

	/// The user defaults of the fixture's starts: the person's switches of its Knolos.
	var defaults: UserDefaults { UserDefaults(suiteName: defaultsName)! }
	private var defaultsName: String { "pikit-tests-\(folder.lastPathComponent)" }

	func done() {
		try? FileManager.default.removeItem(at: folder)
		UserDefaults.standard.removePersistentDomain(forName: defaultsName)
	}
}
