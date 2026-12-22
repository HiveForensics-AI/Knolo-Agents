// The sign-in's scripts (PageSignIn.cs): the document they run in is the Knolo's `/_knolo-roam/signed-in` on its origin only;
// each script's answer is read as the table's result, anything else a failure; an owner link's token (the owner's route
// under `/_knolo-roam/` or the old `/_p4/`) is its fragment as written, escapes kept, and none for a link on another
// origin or without one; it goes into the script as a JavaScript string whatever it holds, and is posted to the link's
// path; each script checks the document it runs in; their requests follow no redirect, fail after 5 s and take only a
// 200, and a refused sign-in is forgotten only while it is the one read. The scripts' behaviour in a page is the UI
// tests' (WindowTests).
using System.Text.Json;
using Knolo.Core;

namespace Knolo.Core.Tests;

[TestClass]
public sealed class PageSignInTests
{
	static readonly Uri Knolo = new("http://127.0.0.1:8789");

	/// <summary>The owner's route as Knolo Roam names it.</summary>
	const string OwnerPath = "/_knolo-roam/sign-in/owner/";

	[TestMethod]
	public void TheSignInsDocumentIsTheKnolosSignedInPathOnItsOrigin()
	{
		Assert.AreEqual("http://127.0.0.1:8789/_knolo-roam/signed-in", PageSignIn.Address(Knolo));
		Assert.IsTrue(PageSignIn.Is("http://127.0.0.1:8789/_knolo-roam/signed-in", Knolo));
		Assert.IsTrue(PageSignIn.Is("http://127.0.0.1:8789/_knolo-roam/signed-in?x#y", Knolo), "its query and fragment aside");
		Assert.IsFalse(PageSignIn.Is("http://127.0.0.1:8790/_knolo-roam/signed-in", Knolo), "another port");
		Assert.IsFalse(PageSignIn.Is("http://127.0.0.1:8789/_knolo-roam/signed-in/", Knolo), "another path");
		// Its path as written: an escaped spelling is another (Astra, the recovery's review round 6: a page's own route
		// so spelled, kept for a new web view, was cancelled as the sign-in's document).
		Assert.IsFalse(PageSignIn.Is("http://127.0.0.1:8789/%5Fp4/signed-in", Knolo), "an escaped spelling");
		Assert.IsFalse(PageSignIn.Is("http://127.0.0.1:8789/", Knolo));
	}

	[TestMethod]
	public void EachScriptsAnswerIsReadAsTheTablesResultAndAnythingElseAsAFailure()
	{
		Assert.AreEqual(SignInCheck.Valid, PageSignIn.Checked("valid"));
		Assert.AreEqual(SignInCheck.None, PageSignIn.Checked("none"));
		Assert.AreEqual(SignInCheck.Refused, PageSignIn.Checked("refused"));
		Assert.AreEqual(SignInCheck.Failed, PageSignIn.Checked("failed"));
		Assert.AreEqual(SignInCheck.Failed, PageSignIn.Checked("Valid"));
		Assert.AreEqual(Redemption.Kept, PageSignIn.Redeemed("kept"));
		Assert.AreEqual(Redemption.Refused, PageSignIn.Redeemed("refused"));
		Assert.AreEqual(Redemption.Failed, PageSignIn.Redeemed("failed"));
		Assert.AreEqual(Redemption.Failed, PageSignIn.Redeemed(""));
	}

	[TestMethod]
	public void AnOwnerLinksTokenIsItsFragmentAsWrittenAndOnlyOnTheKnolosOrigin()
	{
		// As Knolo Roam's link page reads it (`location.hash.slice(1)`): escapes kept (Opus, review round 5 of the
		// migration: the link's display form undid some).
		Assert.AreEqual("a%2Bb%3D%26c%20d",
			PageSignIn.Token(new Uri("http://127.0.0.1:8789/_knolo-roam/sign-in/owner/#a%2Bb%3D%26c%20d"), Knolo));
		// Another Knolo's token is never posted to this one, and a link without one gives none (Opus, Astra, sign-in review
		// round 1: it was posted to the window's Knolo, or posted empty and spent a second link).
		Assert.IsNull(PageSignIn.Token(new Uri("http://127.0.0.1:8790/_knolo-roam/sign-in/owner/#t"), Knolo), "another port");
		Assert.IsNull(
			PageSignIn.Token(new Uri("https://127.0.0.1:8789/_knolo-roam/sign-in/owner/#t"), Knolo), "another scheme");
		Assert.IsNull(PageSignIn.Token(new Uri("http://127.0.0.1:8789/_knolo-roam/sign-in/owner/"), Knolo), "no token");
		Assert.IsNull(
			PageSignIn.Token(new Uri("http://127.0.0.1:8789/_knolo-roam/sign-in/invite/#t"), Knolo), "an invite link");
		Assert.IsNull(PageSignIn.Token(new Uri("http://127.0.0.1:8789/_knolo-roam/sign-in/owner/#"), Knolo), "an empty one");
		// Knolo Roam serves its routes under the old `/_p4/` too: either is the owner's route.
		Assert.AreEqual("t", PageSignIn.Token(new Uri("http://127.0.0.1:8789/_p4/sign-in/owner/#t"), Knolo));
		Assert.IsNull(PageSignIn.Token(new Uri("http://127.0.0.1:8789/_p4/sign-in/invite/#t"), Knolo), "an invite link");
	}

	[TestMethod]
	public void AnOwnerLinksTokenGoesIntoTheScriptAsAJavaScriptString()
	{
		StringAssert.Contains(PageSignIn.Redeem(Knolo, OwnerPath, "a%2Bb"), "JSON.stringify({ token: \"a%2Bb\" })");
		// A token that could end the string or the script stays inside it.
		const string odd = "x\"</script>\u2028y";
		string script = PageSignIn.Redeem(Knolo, OwnerPath, odd);
		int start = script.IndexOf("token: ", StringComparison.Ordinal) + "token: ".Length;
		int end = script.IndexOf(" })", start, StringComparison.Ordinal);
		using var token = JsonDocument.Parse(script[start..end]);
		Assert.AreEqual(odd, token.RootElement.GetString());
		Assert.IsFalse(script.Contains("</script>", StringComparison.Ordinal));
		Assert.IsFalse(script.Contains('\u2028', StringComparison.Ordinal));
	}

	[TestMethod]
	public void EachScriptChecksTheDocumentItRunsIn()
	{
		const string guard =
			"if (location.origin !== \"http://127.0.0.1:8789\" || location.pathname !== \"/_knolo-roam/signed-in\") " +
			"return \"failed\";";
		StringAssert.Contains(PageSignIn.Check(Knolo), guard);
		StringAssert.Contains(PageSignIn.Redeem(Knolo, OwnerPath, "t"), guard);
	}

	[TestMethod]
	public void TheScriptsRequestsFollowNoRedirectFailAfterFiveSecondsAndTakeOnlyA200()
	{
		// Opus, sign-in review round 1: the check followed redirects, took any 2xx and had no time limit (a Knolo that never
		// answered left the window checking for good).
		const string request = "cache: \"no-store\", redirect: \"error\", signal: AbortSignal.timeout(5000)";
		string check = PageSignIn.Check(Knolo);
		string redeem = PageSignIn.Redeem(Knolo, OwnerPath, "t");
		StringAssert.Contains(check, request);
		StringAssert.Contains(redeem, request);
		StringAssert.Contains(check, "return response.status === 200 ? \"valid\" : \"failed\";");
		// To the Knolo's origin written out, whatever the document's base (Opus, sign-in review round 2).
		StringAssert.Contains(check, "fetch(\"http://127.0.0.1:8789/_knolo-roam/signed-in\", {");
		StringAssert.Contains(redeem, "fetch(\"http://127.0.0.1:8789/_knolo-roam/sign-in/owner/\", {");
		// To the link's own path: an owner link under `/_knolo-roam/` is posted there.
		StringAssert.Contains(
			PageSignIn.Redeem(Knolo, "/_knolo-roam/sign-in/owner/", "t"),
			"fetch(\"http://127.0.0.1:8789/_knolo-roam/sign-in/owner/\", {");
		StringAssert.Contains(redeem, "if (response.status !== 200) return \"failed\";");
		// A refused sign-in is forgotten only while it is still the one read (another window may have kept a new one).
		StringAssert.Contains(
			check, "if (localStorage.getItem(\"knolo.sign-in\") === token) localStorage.removeItem(\"knolo.sign-in\");");
	}
}
