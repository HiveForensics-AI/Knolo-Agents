// The key of a Knolo's data store (KnoloDataStore.swift), on directories and links the test makes.

import Foundation
import Testing

@testable import KnoloKit

@Suite struct KnoloDataStoreTests {
	private let files = FileManager.default

	/// The identifier of the store of the Knolo in `dataDirectory`, resolved as the window model does.
	private func storeID(_ dataDirectory: URL) -> UUID {
		knoloDataStoreID(for: knoloDataDirectory(dataDirectory))
	}

	/// A new directory without links on its path (the temporary directory's `/var` is one), removed by the
	/// end of `body`.
	private func inTemporaryDirectory(_ body: (URL) throws -> Void) throws {
		let made = files.temporaryDirectory.appending(path: "knolo-roam-store-\(UUID())", directoryHint: .isDirectory)
		try files.createDirectory(at: made, withIntermediateDirectories: false)
		defer { try? files.removeItem(at: made) }
		try body(knoloDataDirectory(made))
	}

	/// The store's id is a storage contract: another derivation would drop every person's sign-in and local storage.
	///
	/// The value is the first 16 bytes of SHA-256 of `knolo-roam:/Users/x/Library/Application Support/Knolo/knolos/default`,
	/// computed apart from the app (`printf %s 'knolo-roam:<that path>' | shasum -a 256`), as the Windows app pins its
	/// profile's name (`apps/roam-windows/Knolo.Core.Tests/KnoloProfileTests.cs`) and p2-mac derives its own (`dataStoreID`).
	@Test func `A directory's store has the id its path gives, in every version of the app`() {
		let directory = URL(filePath: "/Users/x/Library/Application Support/Knolo/knolos/default", directoryHint: .isDirectory)
		#expect(knoloDataStoreID(for: directory) == UUID(uuidString: "F965C11E-06B6-66F2-79C9-54075F0BB37C"))
	}

	@Test func aDirectoryHasTheSameStoreThroughALinkAndAnotherDirectoryAnother() throws {
		try inTemporaryDirectory { parent in
			let directory = parent.appending(path: "knolo", directoryHint: .isDirectory)
			let link = parent.appending(path: "link", directoryHint: .isDirectory)
			try files.createDirectory(at: directory, withIntermediateDirectories: false)
			try files.createSymbolicLink(at: link, withDestinationURL: directory)
			#expect(storeID(link) == storeID(directory))
			#expect(storeID(parent.appending(path: "other")) != storeID(directory))
		}
	}

	@Test func aDirectoryNotMadeYetKeepsItsStoreOnceMade() throws {
		try inTemporaryDirectory { parent in
			let later = parent.appending(path: "later", directoryHint: .isDirectory)
			let path = later.path(percentEncoded: false)
			let before = storeID(later)
			#expect(storeID(URL(filePath: String(path.dropLast()))) == before, "without the slash")
			#expect(storeID(URL(filePath: path + "/")) == before, "with two")
			try files.createDirectory(at: later, withIntermediateDirectories: false)
			#expect(storeID(later) == before)
		}
	}

	@Test func aDotDotAfterALinkIsNotTakenByItsSpelling() throws {
		try inTemporaryDirectory { parent in
			// `deep` leads to `knolo/sub`, so `deep/../beside` is `knolo/beside` (not made), not `beside` (made).
			let sub = parent.appending(path: "knolo/sub", directoryHint: .isDirectory)
			try files.createDirectory(at: sub, withIntermediateDirectories: true)
			try files.createSymbolicLink(at: parent.appending(path: "deep"), withDestinationURL: sub)
			let beside = parent.appending(path: "beside", directoryHint: .isDirectory)
			try files.createDirectory(at: beside, withIntermediateDirectories: false)
			let throughLink = URL(filePath: parent.path(percentEncoded: false) + "deep/../beside")
			#expect(storeID(throughLink) != storeID(beside))
		}
	}
}
