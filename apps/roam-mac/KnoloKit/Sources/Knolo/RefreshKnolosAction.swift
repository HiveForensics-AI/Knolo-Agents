// The environment's action that asks the app's directory of Knolos anew, as SwiftUI's own actions are made
// (`OpenWindowAction`, `DismissAction`): data and `callAsFunction`, no stored closure, so views that read it compare
// equal from one update to the next. A view asks when it knows the Knolos may have changed (a window whose Knolo stopped
// answering); the directory runs the refresh, or one more after the one under way. Commands, outside the views'
// environment, get it through their initializer.

import SwiftUI

/// Asks the app's directory of Knolos anew.
public struct RefreshKnolosAction {
	/// The directory it asks; none: it asks nothing (a view outside the app, a preview).
	let directory: KnoloDirectory?

	/// The action that asks `directory`.
	public init(directory: KnoloDirectory?) {
		self.directory = directory
	}

	/// Asks the directory anew.
	@MainActor
	public func callAsFunction() {
		directory?.refresh()
	}
}

extension EnvironmentValues {
	/// Asks the app's directory of Knolos anew: none outside the app.
	@Entry public var refreshKnolos = RefreshKnolosAction(directory: nil)
}
