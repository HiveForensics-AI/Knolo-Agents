// Why a deep link opened nothing (LinkOpener.swift): the deep link refused (DeepLink.swift), superseded by a later
// one, or the default Knolo's answer (KnoloLookUp.swift) or its absence. Logged, never shown: the person sees nothing.

/// Why a link opened nothing, for the log: the person sees nothing.
enum LinkFailure: Error, Equatable {
	/// A URL of the app's scheme that is no deep link of the app, and why.
	case refused(String)
	/// A later link came before this one's failure: the person's latest link is the one that counts.
	case superseded
	/// The link names no Knolo the default Knolo knows of (or a route that is no page's).
	case notClaimed
	/// The relay of that name answered, which the app does not open yet.
	case otherRelay(String)
	/// The default Knolo is signed out of Radius.
	case signedOut
	/// The default Knolo could not ask Radius.
	case unreachable
	/// The default Knolo does not run.
	case notRunning
	/// The default Knolo, started elsewhere (Terminal), still loads its plugins.
	case starting
	/// The default Knolo has no `knolo-look-up`: an older Knolo Roam.
	case outdated
	/// The default Knolo's answer is none the app reads, and why.
	case unreadable(String)
}
