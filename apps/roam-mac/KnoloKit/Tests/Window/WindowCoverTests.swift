// The cover's lines about a Knolo from the directory (WindowCover.swift's `NamedKnoloLine`): from what the directory says of
// the Knolo, starting, stopped with its command, not answering; gone once its source answered without it; nothing while
// it runs, is unknown, or its source has not answered or failed; a Radius Knolo's, its account signed out (with its Sign
// In), offline, waiting for it while Radius does not know its status, not in the account once a source of Radius Knolos
// answered without it, else nothing, unless it is an own Knolo of the account that This Mac's Knolo registered as. Each says
// its words, and Copy puts the stopped Knolo's command alone on the pasteboard. A named Knolo's cover says where the app's
// start of it is once one was asked, else what the directory says (before any start, and in a build that starts none).
// That the cover draws the line while the window waits is checked by hand (SwiftUI's accessibility nodes answer nothing
// outside an assistive app) and by the UI tests.

import AppKit
import Testing

@testable import KnoloKit

@Suite @MainActor struct WindowCoverTests {
	/// The directory of one source listing `listing`.
	private func directory(_ listing: KnoloListing) -> KnoloDirectory {
		KnoloDirectory(sources: [StandInSource(listing)])
	}

	/// The directory of one loaded source listing `dev` in `state`.
	private func directory(_ state: Knolo.State) -> KnoloDirectory {
		directory(.loaded([.standIn("dev", state)]))
	}

	@Test func aNamedKnolosCoverSaysWhereItsStartIsOnceOneWasAsked() {
		let says: [(LocalKnoloState, Bool)] = [
			(.idle, false), (.unavailable, false), (.checking, true), (.attached, true), (.copying, true),
			(.starting, true), (.started, true), (.failed(.timedOut), true), (.stopping, true), (.stopped, false),
		]
		for (state, saysIt) in says { #expect(state.saysWhereTheStartIs == saysIt, "\(state)") }
	}

	@Test func eachStateOfTheKnolosEntryHasItsLine() {
		let dev = Knolo.ID.local(name: "dev")
		#expect(NamedKnoloLine(dev, in: directory(.starting)) == .starting(name: "dev"))
		#expect(NamedKnoloLine(dev, in: directory(.stopped)) == .stopped(name: "dev", command: "knolo-roam --knolo dev"))
		#expect(NamedKnoloLine(dev, in: directory(.notAnswering)) == .notAnswering(name: "dev"))
		#expect(NamedKnoloLine(dev, in: directory(.running)) == nil)
		#expect(NamedKnoloLine(dev, in: directory(.unknown)) == nil)
		#expect(
			NamedKnoloLine(.local(name: "x; rm"), in: directory(.loaded([.standIn("x; rm", .stopped)])))
				== .stopped(name: "x; rm", command: nil), "no command for a name Knolo Roam does not take")
	}

	@Test func aKnoloItsSourceAnsweredWithoutIsGoneOnlyThen() {
		let dev = Knolo.ID.local(name: "dev")
		#expect(NamedKnoloLine(dev, in: directory(.loaded([.standIn("default")]))) == .gone(name: "dev"))
		#expect(NamedKnoloLine(dev, in: directory(.loading)) == nil, "not answered yet")
		#expect(NamedKnoloLine(dev, in: directory(.failed(why: "gone", [.standIn("default")]))) == nil, "no answer")
	}

	@Test func aRadiusKnoloIsOfflineItsAccountSignedOutOrNothingUnlessThisMacsKnoloRegisteredAsIt() {
		let id = Knolo.ID.radius(
			gateway: "https://radius.example.invalid", organization: "org", server: "0b5f2c3e-1a2b-4c3d-8e9f-a0b1c2d3e4f5")
		let listed = Knolo(id: id, name: "studio", state: .stopped, routes: [id.presumedRoute()])
		#expect(NamedKnoloLine(id, in: directory(.loaded([listed]))) == .offline(name: "studio"))
		let unknown = Knolo(id: id, name: "studio", state: .unknown, routes: [id.presumedRoute()])
		#expect(NamedKnoloLine(id, in: directory(.loaded([unknown]))) == .waiting(name: "studio"), "not offline")
		let running = Knolo(id: id, name: "studio", state: .running, routes: [id.presumedRoute()])
		#expect(NamedKnoloLine(id, in: directory(.loaded([running]))) == nil)
		#expect(NamedKnoloLine(id, in: directory(.loading)) == nil, "not listed yet")
		// Not listed: only a source of Radius Knolos that answered without it, or whose account no longer has Knolo, says so.
		let radius = { (listing: KnoloListing) in
			let source = StandInSource(listing)
			source.listsIDs = { if case .radius = $0 { true } else { false } }
			return source
		}
		let thisMac = StandInSource(.loaded([.standIn("default")]))
		thisMac.listsIDs = { if case .local = $0 { true } else { false } }
		#expect(
			NamedKnoloLine(id, in: KnoloDirectory(sources: [thisMac, radius(.loaded([]))])) == .notInAccount(name: "0b5f2c3e")
		)
		#expect(
			NamedKnoloLine(id, in: KnoloDirectory(sources: [thisMac, radius(.notEnabled)])) == .notInAccount(name: "0b5f2c3e")
		)
		for listing in [KnoloListing.loading, .failed(why: "gone", []), .unavailable] {
			#expect(NamedKnoloLine(id, in: KnoloDirectory(sources: [thisMac, radius(listing)])) == nil, "\(listing)")
		}
		let signIn = RadiusSignIn(channel: CommandChannel(dataDirectory: URL(filePath: "/knolos/default")))
		let account = StandInSource(.signedOut(signIn: signIn))
		account.title = "Radius"
		#expect(
			NamedKnoloLine(id, in: KnoloDirectory(sources: [StandInSource(.loaded([listed])), account]))
				== .signedOut(title: "Radius", signIn: signIn))
		var dev = Knolo.standIn("dev", .stopped)
		dev.radiusServer = "0b5f2c3e-1a2b-4c3d-8e9f-a0b1c2d3e4f5"
		#expect(
			NamedKnoloLine(id, in: directory(.loaded([dev, listed])))
				== .stopped(name: "dev", command: "knolo-roam --knolo dev"), "This Mac's Knolo registered as it: its line")
	}

	@Test func eachLineSaysItsWords() {
		#expect(NamedKnoloLine.starting(name: "dev").words == "Starting dev…")
		#expect(NamedKnoloLine.stopped(name: "dev", command: "knolo-roam --knolo dev").words == "dev isn't running.")
		#expect(NamedKnoloLine.notAnswering(name: "dev").words == "dev isn't answering.")
		#expect(NamedKnoloLine.gone(name: "dev").words == "dev isn't on this Mac any more.")
		#expect(NamedKnoloLine.offline(name: "studio").words == "studio is offline.")
		#expect(NamedKnoloLine.waiting(name: "studio").words == "Waiting for studio…")
		#expect(NamedKnoloLine.notInAccount(name: "studio").words == "studio isn't in your Radius account.")
		#expect(
			NamedKnoloLine.signedOut(
				title: "Radius",
				signIn: RadiusSignIn(channel: CommandChannel(dataDirectory: URL(filePath: "/knolos/default")))
			).words
				== "Signed out of Radius.")
	}

	@Test func copyPutsTheCommandAloneOnThePasteboard() {
		// A pasteboard of the test's own: the general one is the person's clipboard.
		let pasteboard = NSPasteboard.withUniqueName()
		defer { pasteboard.releaseGlobally() }
		pasteboard.setString("before", forType: .URL)
		NamedKnoloLine.copy("knolo-roam --knolo dev", to: pasteboard)
		#expect(pasteboard.string(forType: .string) == "knolo-roam --knolo dev")
		#expect(pasteboard.string(forType: .URL) == nil, "what was there before is gone")
	}
}
