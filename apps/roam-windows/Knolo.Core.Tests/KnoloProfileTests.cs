// The WebView2 profile of a Knolo (KnoloProfile.cs): its name is the hex SHA-256 of `knolo-roam:<key>` (64 lowercase hex
// characters, as WebView2 takes a profile name), the same for the same key in every run and another for another key,
// also for keys that differ only in case or a trailing separator (the app resolves the key; this only names it); a key
// with a lone surrogate is refused, not named as the key with a replacement character would be.
using System.Text;
using Knolo.Core;

namespace Knolo.Core.Tests;

[TestClass]
public sealed class KnoloProfileTests
{
	[TestMethod]
	public void TheNameIsTheHexSha256OfTheKeyWithItsPrefix()
	{
		// SHA-256 of "knolo-roam:C:\Users\ck\AppData\Local\Knolo\knolos\default", computed apart from the app
		// (printf %s 'knolo-roam:C:\Users\ck\AppData\Local\Knolo\knolos\default' | sha256sum).
		Assert.AreEqual(
			"c7068d91bc09ff937abcd9368a0d57903df443190451f890210d2297ffa66d64",
			KnoloProfile.Name(@"C:\Users\ck\AppData\Local\Knolo\knolos\default"));
	}

	[TestMethod]
	public void AKeyWithALoneSurrogateIsRefused()
	{
		// Astra, review of the profile follow-up: the default encoder made it the key with U+FFFD, another Knolo's profile.
		Assert.ThrowsExactly<EncoderFallbackException>(() => KnoloProfile.Name("C:\\knolo\\\ud800"));
		Assert.AreEqual(64, KnoloProfile.Name("C:\\knolo\\\ufffd").Length);
	}

	[TestMethod]
	public void TheSameKeyGivesTheSameNameAndAnotherKeyAnother()
	{
		Assert.AreEqual(KnoloProfile.Name(@"C:\knolo\one"), KnoloProfile.Name(@"C:\knolo\one"));
		Assert.AreNotEqual(KnoloProfile.Name(@"C:\knolo\one"), KnoloProfile.Name(@"C:\knolo\two"));
		Assert.AreNotEqual(KnoloProfile.Name(@"C:\knolo\one"), KnoloProfile.Name(@"C:\KNOLO\ONE"));
		Assert.AreNotEqual(KnoloProfile.Name(@"C:\knolo\one"), KnoloProfile.Name(@"C:\knolo\one\"));
	}
}
