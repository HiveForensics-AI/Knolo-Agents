// The base page's own texts (everything that reaches the page is a message): what it says signed out, in a browser too
// old for it, and when no plugin fills its root. The first two have no host and the third no chrome (whose plugins
// follow the reader's language), so they read the first catalog, English.

import { defineMessages } from "@knolo/chord";

/** The page's messages, by key. */
export const messages = defineMessages("knolo.page", {
	en: {
		signedOut: "Signed out",
		signInHere: "Open a sign-in link to use Knolo here.",
		ownerLink: "On the computer Knolo runs on, the knolo-roam command prints the owner's sign-in link.",
		tooOld: "This browser is too old for Knolo Roam",
		updateBrowser: "Open Knolo Roam in a current Chrome, Safari or Firefox, or update this browser.",
		noRoot: "Knolo's page couldn't load its frame",
		noRootRepair:
			"On the computer Knolo runs on, knolo-roam status and the server's log say what failed. Fix it, run knolo-roam apply, then reload this page.",
	},
});
