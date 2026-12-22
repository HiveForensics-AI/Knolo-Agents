// The deep link of a Knolo's page (DeepLink.swift): `<scheme>://open/<knolo id>/<route>` gives the Knolo's id and the route, the
// route `/` when no path follows the id, the query and the fragment the route's, all as written (encoded), also with
// the scheme or the host in another case; refused, each for its reason: another scheme, another host (also one written
// encoded), a user (also an empty one with a password, or one that decodes to nothing), a port (also an empty one or
// one too large to read), no path (a query or nothing right after the host), a missing or empty id, an id with other
// characters (also an encoded one) or longer than 128 characters, a route starting `//`, one with a path segment that
// does not decode or decodes to a `/`, `\` or NUL (also one a combining mark follows), one with a `.` or `..` segment
// in its path (also encoded, in any case), one under Knolo Roam's own `_knolo-roam` or `_p4` (also encoded), and a URL longer
// than the cap; dots that are no segment, ones in the query or fragment, and Knolo Roam's names elsewhere or in another
// case are a page's, as are a `/`, `\`, NUL or bytes that do not decode in the query or the fragment.

import Foundation
import Testing

@testable import KnoloKit

@Suite struct DeepLinkTests {
	/// The app's scheme in the tests.
	private static let scheme = "com.knolo.agent"
	/// A Knolo id: a Radius server id.
	private static let id = "01a27dfb-bc79-7167-abde-65baaf6a6e4f"

	/// The deep link `text` is.
	private static func read(_ text: String) throws -> DeepLink {
		try DeepLink(try #require(URL(string: text)), scheme: scheme)
	}

	@Test(arguments: [
		("com.knolo.agent://open/\(id)/at/w/ws?app=knolo.coding.app", id, "/at/w/ws?app=knolo.coding.app"),
		("com.knolo.agent://open/\(id)", id, "/"),
		("com.knolo.agent://open/\(id)/", id, "/"),
		("com.knolo.agent://open/\(id)?app=x", id, "/?app=x"),
		("com.knolo.agent://open/\(id)#top", id, "/#top"),
		("com.knolo.agent://open/\(id)/w/my%20ws?tab=2&x=%2F#end", id, "/w/my%20ws?tab=2&x=%2F#end"),
		// Dots that are no segment of their own, a dot segment in the query or fragment, Knolo Roam's names further down
		// or in another case: a page's.
		("com.knolo.agent://open/\(id)/w/.a/a./...?x=..#..", id, "/w/.a/a./...?x=..#.."),
		("com.knolo.agent://open/\(id)/w/_p4/_knolo-roam", id, "/w/_p4/_knolo-roam"),
		("com.knolo.agent://open/\(id)/_P4/x", id, "/_P4/x"),
		("com.knolo.agent://open/\(id)/_p4x/y", id, "/_p4x/y"),
		// A `/`, `\`, NUL or bytes that do not decode in the query or the fragment: the page's, not the router's.
		("com.knolo.agent://open/\(id)/w?a=%2F%5C%00%FF#%2F%FF", id, "/w?a=%2F%5C%00%FF#%2F%FF"),
		("com.knolo.agent://open/\(id)/w/%C3%A9", id, "/w/%C3%A9"),
		("COM.KNOLO.AGENT://OPEN/\(id)/w", id, "/w"),
		("com.knolo.agent://open/studio_2.local-Mac/w", "studio_2.local-Mac", "/w"),
		("com.knolo.agent://open/\(String(repeating: "a", count: 128))", String(repeating: "a", count: 128), "/"),
	])
	func `the deep link gives the Knolo's id and the route, as written`(_ url: String, _ knolo: String, _ route: String)
		throws
	{
		let link = try Self.read(url)
		#expect(link.knolo == knolo && link.route == route)
	}

	@Test(arguments: [
		("com.knolo.agent://open/\(id)/w", "another scheme"),
		("https://open/\(id)/w", "another scheme"),
		("com.knolo.agent://close/\(id)/w", "not open"),
		("com.knolo.agent://%6Fpen/\(id)/w", "not open"),
		("com.knolo.agent:open/\(id)/w", "not open"),
		("com.knolo.agent://user@open/\(id)/w", "not just open and its path"),
		("com.knolo.agent://user:secret@open/\(id)/w", "not just open and its path"),
		("com.knolo.agent://:secret@open/\(id)/w", "not just open and its path"),
		("com.knolo.agent://%FF@open/\(id)/w", "not just open and its path"),
		("com.knolo.agent://open:80/\(id)/w", "not just open and its path"),
		("com.knolo.agent://open:99999999999999999999/\(id)/w", "not just open and its path"),
		("com.knolo.agent://open:/\(id)/w", "not just open and its path"),
		("com.knolo.agent://open", "not just open and its path"),
		("com.knolo.agent://open?knolo=\(id)", "not just open and its path"),
		("com.knolo.agent://open#\(id)", "not just open and its path"),
		("com.knolo.agent://open/", "no Knolo id"),
		("com.knolo.agent://open//w", "no Knolo id"),
		("com.knolo.agent://open/?app=x", "no Knolo id"),
		("com.knolo.agent://open/%30\(id.dropFirst())/w", "not a Knolo id"),
		("com.knolo.agent://open/a%2Fb/w", "not a Knolo id"),
		("com.knolo.agent://open/%FF/w", "not a Knolo id"),
		("com.knolo.agent://open/my%20id/w", "not a Knolo id"),
		("com.knolo.agent://open/knolo:1/w", "not a Knolo id"),
		("com.knolo.agent://open/knolo~1/w", "not a Knolo id"),
		("com.knolo.agent://open/%C3%A9/w", "not a Knolo id"),
		("com.knolo.agent://open/\(String(repeating: "a", count: 129))", "not a Knolo id"),
		("com.knolo.agent://open/\(id)//w", "not a route"),
		("com.knolo.agent://open/\(id)//", "not a route"),
		("com.knolo.agent://open/\(id)/.", "a dot segment"),
		("com.knolo.agent://open/\(id)/..", "a dot segment"),
		("com.knolo.agent://open/\(id)/w/../_p4/x", "a dot segment"),
		("com.knolo.agent://open/\(id)/w/./x?q", "a dot segment"),
		("com.knolo.agent://open/\(id)/%2e%2E/x", "a dot segment"),
		("com.knolo.agent://open/\(id)/w/%2E", "a dot segment"),
		("com.knolo.agent://open/\(id)/.%2e/", "a dot segment"),
		("com.knolo.agent://open/\(id)/_p4/signed-in", "Knolo Roam's own route"),
		("com.knolo.agent://open/\(id)/_knolo-roam/x?y", "Knolo Roam's own route"),
		("com.knolo.agent://open/\(id)/_p4", "Knolo Roam's own route"),
		("com.knolo.agent://open/\(id)/%5Fp4/x", "Knolo Roam's own route"),
		("com.knolo.agent://open/\(id)/_pi%2Droam/x", "Knolo Roam's own route"),
		("com.knolo.agent://open/\(id)/%FF", "a segment that does not decode"),
		("com.knolo.agent://open/\(id)/w/%C3", "a segment that does not decode"),
		("com.knolo.agent://open/\(id)/w/a%E2%82/b", "a segment that does not decode"),
		("com.knolo.agent://open/\(id)/w/a%2Fb", "a segment with a /, \\ or NUL"),
		("com.knolo.agent://open/\(id)/%2f", "a segment with a /, \\ or NUL"),
		("com.knolo.agent://open/\(id)/w/a%5Cb", "a segment with a /, \\ or NUL"),
		("com.knolo.agent://open/\(id)/w/%00", "a segment with a /, \\ or NUL"),
		// A combining mark after them: one character, its first scalar the `/` or `\`.
		("com.knolo.agent://open/\(id)/w/a%2F%CC%81b", "a segment with a /, \\ or NUL"),
		("com.knolo.agent://open/\(id)/w/a%5C%CC%81b", "a segment with a /, \\ or NUL"),
	])
	func `any other URL is refused for its reason`(_ url: String, _ reason: String) throws {
		#expect(throws: LinkFailure.refused(reason)) { try Self.read(url) }
	}

	@Test func `a URL longer than the cap is refused, one at the cap taken`() throws {
		let start = "\(Self.scheme)://open/\(Self.id)/w/"
		let tail = String(repeating: "a", count: DeepLink.maxLength - start.count)
		#expect(try Self.read(start + tail).route == "/w/" + tail)
		#expect(throws: LinkFailure.refused("longer than 8192 characters")) { try Self.read(start + tail + "a") }
	}
}
