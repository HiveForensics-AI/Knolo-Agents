// The command channel's client (CommandChannel.swift) against a socket the test holds (HeldSocket), answering as
// Knolo Roam's server does (`apps/roam/src/local-socket.ts`): the origin, the owner link (under `/_knolo-roam/`, or the old
// `/_p4/`), and any server command by its name with its arguments, its value decoded as the caller reads it, a command
// the Knolo does not have told apart, anything else unexpected.

import Foundation
import Testing

@testable import KnoloKit

/// A running Knolo's status, on port 8789.
private let running =
	#"{"kind":"running","pid":4242,"workers":[],"port":8789,"version":"0.0.1","startedAt":1,"failing":[]}"#

/// The origin of the running Knolo.
private let knolo = URL(string: "http://127.0.0.1:8789")!

/// A starting Knolo's status, also its answer to a command while its plugins load.
private let starting = #"{"kind":"starting","pid":4242,"workers":[]}"#

@Suite(.timeLimit(.minutes(1))) struct CommandChannelTests {
	@Test func aRunningKnoloGivesItsOriginAndOnItsOwnQuestionAnOwnerLink() async throws {
		let held = try HeldSocket(
			status: running,
			command: #"{"kind":"answer","value":"http://127.0.0.1:8789/_knolo-roam/sign-in/owner/#token"}"#)
		defer { held.close() }
		let channel = CommandChannel(dataDirectory: held.directory)
		let origin = try await channel.origin()
		#expect(origin == URL(string: "http://127.0.0.1:8789"))
		#expect(held.requests == [#"{"kind":"status"}"#], "no link asked for: asking uses up the one before")
		#expect(
			try await channel.ownerLink(for: origin)
				== URL(string: "http://127.0.0.1:8789/_knolo-roam/sign-in/owner/#token"))
		#expect(held.requests == [#"{"kind":"status"}"#, #"{"kind":"command","name":"owner-link"}"#])
	}

	/// Knolo Roam names its owner link under `/_knolo-roam/`, and serves its routes under the old `/_p4/` too: either is the
	/// Knolo's.
	@Test(arguments: ["/_knolo-roam/sign-in/owner/", "/_p4/sign-in/owner/"])
	func `an owner link under either of Knolo Roam's own prefixes is the Knolo's`(_ path: String) async throws {
		let link = "http://127.0.0.1:8789\(path)#token"
		let held = try HeldSocket(status: running, command: #"{"kind":"answer","value":"\#(link)"}"#)
		defer { held.close() }
		#expect(try await CommandChannel(dataDirectory: held.directory).ownerLink(for: knolo) == URL(string: link))
	}

	@Test func aSignInGivenUpAsksForNoLink() async throws {
		let held = try HeldSocket(
			status: running,
			command: #"{"kind":"answer","value":"http://127.0.0.1:8789/_knolo-roam/sign-in/owner/#token"}"#)
		defer { held.close() }
		let asked = Task {
			withUnsafeCurrentTask { $0?.cancel() }
			return try await CommandChannel(dataDirectory: held.directory).ownerLink(
				for: URL(string: "http://127.0.0.1:8789")!)
		}
		await #expect(throws: CancellationError.self) { try await asked.value }
		#expect(held.requests.isEmpty)
	}

	/// Starting is the status's answer, or the owner link's while the plugins load (Knolo Roam answers it with the
	/// status).
	@Test func aStartingKnoloIsToldApart() async throws {
		let held = try HeldSocket(status: starting, command: starting)
		defer { held.close() }
		let channel = CommandChannel(dataDirectory: held.directory)
		await #expect(throws: CommandChannelError.starting) { try await channel.origin() }
		await #expect(throws: CommandChannelError.starting) { try await channel.ownerLink(for: knolo) }
	}

	@Test(arguments: [
		"http://127.0.0.1:9999/_knolo-roam/sign-in/owner/#t", "http://example.com:8789/_knolo-roam/sign-in/owner/#t",
		"https://127.0.0.1:8789/_knolo-roam/sign-in/owner/#t", "http://127.0.0.1:8789/elsewhere#t",
		"http://127.0.0.1:8789/_knolo-roam/sign-in/owner/", "http://127.0.0.1:8789/_knolo-roam/sign-in/invite/#t",
		"http://127.0.0.1:8789/_knolo-roam/sign-in/owner/",
	])
	func `An owner link that is not the Knolo's is refused`(_ link: String) async throws {
		let held = try HeldSocket(status: running, command: #"{"kind":"answer","value":"\#(link)"}"#)
		defer { held.close() }
		await #expect(throws: CommandChannelError.unexpected("an owner link that is not the Knolo's")) {
			try await CommandChannel(dataDirectory: held.directory).ownerLink(for: knolo)
		}
	}

	/// A port is a whole JSON number from 1 to 65535: a Bool is none, also where it would read as 1.
	@Test(
		arguments: [
			(#"{"kind":"unknown"}"#, "status unknown"), ("not json", "no JSON object"),
			(#"{"port":1}"#, "status without kind"), (#"{"kind":"running","port":0}"#, "status running"),
			(#"{"kind":"running","port":65536}"#, "status running"),
			(#"{"kind":"running","port":1.5}"#, "status running"),
			(#"{"kind":"running","port":true}"#, "status running"),
		])
	func `A status Knolo Roam does not give is unexpected`(_ status: String, _ reason: String) async throws {
		let held = try HeldSocket(status: status, command: running)
		defer { held.close() }
		await #expect(throws: CommandChannelError.unexpected(reason)) {
			try await CommandChannel(dataDirectory: held.directory).origin()
		}
	}

	/// `owner-link` throws while its server does not listen yet (Knolo Roam's `plugins/sign-in/owner.ts`).
	@Test(
		arguments: [
			(
				#"{"kind":"failed","error":"Error: knolo-roam: the server does not listen yet"}"#,
				"owner-link answered failed"
			),
			(#"{"kind":"answer"}"#, "owner-link answered no value the app reads"),
		])
	func `An owner link's answer Knolo Roam does not give, or its refusal, is unexpected`(
		_ answer: String, _ reason: String
	) async throws {
		let held = try HeldSocket(status: running, command: answer)
		defer { held.close() }
		await #expect(throws: CommandChannelError.unexpected(reason)) {
			try await CommandChannel(dataDirectory: held.directory).ownerLink(for: knolo)
		}
	}

	@Test func aCommandRunsByItsNameWithItsArgumentsItsValueDecoded() async throws {
		struct Value: Decodable, Equatable { let kind: String }
		let held = try HeldSocket(status: running, command: #"{"kind":"answer","value":{"kind":"grant"}}"#)
		defer { held.close() }
		let channel = CommandChannel(dataDirectory: held.directory)
		#expect(try await channel.run("radius-knolos", as: Value.self) == Value(kind: "grant"))
		#expect(
			try await channel.run("radius-open", args: ["server": "s", "path": "/a/b"], as: Value.self)
				== Value(kind: "grant"))
		#expect(
			held.requests == [
				#"{"kind":"command","name":"radius-knolos"}"#,
				#"{"args":{"path":"/a/b","server":"s"},"kind":"command","name":"radius-open"}"#,
			])
	}

	@Test func aCommandTheKnoloDoesNotHaveIsToldApart() async throws {
		let held = try HeldSocket(status: running, command: #"{"kind":"unknown","name":"radius-knolos"}"#)
		defer { held.close() }
		let channel = CommandChannel(dataDirectory: held.directory)
		await #expect(throws: CommandChannelError.unknownCommand("radius-knolos")) {
			try await channel.run("radius-knolos", as: String.self)
		}
		await #expect(throws: CommandChannelError.unknownCommand("owner-link")) { try await channel.ownerLink(for: knolo) }
	}

	@Test func aCommandAskedWhileTheKnoloStartsIsToldApart() async throws {
		let held = try HeldSocket(status: starting, command: starting)
		defer { held.close() }
		await #expect(throws: CommandChannelError.starting) {
			try await CommandChannel(dataDirectory: held.directory).run("radius-knolos", as: String.self)
		}
	}

	@Test(
		arguments: [
			(#"{"kind":"failed","error":"Error: no"}"#, "radius-knolos answered failed"),
			(#"{"kind":"invalid"}"#, "radius-knolos answered invalid"),
			(#"{"value":"x"}"#, "radius-knolos answered nothing"),
			(#"{"kind":"answer"}"#, "radius-knolos answered no value the app reads"),
			(#"{"kind":"answer","value":5}"#, "radius-knolos answered no value the app reads"),
			("[]", "no JSON object"),
		])
	func `A command's answer that is no value the app reads is unexpected`(_ answer: String, _ reason: String)
		async throws
	{
		let held = try HeldSocket(status: running, command: answer)
		defer { held.close() }
		await #expect(throws: CommandChannelError.unexpected(reason)) {
			try await CommandChannel(dataDirectory: held.directory).run("radius-knolos", as: String.self)
		}
	}
}
