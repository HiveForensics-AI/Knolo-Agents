// How the app makes a Knolo's web view: on the Knolo's own WebView2 profile (KnoloProfile in Knolo.Core), persistent. One place for
// the app (PageHost.cs) and the profile tests (Knolo.UITests, which link this file), so the tests check what the app does.
using Microsoft.Web.WebView2.Core;
using Knolo.Core;

namespace Knolo;

/// <summary>The options of a Knolo's web view.</summary>
static class KnoloWebView
{
	/// <summary>
	/// A web view's options in <paramref name="environment"/> for the Knolo with <paramref name="key"/>: the Knolo's own
	/// profile in the app's user data folder (no Knolo receives another's cookies), persistent (the Knolo's sign-in and the
	/// page's storage outlive the run).
	/// </summary>
	public static CoreWebView2ControllerOptions ControllerOptions(CoreWebView2Environment environment, string key)
	{
		var options = environment.CreateCoreWebView2ControllerOptions();
		options.ProfileName = KnoloProfile.Name(key);
		options.IsInPrivateModeEnabled = false;
		return options;
	}
}
