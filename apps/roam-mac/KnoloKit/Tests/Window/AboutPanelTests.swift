// The About panel's credits (AboutPanel.swift): the copyright line, an empty line, then the License link to Knolo's
// repository.

import AppKit
import Testing

@testable import KnoloKit

@Suite struct AboutPanelTests {
	@Test func theCreditsAreTheCopyrightThenAnEmptyLineThenTheLicenseLink() {
		let credits = AboutPanel.credits(copyright: "Knolo")
		#expect(credits.string == "Knolo\n\nLicense")
		let license = (credits.string as NSString).range(of: "License")
		#expect(
			credits.attribute(.link, at: license.location, effectiveRange: nil) as? URL
				== URL(string: "https://github.com/knolo/knolo/tree/main/LICENSE"))
		#expect(credits.attribute(.link, at: 0, effectiveRange: nil) == nil)
	}
}
