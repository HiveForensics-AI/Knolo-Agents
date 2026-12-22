// Where the page may go (PageNavigation.cs), as the window's state says. Signed in (shown, here): the Knolo's own pages
// and `about:` stay in the window, also on a page's script or a redirect; another site, another port or scheme of the
// same host, and mail links a person follows open outside; the same from a page's script or a redirect open nothing;
// other schemes and addresses that are none go nowhere. While the window opens the sign-in's document only that load,
// from any cause; in the sign-in's other steps nothing, and nothing opens outside; in every other state never the
// sign-in's document, and the state's Knolo stays. A link for a new window never stays: a web address (the Knolo's own too) a
// person opens opens outside, one a page's script opens opens nothing, `about:blank` and other schemes go nowhere;
// nothing while signing in.
using Knolo.Core;

namespace Knolo.Core.Tests;

[TestClass]
public sealed class PageNavigationTests
{
	static readonly Uri Knolo = new("http://127.0.0.1:8789");
	static readonly NavigationCause Click = new(UserInitiated: true, Redirected: false);
	static readonly NavigationCause Script = new(UserInitiated: false, Redirected: false);
	static readonly NavigationCause Redirect = new(UserInitiated: true, Redirected: true);

	/// <summary>The window showing the Knolo's page.</summary>
	static readonly WindowState Shown = new WindowState.Shown(Knolo, 3);

	static Navigation Outside(string uri) => new Navigation.OpenOutside(new Uri(uri));

	/// <summary>What the window showing the Knolo's page does with a navigation to <paramref name="uri"/>.</summary>
	static Navigation Decide(string uri, NavigationCause cause) => PageNavigation.Decide(Shown, uri, cause);

	[TestMethod]
	public void TheKnolosPagesAndAboutStayInTheWindow()
	{
		foreach (var cause in new[] { Click, Script, Redirect })
		{
			Assert.AreEqual(new Navigation.Allow(), Decide("http://127.0.0.1:8789/w/session?x#y", cause));
			Assert.AreEqual(new Navigation.Allow(), Decide("about:blank", cause));
		}
	}

	[TestMethod]
	public void OtherSitesAndMailAPersonFollowsOpenOutside()
	{
		foreach (var uri in new[]
		{
			"https://knolo.example/", "http://127.0.0.1:8790/", "https://127.0.0.1:8789/", "mailto:someone@example.com",
		})
		{
			Assert.AreEqual(Outside(uri), Decide(uri, Click));
		}
	}

	[TestMethod]
	public void APagesScriptOrARedirectOpensNothing()
	{
		foreach (var cause in new[] { Script, Redirect })
		{
			Assert.AreEqual(new Navigation.Cancel(), Decide("https://knolo.example/", cause));
			Assert.AreEqual(new Navigation.Cancel(), Decide("mailto:someone@example.com", cause));
		}
	}

	[TestMethod]
	public void OtherSchemesAndNonAddressesGoNowhere()
	{
		Assert.AreEqual(new Navigation.Cancel(), Decide("file:///C:/Windows/win.ini", Click));
		Assert.AreEqual(new Navigation.Cancel(), Decide("javascript:alert(1)", Click));
		Assert.AreEqual(new Navigation.Cancel(), Decide("ms-settings:display", Click));
		Assert.AreEqual(new Navigation.Cancel(), Decide("not a url", Click));
	}

	[TestMethod]
	public void TheStateDecidesWhetherTheSignInsDocumentLoadsAndWhichKnoloStays()
	{
		const string signedIn = "http://127.0.0.1:8789/_knolo-roam/signed-in";
		const string root = "http://127.0.0.1:8789/";
		// While it opens, only that document's load, from any cause; nothing else, not even `about:` or another site.
		var opening = new WindowState.Opening(Knolo, false);
		Assert.AreEqual(new Navigation.Allow(), PageNavigation.Decide(opening, signedIn, Script));
		string[] elsewhere = [root, "about:blank", "https://knolo.example/", "http://127.0.0.1:8790/_knolo-roam/signed-in"];
		foreach (var uri in elsewhere)
			Assert.AreEqual(new Navigation.Cancel(), PageNavigation.Decide(opening, uri, Click), uri);
		// Everywhere else never that document (Back from the root), and the state's Knolo stays.
		WindowState[] others =
		[
			new WindowState.SignedOut(Knolo), new WindowState.Measuring(Knolo, false),
			new WindowState.Loading(Knolo, true, new NavigationState.None()) { Asked = 3 }, Shown,
			// The page goes on under the fallback, for Show anyway (Opus, the recovery's review round 6: unpinned).
			new WindowState.Fallback(Knolo, FallbackReason.NotReady, true),
		];
		foreach (var state in others)
		{
			Assert.AreEqual(new Navigation.Cancel(), PageNavigation.Decide(state, signedIn, Click), state.ToString());
			Assert.AreEqual(new Navigation.Allow(), PageNavigation.Decide(state, root, Script), state.ToString());
			Assert.AreEqual(Outside("https://knolo.example/"),
				PageNavigation.Decide(state, "https://knolo.example/", Click), state.ToString());
		}
		// A fallback no Knolo was signed in to (the browser gone while connecting): nothing loads, nothing opens outside, as
		// while signing in (Opus, the recovery's review round 9: a person's link opened outside, unlike the macOS app).
		var none = new WindowState.Fallback(null, FallbackReason.Crashed, false);
		Assert.AreEqual(new Navigation.Cancel(), PageNavigation.Decide(none, root, Click));
		Assert.AreEqual(new Navigation.Cancel(), PageNavigation.Decide(none, "https://knolo.example/", Click));
		Assert.AreEqual(
			new Navigation.Cancel(), PageNavigation.DecideNewWindow(none, "https://knolo.example/", userInitiated: true));
		Assert.AreEqual(Outside("https://knolo.example/"), PageNavigation.DecideNewWindow(
			new WindowState.Fallback(Knolo, FallbackReason.Crashed, false), "https://knolo.example/", userInitiated: true));
		// In the sign-in's other steps nothing loads, and nothing opens outside, not even as a person's (the person's
		// browser opened at the sign-in's document while no Knolo answered, measured; Opus, sign-in review rounds 5 and 8:
		// checking and redeeming let the Knolo's pages, then `about:`, replace the sign-in's document, and opened outside).
		WindowState[] signingIn =
		[
			new WindowState.Connecting(), new WindowState.WaitingForKnolo(), new WindowState.Checking(Knolo),
			new WindowState.Redeeming(Knolo, false),
		];
		foreach (var state in signingIn)
		{
			foreach (var uri in new[] { "about:blank", root, signedIn, "https://knolo.example/" })
				Assert.AreEqual(new Navigation.Cancel(), PageNavigation.Decide(state, uri, Click), uri);
		}
	}

	[TestMethod]
	public void ALinkForANewWindowNeverStays()
	{
		foreach (var uri in new[] { "http://127.0.0.1:8789/w/session", "https://knolo.example/", "mailto:a@example.com" })
		{
			Assert.AreEqual(Outside(uri), PageNavigation.DecideNewWindow(Shown, uri, userInitiated: true));
			Assert.AreEqual(new Navigation.Cancel(), PageNavigation.DecideNewWindow(Shown, uri, userInitiated: false));
		}
		// window.open() and then a location set later would otherwise take the Knolo's page away (Opus, review of chunk 2).
		Assert.AreEqual(
			new Navigation.Cancel(), PageNavigation.DecideNewWindow(Shown, "about:blank", userInitiated: true));
		Assert.AreEqual(new Navigation.Cancel(),
			PageNavigation.DecideNewWindow(Shown, "file:///C:/Windows/win.ini", userInitiated: true));
		Assert.AreEqual(new Navigation.Cancel(), PageNavigation.DecideNewWindow(Shown, "", userInitiated: true));
		// No person's while signing in (Astra, sign-in review round 1: only the navigation's rule held then; Opus, round
		// 5: checking and redeeming opened outside).
		WindowState[] signingIn =
		[
			new WindowState.Connecting(), new WindowState.WaitingForKnolo(), new WindowState.Opening(Knolo, false),
			new WindowState.Checking(Knolo), new WindowState.Redeeming(Knolo, true),
		];
		foreach (var state in signingIn)
		{
			Assert.AreEqual(new Navigation.Cancel(),
				PageNavigation.DecideNewWindow(state, "https://knolo.example/", userInitiated: true), state.ToString());
		}
	}
}
