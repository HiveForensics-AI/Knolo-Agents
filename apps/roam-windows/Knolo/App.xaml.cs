// The application: one window showing the Knolo its command line chooses (KnoloWindow.xaml.cs, KnoloChoice in Knolo.Core); for a
// command line knolo-roam would refuse, the window says why and closes, never showing another Knolo. A failure nobody handles
// ends the app (`End`, Unawaited in Knolo.Core): its one line goes to `crash.log` in the app's data folder first, so a
// crash leaves a trace; one WinUI raises as unhandled is logged the same way before WinUI ends the app.
using Microsoft.UI.Xaml;
using Knolo.Core;

namespace Knolo;

/// <summary>The application.</summary>
public partial class App : Application
{
	KnoloWindow? window;

	/// <summary>The application, its resources loaded.</summary>
	public App()
	{
		InitializeComponent();
		UnhandledException += (_, args) => Log(args.Exception);
	}

	/// <inheritdoc/>
	protected override void OnLaunched(LaunchActivatedEventArgs args)
	{
		window = new KnoloWindow(KnoloChoice.Of(Environment.GetCommandLineArgs(), Environment.CurrentDirectory));
		window.Activate();
	}

	/// <summary>
	/// Ends the app at once with <paramref name="error"/>: its line in the crash log, then the process ends (Windows
	/// Error Reporting records it), never thrown into whatever called (a WebView2 event handler takes a throw as an
	/// error code and goes on).
	/// </summary>
	public static void End(Exception error)
	{
		try
		{
			Log(error);
		}
		finally
		{
			// Also when the log cannot be written.
			Environment.FailFast($"Knolo Roam ended: {error.GetType().FullName} 0x{error.HResult:X8}");
		}
	}

	/// <summary>
	/// Appends <paramref name="error"/>'s line to the crash log (CrashLine in Knolo.Core: never its message, which may
	/// quote an owner link or a sign-in).
	/// </summary>
	static void Log(Exception error)
	{
		Directory.CreateDirectory(AppPackage.DataFolder);
		File.AppendAllText(
			Path.Combine(AppPackage.DataFolder, "crash.log"),
			CrashLine.Of(error, DateTimeOffset.Now) + Environment.NewLine);
	}
}
