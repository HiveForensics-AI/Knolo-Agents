// How the app reaches the Knolo it shows (KNOLO-1085, "Connecting"): the channel answers the Knolo's origin, and a one-time
// owner link when the window has to sign in anew (WindowState: `Redeeming`, only when the web view keeps no sign-in or
// the Knolo refused it). The channel never signs in itself: the window redeems the link in a document of the Knolo
// (PageSignIn), as Knolo Roam's own link page does, so the sign-in is the web view's, named by its user agent. The app
// never starts or stops a Knolo. The default Knolo on this PC answers over Knolo Roam's command channel (`LocalKnoloChannel.cs`)
// once Knolo Roam made its data directory, else the app's stand-in (`Knolo/StandInChannel.cs`); the channel to a remote Knolo
// comes beside them (KNOLO-1088, its Windows part KNOLO-1227): the window's model (PageModel) knows the channel by this
// interface only.
namespace Knolo.Core;

/// <summary>The channel to the Knolo the app shows.</summary>
public interface IKnoloChannel
{
	/// <summary>
	/// The key of the Knolo's WebView2 profile (KnoloProfile), known before the Knolo answers and the same in every run: a remote
	/// Knolo's id (KNOLO-1088); a Knolo on this PC's data directory's real path in upper case until its id is readable (the
	/// stand-in's folder for now).
	/// </summary>
	string Key { get; }

	/// <summary>
	/// The Knolo's origin (scheme, host and port); throws while no Knolo answers, its own timeout among it (the app asks
	/// again). Cancelled through <paramref name="cancellation"/> when the window closes.
	/// </summary>
	Task<Uri> ConnectAsync(CancellationToken cancellation);

	/// <summary>
	/// A fresh one-time owner link of the Knolo (Knolo Roam's form: <c>/_knolo-roam/sign-in/owner/#&lt;token&gt;</c> on its
	/// origin), which signs a browser in: never logged. Throws when the Knolo gives
	/// none. Cancelled through <paramref name="cancellation"/> when the window closes.
	/// </summary>
	Task<Uri> OwnerLinkAsync(CancellationToken cancellation);
}
