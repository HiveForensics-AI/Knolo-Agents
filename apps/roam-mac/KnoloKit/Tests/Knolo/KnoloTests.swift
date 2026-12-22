// A Knolo as the app knows it (Knolo.swift): its identity, the value a window keeps across launches, comes back as it was
// stored, in the stored format a version before wrote (a Radius Knolo's added beside it); a Radius Knolo is named by its
// server id's first group where no source names it, has no command and is reached through Radius by the default
// Knolo; Knolo Roam's rule for a Knolo's name; where no source says, a Knolo is reached in the Knolos folder of the app's home folder;
// the command that starts it is `knolo-roam` or `knolo-roam --knolo <name>`, none for a name Knolo Roam does not take. The Knolos
// folder: the Knolos' data directories lie where the shared fixture of every Knolo tool's paths
// (`packages/env/docs/platform-paths.json`) puts them on macOS, also when it sets the `XDG_*` variables, which macOS
// reads none of; the default Knolo is the one named `default` under the home folder the app sees. Nothing here reads or
// makes the Mac's own folders.

import Foundation
import Testing

@testable import KnoloKit

@Suite struct KnoloTests {
	/// A Radius Knolo's identity.
	private static let radius = Knolo.ID.radius(
		gateway: "https://radius.example.invalid", organization: "org", server: "0b5f2c3e-1a2b-4c3d-8e9f-a0b1c2d3e4f5")

	@Test(arguments: [Knolo.ID.defaultKnolo, .local(name: "dev"), .local(name: "x; rm"), radius])
	func anIdentityComesBackAsItWasStored(_ id: Knolo.ID) throws {
		let stored = try JSONEncoder().encode(id)
		#expect(try JSONDecoder().decode(Knolo.ID.self, from: stored) == id)
	}

	@Test func theStoredFormatIsTheOneVersionsBeforeWroteARadiusKnolosBesideIt() throws {
		let decoder = JSONDecoder()
		#expect(try decoder.decode(Knolo.ID.self, from: Data(#"{"local":{"name":"dev"}}"#.utf8)) == .local(name: "dev"))
		#expect(
			try decoder.decode(
				Knolo.ID.self,
				from: Data(
					(#"{"radius":{"gateway":"https://radius.example.invalid","organization":"org","#
						+ #""server":"0b5f2c3e-1a2b-4c3d-8e9f-a0b1c2d3e4f5"}}"#).utf8)) == Self.radius)
	}

	@Test func aRadiusKnoloIsNamedByItsServerIdHasNoCommandAndIsReachedThroughRadiusByTheDefaultKnolo() {
		#expect(Self.radius.name == "0b5f2c3e")
		#expect(Self.radius.command == nil)
		let home = URL(filePath: "/Users/x", directoryHint: .isDirectory)
		#expect(
			Self.radius.presumedRoute(home: home)
				== .radius(
					gateway: "https://radius.example.invalid", organization: "org",
					server: "0b5f2c3e-1a2b-4c3d-8e9f-a0b1c2d3e4f5",
					via: URL(filePath: "/Users/x/Library/Application Support/Knolo/knolos/default/")))
	}

	@Test func theDefaultKnoloIsTheOneNamedDefault() {
		#expect(Knolo.ID.defaultKnolo == .local(name: "default"))
		#expect(Knolo.ID.local(name: "dev").name == "dev")
	}

	@Test func aNameIsKnoloRoams() {
		for name in ["default", "dev", "a-1_b", "0", String(repeating: "a", count: 32)] {
			#expect(Knolo.isKnoloName(name), "\(name)")
		}
		for name in ["", "_x", "-x", "Dev", "dév", "x y", "x/y", "x; rm -rf ~", String(repeating: "a", count: 33)] {
			#expect(!Knolo.isKnoloName(name), "\(name)")
		}
	}

	@Test func whereNoSourceSaysAKnoloIsReachedInTheKnolosFolderOfTheHomeFolder() {
		let home = URL(filePath: "/Users/x", directoryHint: .isDirectory)
		#expect(
			Knolo.ID.local(name: "dev").presumedRoute(home: home)
				== .socket(dataDirectory: URL(filePath: "/Users/x/Library/Application Support/Knolo/knolos/dev/")))
	}

	@Test func theCommandThatStartsItIsKnoloRoamByName() {
		#expect(Knolo.ID.defaultKnolo.command == "knolo-roam")
		#expect(Knolo.ID.local(name: "dev").command == "knolo-roam --knolo dev")
		#expect(Knolo.ID.local(name: "a-1_b").command == "knolo-roam --knolo a-1_b")
		// A name Knolo Roam does not take (a restored value) makes no command.
		for name in ["_x", "-x", "x; rm -rf ~", String(repeating: "a", count: 33), ""] {
			#expect(Knolo.ID.local(name: name).command == nil, "\(name)")
		}
	}
}

/// A case of the fixture, as far as the app reads it.
struct PathsCase: Decodable, Sendable, CustomTestStringConvertible {
	struct Expect: Decodable, Sendable {
		struct Knolo: Decodable, Sendable { let data: String }
		let knolos: String
		let knolo: Knolo
	}
	let name: String
	let platform: String
	let home: String
	let knolo: String
	let expect: Expect

	var testDescription: String { name }
}

/// The fixture's macOS cases; none is an error, not a test that checks nothing.
private func macOSCases() throws -> [PathsCase] {
	struct Fixture: Decodable { let cases: [PathsCase] }
	let file = Checkout.root.appending(path: "packages/env/docs/platform-paths.json")
	let cases = try JSONDecoder().decode(Fixture.self, from: Data(contentsOf: file)).cases.filter {
		$0.platform == "darwin"
	}
	guard !cases.isEmpty else { throw NoMacOSCases(file: file) }
	return cases
}

/// The fixture holds no macOS case: found before any test runs, so an error rather than a `#require`.
private struct NoMacOSCases: Error, CustomStringConvertible {
	let file: URL

	var description: String { "\(file.path(percentEncoded: false)) has no darwin cases" }
}

/// A folder's URL from its path.
private func folder(_ path: String) -> URL { URL(filePath: path, directoryHint: .isDirectory) }

@Suite struct KnolosFolderTests {
	@Test(arguments: try macOSCases())
	func aKnolosDataDirectoryLiesWhereTheSharedFixtureSays(_ example: PathsCase) {
		let knolos = Knolo.knolosFolder(home: folder(example.home))
		#expect(knolos == folder(example.expect.knolos))
		#expect(knolos.appending(path: example.knolo, directoryHint: .isDirectory) == folder(example.expect.knolo.data))
	}

	@Test func theDefaultKnoloIsUnderTheHomeFolderTheAppSees() {
		#expect(
			Knolo.ID.defaultKnolo.presumedRoute()
				== .socket(
					dataDirectory: URL.homeDirectory.appending(path: "Library/Application Support/Knolo/knolos/default/")))
	}
}
