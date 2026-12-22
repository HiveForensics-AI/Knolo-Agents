// The menu bar item's Radius account (RadiusAccountSignIn.swift) over a stand-in default Knolo (TestKnolo.swift) acting out
// the Radius plugin's sign-in commands as Knolo Roam does: a menu opening and the app becoming active read the account;
// its sign-in is the default Knolo's in the browser; the sign-out runs only once confirmed; a default Knolo that does not
// run, or has no Radius commands (an older Knolo Roam), leaves the account unavailable.

import AppKit
import Foundation
import Testing

@testable import KnoloKit

// In `OnScreen`: it follows the app's activation and every menu's tracking, which a test here posts.
extension OnScreen {
	@Suite @MainActor struct RadiusAccountSignInTests {
		/// The account of `knolo` as the default Knolo, its sign-out answered `confirmed`.
		private func account(_ knolo: TestKnolo, confirmed: Bool = true) -> RadiusAccountSignIn {
			RadiusAccountSignIn(
				channel: CommandChannel(dataDirectory: knolo.dataDirectory), confirmSignOut: { $0(confirmed) })
		}

		@Test func aMenuOpeningAndTheAppBecomingActiveReadTheAccount() async throws {
			let knolo = try TestKnolo()
			defer { knolo.close() }
			knolo.actAsRadiusKnolo()
			let radius = account(knolo)
			#expect(radius.account == .unknown)
			postNotification(NSMenu.didBeginTrackingNotification, object: NSMenu()).end()
			try await until("read") { radius.account == .signedOut }
			knolo.approveRadiusSignIn(organization: "Knolo")
			NotificationCenter.default.post(name: NSApplication.didBecomeActiveNotification, object: NSApp)
			try await until("read again") { radius.account == .signedIn(organization: "Knolo") }
		}

		@Test func itsSignInIsTheDefaultKnolosInTheBrowser() {
			let channel = CommandChannel(dataDirectory: URL(filePath: "/knolos/default"))
			#expect(
				RadiusAccountSignIn(channel: channel, confirmSignOut: { _ in }).signIn == RadiusSignIn(channel: channel)
			)
		}

		@Test func theSignOutRunsOnlyOnceConfirmed() async throws {
			let knolo = try TestKnolo()
			defer { knolo.close() }
			knolo.actAsRadiusKnolo()
			knolo.approveRadiusSignIn()
			account(knolo, confirmed: false).signOut()
			let radius = account(knolo)
			radius.signOut()
			try await until("signed out") { radius.account == .signedOut }
			#expect(knolo.radiusLogouts == 1, "the one confirmed")
		}

		@Test func aDefaultKnoloThatDoesNotRunOrHasNoRadiusCommandsLeavesItUnavailable() async throws {
			let knolo = try TestKnolo()
			defer { knolo.close() }
			// No Radius plugin: Knolo Roam answers `unknown`.
			var radius = account(knolo)
			radius.defaultKnoloCameUp()
			try await until("unavailable") { radius.account == .unavailable }
			knolo.stop()
			radius = account(knolo)
			radius.defaultKnoloCameUp()
			try await until("unavailable") { radius.account == .unavailable }
		}
	}
}
