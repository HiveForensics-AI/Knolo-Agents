// The sign-in's steps in the Knolo's document (PageSignIn.swift), each a script in a real WebPage on `/_knolo-roam/signed-in`
// of a server standing in for Knolo Roam. (The window model's tests sign in against a stand-in Knolo:
// KnoloWindowModelTests.swift.)

import Foundation
import Testing
import WebKit

@testable import KnoloKit

@Suite(.serialized, .timeLimit(.minutes(1)), .app) @MainActor struct PageSignInTests {
	/// To the link's own address, under either of Knolo Roam's own prefixes (it serves its routes under the old `/_p4/`
	/// too).
	@Test(arguments: ["/_knolo-roam/sign-in/owner/", "/_p4/sign-in/owner/"])
	func aRedeemedLinksTokenIsPostedFromTheDocumentAndKnoloRoamsSignInKept(_ path: String) async throws {
		let knolo = try RecordingServer(Self.roam { _ in Self.answer(#"{"token":"signed-in","open":"/elsewhere"}"#) })
		defer { knolo.close() }
		let page = try await Self.signInDocument(of: knolo)
		#expect(await PageSignIn.redeem(Self.link(knolo, at: path), on: Self.origin(knolo), in: page) == .kept("signed-in"))
		#expect(try await Self.kept(in: page) == "signed-in")
		let post = try #require(knolo.requests.first { $0.hasPrefix("POST ") })
		#expect(post.hasPrefix("POST \(path) "))
		#expect(post.hasSuffix(#"{"token":"secret-token"}"#), "the link's token, posted as Knolo Roam's link page does")
		#expect(Self.header("user-agent", of: post)?.contains("AppleWebKit") == true, "the web view's: \(post)")
	}

	@Test func theTokenIsNeverPostedToWhereTheKnoloRedirects() async throws {
		let elsewhere = try RecordingServer { _ in Self.answer(#"{"token":"stolen","open":"/"}"#) }
		defer { elsewhere.close() }
		let knolo = try RecordingServer(
			Self.roam { _ in
				"HTTP/1.1 307 Temporary Redirect\r\n"
					+ "Location: http://127.0.0.1:\(elsewhere.port)/_knolo-roam/sign-in/owner/\r\n"
					+ "Content-Length: 0\r\nConnection: close\r\n\r\n"
			})
		defer { knolo.close() }
		let page = try await Self.signInDocument(of: knolo)
		#expect(await PageSignIn.redeem(Self.link(knolo), on: Self.origin(knolo), in: page) == .failed)
		#expect(knolo.requests.filter { $0.hasPrefix("POST ") }.count == 1)
		#expect(elsewhere.requests.isEmpty, "the redirect's target got: \(elsewhere.requests)")
		#expect(try await Self.kept(in: page) == nil)
	}

	@Test func aRefusalIsRefused() async throws {
		let knolo = try RecordingServer(
			Self.roam { _ in "HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\nConnection: close\r\n\r\n" })
		defer { knolo.close() }
		let page = try await Self.signInDocument(of: knolo)
		#expect(await PageSignIn.redeem(Self.link(knolo), on: Self.origin(knolo), in: page) == .refused)
	}

	@Test(arguments: [#"{"open":"/"}"#, #"{"token":"","open":"/"}"#, #"{"token":1}"#, "signed in", "null"])
	func anAnswerWithoutASignInTokenFails(_ body: String) async throws {
		let knolo = try RecordingServer(Self.roam { _ in Self.answer(body) })
		defer { knolo.close() }
		let page = try await Self.signInDocument(of: knolo)
		#expect(await PageSignIn.redeem(Self.link(knolo), on: Self.origin(knolo), in: page) == .failed)
		#expect(try await Self.kept(in: page) == nil)
	}

	@Test func noSignInKeptIsNoneWithoutAsking() async throws {
		let knolo = try RecordingServer(Self.roam { _ in Self.answer("null") })
		defer { knolo.close() }
		let page = try await Self.signInDocument(of: knolo)
		#expect(await PageSignIn.checkKept(on: Self.origin(knolo), in: page) == .none)
		#expect(knolo.requests.count == 1, "the document's load only: \(knolo.requests)")
	}

	@Test func theKeptSignInIsAskedAsBearerAndA200IsValidA401RefusedAnythingElseFailed() async throws {
		let cases: [(status: String, found: KeptSignIn)] = [
			("200 OK", .valid("kept-token")), ("401 Unauthorized", .refused("kept-token")),
			("500 Internal Server Error", .failed),
			("302 Found\r\nLocation: /elsewhere", .failed),
		]
		for (status, found) in cases {
			let knolo = try RecordingServer(
				Self.roam { _ in "HTTP/1.1 \(status)\r\nContent-Length: 4\r\nConnection: close\r\n\r\nnull" })
			defer { knolo.close() }
			let page = try await Self.signInDocument(of: knolo)
			_ = try await page.callJavaScript("localStorage.setItem('knolo.sign-in', 'kept-token')")
			#expect(await PageSignIn.checkKept(on: Self.origin(knolo), in: page) == found, "\(status)")
			let asked = try #require(knolo.requests.last, "\(status)")
			#expect(asked.hasPrefix("GET /_knolo-roam/signed-in "), "\(status)")
			#expect(Self.header("authorization", of: asked) == "Bearer kept-token", "\(status)")
			#expect(knolo.requests.filter { $0.contains("/elsewhere") }.isEmpty, "no redirect followed: \(status)")
			// Never removed, a refused one neither: a redeem replaces it.
			#expect(try await Self.kept(in: page) == "kept-token", "\(status)")
		}
	}

	@Test func theStepsFailInAnyOtherDocumentAskingNothing() async throws {
		let knolo = try RecordingServer(Self.roam { _ in Self.answer(#"{"token":"signed-in","open":"/"}"#) })
		defer { knolo.close() }
		let page = try await Self.signInDocument(of: knolo)
		for try await _ in page.load(Self.origin(knolo).appending(path: "other")) {}
		_ = try await page.callJavaScript("localStorage.setItem('knolo.sign-in', 'kept-token')")
		let asked = knolo.requests.count
		#expect(await PageSignIn.checkKept(on: Self.origin(knolo), in: page) == .failed)
		#expect(await PageSignIn.redeem(Self.link(knolo), on: Self.origin(knolo), in: page) == .failed)
		#expect(knolo.requests.count == asked, "\(knolo.requests)")
		#expect(try await Self.kept(in: page) == "kept-token")
	}

	@Test(arguments: [("200 OK", KeptSignIn.valid("kept-token")), ("401 Unauthorized", .refused("kept-token"))])
	func aCheckTellsOfTheSignInItAskedAboutAndLeavesTheOneKeptMeanwhile(_ status: String, _ found: KeptSignIn)
		async throws
	{
		// Another window of the Knolo may keep a newer one while the check is under way. The answer goes out only once the
		// newer one is kept: a sleep did not order them.
		let newerKept = DispatchSemaphore(value: 0)
		let knolo = try RecordingServer(
			Self.roam { _ in
				// Bounded, below the suite's time limit (README, "How the tests are written"); an answer that goes out
				// early fails the checks below.
				_ = newerKept.wait(timeout: .now() + 30)
				return "HTTP/1.1 \(status)\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"
			})
		defer { knolo.close() }
		// Released on every exit, a failed step's too: the server's worker waits on it.
		defer { newerKept.signal() }
		let page = try await Self.signInDocument(of: knolo)
		_ = try await page.callJavaScript("localStorage.setItem('knolo.sign-in', 'kept-token')")
		let check = Task { await PageSignIn.checkKept(on: Self.origin(knolo), in: page) }
		try await until("the check asked") {
			knolo.requests.contains {
				$0.hasPrefix("GET /_knolo-roam/signed-in ") && Self.header("authorization", of: $0) != nil
			}
		}
		_ = try await page.callJavaScript("localStorage.setItem('knolo.sign-in', 'newer-token')")
		newerKept.signal()
		#expect(await check.value == found)
		#expect(try await Self.kept(in: page) == "newer-token")
	}

	@Test func anotherWindowsSignInIsCheckedWithoutKeepingItThenKept() async throws {
		let knolo = try RecordingServer(
			Self.roam { request in
				Self.header("authorization", of: request) == "Bearer good-token"
					? "HTTP/1.1 200 OK\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"
					: "HTTP/1.1 401 Unauthorized\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"
			})
		defer { knolo.close() }
		let page = try await Self.signInDocument(of: knolo)
		#expect(await PageSignIn.check("good-token", on: Self.origin(knolo), in: page) == .valid("good-token"))
		#expect(await PageSignIn.check("revoked-token", on: Self.origin(knolo), in: page) == .refused("revoked-token"))
		#expect(try await Self.kept(in: page) == nil, "checked, not kept")
		#expect(await PageSignIn.keep("good-token", over: nil, on: Self.origin(knolo), in: page) == .kept)
		#expect(try await Self.kept(in: page) == "good-token")
		// Only over what the document held when read: another one there is not overwritten.
		#expect(await PageSignIn.keep("newer-token", over: "revoked-token", on: Self.origin(knolo), in: page) == .other)
		#expect(try await Self.kept(in: page) == "good-token")
		#expect(await PageSignIn.keep("newer-token", over: "good-token", on: Self.origin(knolo), in: page) == .kept)
		#expect(try await Self.kept(in: page) == "newer-token")
		// An empty one is one like any other, not none.
		_ = try await page.callJavaScript("localStorage.setItem('knolo.sign-in', '')")
		#expect(await PageSignIn.keep("good-token", over: nil, on: Self.origin(knolo), in: page) == .other)
		#expect(await PageSignIn.keep("good-token", over: "", on: Self.origin(knolo), in: page) == .kept)
	}

	@Test func theStepsFailInAnotherOriginsSignInDocumentAskingNothing() async throws {
		// The path alone is not the Knolo's document.
		let knolo = try RecordingServer(Self.roam { _ in Self.answer(#"{"token":"signed-in","open":"/"}"#) })
		defer { knolo.close() }
		let other = try RecordingServer(Self.roam { _ in Self.answer(#"{"token":"signed-in","open":"/"}"#) })
		defer { other.close() }
		let page = try await Self.signInDocument(of: other)
		_ = try await page.callJavaScript("localStorage.setItem('knolo.sign-in', 'kept-token')")
		#expect(await PageSignIn.checkKept(on: Self.origin(knolo), in: page) == .failed)
		#expect(await PageSignIn.redeem(Self.link(knolo), on: Self.origin(knolo), in: page) == .failed)
		#expect(await PageSignIn.keep("handed-token", over: "kept-token", on: Self.origin(knolo), in: page) == .failed)
		#expect(await PageSignIn.check("handed-token", on: Self.origin(knolo), in: page) == .failed)
		#expect(knolo.requests.isEmpty && other.requests.count == 1, "\(knolo.requests), \(other.requests)")
		#expect(try await Self.kept(in: page) == "kept-token", "no other Knolo's sign-in kept here")
	}

	/// The origin of the Knolo `knolo` stands in for.
	private static func origin(_ knolo: RecordingServer) -> URL {
		URL(string: "http://127.0.0.1:\(knolo.port)")!
	}

	/// An owner link of the Knolo `knolo` stands in for, at `path`.
	private static func link(_ knolo: RecordingServer, at path: String = "/_knolo-roam/sign-in/owner/") -> URL {
		URL(string: "http://127.0.0.1:\(knolo.port)\(path)#secret-token")!
	}

	/// A page of its own (a store that keeps nothing) on `/_knolo-roam/signed-in` of `knolo`.
	private static func signInDocument(of knolo: RecordingServer) async throws -> WebPage {
		var configuration = WebPage.Configuration()
		configuration.websiteDataStore = .nonPersistent()
		let page = WebPage(configuration: configuration)
		for try await _ in page.load(origin(knolo).appending(path: TestKnolo.signedIn)) {}
		return page
	}

	/// The sign-in kept in the document of `page`, as Knolo Roam's page reads it.
	private static func kept(in page: WebPage) async throws -> String? {
		try await page.callJavaScript("return localStorage.getItem('knolo.sign-in')") as? String
	}

	/// What Knolo Roam answers: `/_knolo-roam/signed-in` as a document (no sign-in: 401), any other document empty, and every
	/// request the page's scripts make with `answer`.
	private nonisolated static func roam(
		_ answer: @escaping @Sendable (String) -> String
	) -> @Sendable (String) -> String {
		{ request in
			let document = request.hasPrefix("GET ") && header("authorization", of: request) == nil
			guard document else { return answer(request) }
			if request.hasPrefix("GET /_knolo-roam/signed-in ") {
				return
					"HTTP/1.1 401 Unauthorized\r\nContent-Type: text/plain\r\n"
					+ "Content-Length: 12\r\nConnection: close\r\n\r\nUnauthorized"
			}
			let body = "<!doctype html><title>Knolo</title>"
			return
				"HTTP/1.1 200 OK\r\nContent-Type: text/html\r\n"
				+ "Content-Length: \(body.utf8.count)\r\nConnection: close\r\n\r\n\(body)"
		}
	}

	/// The value of the header `name` in `request`, if any.
	private nonisolated static func header(_ name: String, of request: String) -> String? {
		let head = request.components(separatedBy: "\r\n\r\n")[0]
		let line = head.split(separator: "\r\n").first { $0.lowercased().hasPrefix(name + ":") }
		return line.map { $0.dropFirst(name.count + 1).trimmingCharacters(in: .whitespaces) }
	}

	/// A 200 with the JSON `body`.
	private nonisolated static func answer(_ body: String) -> String {
		"HTTP/1.1 200 OK\r\nContent-Type: application/json\r\n"
			+ "Content-Length: \(body.utf8.count)\r\nConnection: close\r\n\r\n\(body)"
	}
}
