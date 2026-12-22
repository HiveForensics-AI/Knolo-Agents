// The Knolo's origin (KnoloOrigin.cs): an address is on it with the same scheme, host and port, a default port
// written or not and the host in any case or in its ASCII or Unicode form, and on nothing before the app signed in; a
// page writes it as `location.origin` does, without a default port or a user name, its host in ASCII; an address's
// route is its path, query and fragment as written.
using Knolo.Core;

namespace Knolo.Core.Tests;

[TestClass]
public sealed class KnoloOriginTests
{
	static readonly Uri Knolo = new("http://127.0.0.1:8789");

	[TestMethod]
	public void AnAddressesRouteIsItsPathQueryAndFragmentAsWritten()
	{
		Assert.AreEqual("/w/%7Eme?q=%41#f%20x", KnoloOrigin.Route("http://127.0.0.1:8789/w/%7Eme?q=%41#f%20x"));
		Assert.AreEqual("/%5Fp4/notes", KnoloOrigin.Route("http://127.0.0.1:8789/%5Fp4/notes"));
		Assert.AreEqual("/", KnoloOrigin.Route("http://127.0.0.1:8789/"));
		Assert.AreEqual("/?a=/b", KnoloOrigin.Route("http://127.0.0.1:8789?a=/b"), "no path, a slash in the query");
		Assert.AreEqual("/w/%7Eme", KnoloOrigin.Path("http://127.0.0.1:8789/w/%7Eme?q=%41#f%20x"));
		Assert.AreEqual("/a", KnoloOrigin.Path("http://127.0.0.1:8789/a#b?c"));
	}

	[TestMethod]
	public void AnAddressIsOnTheKnolosOriginWithItsSchemeHostAndPort()
	{
		Assert.IsTrue(KnoloOrigin.Contains("http://127.0.0.1:8789/w/session#x", Knolo));
		Assert.IsTrue(KnoloOrigin.Contains("http://127.0.0.1:8789", Knolo));
		Assert.IsFalse(KnoloOrigin.Contains("http://127.0.0.1:8790/", Knolo));
		Assert.IsFalse(KnoloOrigin.Contains("http://localhost:8789/", Knolo));
		Assert.IsFalse(KnoloOrigin.Contains("https://127.0.0.1:8789/", Knolo));
		Assert.IsFalse(KnoloOrigin.Contains("about:blank", Knolo));
		Assert.IsFalse(KnoloOrigin.Contains("not a url", Knolo));
		Assert.IsFalse(KnoloOrigin.Contains("http://127.0.0.1:8789/", null));
		var standIn = new Uri("https://knolo-stand-in.example");
		Assert.IsTrue(KnoloOrigin.Contains("https://knolo-stand-in.example:443/index.html", standIn));
		Assert.IsTrue(KnoloOrigin.Contains("https://KNOLO-STAND-IN.example/", standIn));
		Assert.IsFalse(KnoloOrigin.Contains("https://knolo-stand-in.example.evil/", standIn));
	}

	[TestMethod]
	public void APageWritesTheOriginAsLocationOriginDoes()
	{
		Assert.AreEqual("http://127.0.0.1:8789", KnoloOrigin.Text(Knolo));
		Assert.AreEqual(
			"https://knolo-stand-in.example", KnoloOrigin.Text(new Uri("https://knolo-stand-in.example:443/index.html")));
		Assert.AreEqual("http://127.0.0.1:8789", KnoloOrigin.Text(new Uri("http://user:secret@127.0.0.1:8789/")));
	}

	[TestMethod]
	public void AnIPv6HostIsComparedAndWrittenInItsBrackets()
	{
		// Astra, the fixes' review of round 7: written without its brackets, the origin never equalled the page's.
		var loopback = new Uri("http://[::1]:8789");
		Assert.AreEqual("http://[::1]:8789", KnoloOrigin.Text(loopback));
		Assert.AreEqual("http://[::1]", KnoloOrigin.Text(new Uri("http://[::1]/")));
		Assert.IsTrue(KnoloOrigin.Contains("http://[::1]:8789/index.html", loopback));
		Assert.IsFalse(KnoloOrigin.Contains("http://[::1]:8790/", loopback));
		Assert.IsFalse(KnoloOrigin.Contains("http://127.0.0.1:8789/", loopback));
	}

	[TestMethod]
	public void AHostWithNonAsciiLettersIsComparedAndWrittenInItsAsciiForm()
	{
		// WebView2 and `location.origin` give the host in its ASCII (punycode) form; a channel may answer either (Opus,
		// review round 7).
		var unicode = new Uri("https://bücher.example:8443");
		var ascii = new Uri("https://xn--bcher-kva.example:8443");
		foreach (var origin in new[] { unicode, ascii })
		{
			Assert.IsTrue(KnoloOrigin.Contains("https://xn--bcher-kva.example:8443/index.html", origin), origin.ToString());
			Assert.IsTrue(KnoloOrigin.Contains("https://bücher.example:8443/index.html", origin), origin.ToString());
			Assert.IsFalse(KnoloOrigin.Contains("https://xn--bcher-kva.example/", origin), origin.ToString());
			Assert.AreEqual("https://xn--bcher-kva.example:8443", KnoloOrigin.Text(origin));
		}
	}
}
