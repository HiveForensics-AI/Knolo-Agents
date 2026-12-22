// Sign In to Radius… (BrowserSignIn.swift), through a stand-in default Knolo (TestKnolo.swift) answering `radius-login` as
// Knolo Roam does: the browser's way gives Radius's authorize address, which goes to the opener (the person's browser in
// the app) and no alert; a default Knolo not running, starting, too old for the browser's way (refusing it, or answering
// with a device code) opens nothing and shows the alert saying why.

import AppKit
import Testing

@testable import KnoloKit

@Suite(.timeLimit(.minutes(1))) @MainActor struct BrowserSignInTests {
	/// What a sign-in opened and the alerts it showed, by their texts.
	private final class Seen {
		var opened: [URL] = []
		var alerts: [String] = []
	}

	/// Starts the sign-in of the default Knolo `knolo`: what it opened and showed.
	private static func signIn(_ knolo: TestKnolo) async -> Seen {
		let seen = Seen()
		let browser = BrowserSignIn(
			open: { seen.opened.append($0) }, show: { seen.alerts.append("\($0.messageText): \($0.informativeText)") })
		await browser.start(RadiusSignIn(channel: CommandChannel(dataDirectory: knolo.dataDirectory)))
		return seen
	}

	@Test func theDefaultKnolosBrowserSignInOpensRadiussAuthorizeAddressInTheBrowser() async throws {
		let knolo = try TestKnolo()
		defer { knolo.close() }
		knolo.answer(
			"radius-login",
			with: TestKnolo.answered(
				#"{"status":"signingIn","way":"browser","url":"https://radius.example.invalid/oauth/authorize?state=s","#
					+ #""server":null,"settings":"/at/w/p/t/radius/settings"}"#))
		let seen = await Self.signIn(knolo)
		#expect(seen.opened == [URL(string: "https://radius.example.invalid/oauth/authorize?state=s")!])
		#expect(seen.alerts.isEmpty)
		#expect(knolo.channel.requests == [#"{"args":{"way":"browser"},"kind":"command","name":"radius-login"}"#])
	}

	@Test func aSignInThatCouldNotStartOpensNothingAndSaysWhy() async throws {
		let knolo = try TestKnolo()
		defer { knolo.close() }
		let tooOld =
			"Couldn't Sign In to Radius: This Knolo can't sign in to Radius in the browser. Update it, then try again."
		knolo.answer(
			"radius-login",
			with: TestKnolo.answered(#"{"status":"signingIn","code":"ABCD","uri":"https://radius.example.invalid/device"}"#))
		#expect(await Self.signIn(knolo).alerts == [tooOld], "a device code")
		knolo.answer("radius-login", with: #"{"kind":"failed","error":"invalid args"}"#)
		#expect(await Self.signIn(knolo).alerts == [tooOld], "the browser's way refused")
		knolo.answer("radius-login", with: nil)
		#expect(await Self.signIn(knolo).alerts == [tooOld], "no radius-login at all")
		knolo.answerStarting(true)
		#expect(
			await Self.signIn(knolo).alerts == ["Couldn't Sign In to Radius: Knolo is starting. Try again in a moment."])
		knolo.stop()
		let stopped = await Self.signIn(knolo)
		#expect(stopped.alerts == ["Couldn't Sign In to Radius: Knolo isn't running. Start it, then try again."])
		#expect(stopped.opened.isEmpty)
	}
}
