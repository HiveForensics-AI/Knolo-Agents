// The app as an MSIX package (KNOLO-1387): the bundle `KNOLO_BUNDLE` names, packed with the channel feed `KNOLO_FEED` (a
// directory address; `tools/vm package-test`, test-signed). The bundle holds a package for x64 and one for ARM64, and
// Windows installs this PC's. It installs for the person signed in, without admin rights (the tests run with the
// desktop session's limited token), as "Knolo Roam" by "Knolo Inc"; the package carries its channel's App Installer
// file, naming the feed and this very bundle, where the app reads its feed (KNOLO-1388). Launched as Start launches it
// (its AUMID) on a PC where Knolo Roam never ran, it shows its page, and its data lands in the real
// %LocalAppData%\Knolo.KnoloDev, not in the package's private folder: the manifest's win32App (packagedClassicApp
// redirects the folders the app creates under AppData to the package's LocalCache, which an uninstall deletes;
// KNOLO-1219, "What MSIX imposes"; the mutation fails the test, measured). Started through its app execution alias, it
// gets its command line, so `--dir` chooses its Knolo (KnoloChoice in Knolo.Core). Only packages of the bundle's family (its
// name and signer) are touched: any installed before goes first, the bundle's once the tests end; a release-signed
// Knolo.KnoloDev stays. The app's data stays, as after any uninstall; the person's data folder, moved aside for the
// test, is put back, also by the next run after a killed one.
using System.Diagnostics;
using System.IO.Compression;
using System.Runtime.InteropServices;
using System.Security.Principal;
using System.Xml.Linq;
using Windows.ApplicationModel;
using Windows.Management.Deployment;

namespace Knolo.UITests;

[TestClass]
[TestCategory("Package")]
[DoNotParallelize]
public sealed class PackageTests
{
	/// <summary>The app's data folder's name (AppPackage.DataFolder), the package's name too.</summary>
	const string DataName = "Knolo.KnoloDev";

	/// <summary>The package's app execution alias (its manifest's).</summary>
	const string Alias = "knolo-app.exe";

	static readonly PackageManager Packages = new();
	static readonly XNamespace BundleXml = "http://schemas.microsoft.com/appx/2013/bundle";
	static readonly XNamespace InstallerXml = "http://schemas.microsoft.com/appx/appinstaller/2021";

	static string feed = null!;
	static XElement bundleManifest = null!;
	static Package? installed;

	static string Local => Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
	static string Data => Path.Combine(Local, DataName);

	/// <summary>
	/// Where the person's data folder waits while a test runs: one name, so a run killed meanwhile leaves it where the
	/// next run puts it back from.
	/// </summary>
	static string Aside => Data + ".package-test";

	/// <summary>
	/// Puts back a data folder a killed run left aside, then installs the bundle as the person installs it, for this
	/// user, after removing the bundle's family's packages there were.
	/// </summary>
	[ClassInitialize]
	public static async Task Install(TestContext context)
	{
		// Trust boundaries: the environment `tools/vm package-test` sets, and the bundle it names.
		var bundle = Environment.GetEnvironmentVariable("KNOLO_BUNDLE")
			?? throw new InvalidOperationException("KNOLO_BUNDLE names no bundle: run tools/vm package-test");
		feed = Environment.GetEnvironmentVariable("KNOLO_FEED")
			?? throw new InvalidOperationException("KNOLO_FEED names no feed: run tools/vm package-test");
		using (var zip = ZipFile.OpenRead(bundle))
		using (var stream = zip.GetEntry("AppxMetadata/AppxBundleManifest.xml")!.Open())
			bundleManifest = XDocument.Load(stream).Root!;
		PutBack();
		await Remove();
		var result = await Packages.AddPackageByUriAsync(new Uri(bundle), new AddPackageOptions());
		if (result.ExtendedErrorCode is not null)
			throw new InvalidOperationException($"{bundle} not installed: {result.ErrorText}");
		installed = Family().Single();
	}

	[ClassCleanup]
	public static async Task Uninstall()
	{
		if (installed is not null) await Remove();
	}

	[TestMethod]
	public void TheBundleInstallsForThePersonWithoutAdminRightsAsKnoloByKnolo()
	{
		Assert.IsFalse(
			new WindowsPrincipal(WindowsIdentity.GetCurrent()).IsInRole(WindowsBuiltInRole.Administrator),
			"the bundle was installed with an administrator's token");
		Assert.AreEqual("Knolo Roam", installed!.DisplayName);
		// App Installer names the publisher by the signer's CN (the package's Publisher, which is the signer's subject:
		// the test certificate's CN is the release's), Start and Settings by the manifest's PublisherDisplayName: one
		// spelling for both.
		Assert.IsTrue(
			installed.Id.Publisher.StartsWith("CN=Knolo Inc, ", StringComparison.Ordinal), installed.Id.Publisher);
		Assert.AreEqual("Knolo Inc", installed.PublisherDisplayName);
	}

	[TestMethod]
	public void TheBundleHoldsX64AndArm64AndThisPcGetsItsOwn()
	{
		var architectures = bundleManifest.Element(BundleXml + "Packages")!.Elements(BundleXml + "Package")
			.Where(package => (string?)package.Attribute("Type") == "application")
			.Select(package => (string)package.Attribute("Architecture")!)
			.Order()
			.ToList();
		CollectionAssert.AreEqual(new[] { "arm64", "x64" }, architectures);
		var own = RuntimeInformation.OSArchitecture == Architecture.Arm64
			? Windows.System.ProcessorArchitecture.Arm64
			: Windows.System.ProcessorArchitecture.X64;
		Assert.AreEqual(own, installed!.Id.Architecture);
	}

	[TestMethod]
	public void ThePackageCarriesItsChannelsAppInstallerFileNamingThisBundle()
	{
		var file = XDocument.Load(Path.Combine(installed!.InstalledPath, "Knolo.appinstaller")).Root!;
		Assert.AreEqual(feed + "Knolo.appinstaller", (string?)file.Attribute("Uri"));
		var main = file.Element(InstallerXml + "MainBundle")!;
		var version = installed.Id.Version;
		var text = $"{version.Major}.{version.Minor}.{version.Build}.{version.Revision}";
		Assert.AreEqual(installed.Id.Name, (string?)main.Attribute("Name"));
		Assert.AreEqual(installed.Id.Publisher, (string?)main.Attribute("Publisher"));
		Assert.AreEqual(text, (string?)main.Attribute("Version"));
		Assert.AreEqual($"{feed}files/Knolo_{text}.msixbundle", (string?)main.Attribute("Uri"));
	}

	/// <summary>
	/// On a PC where Knolo never ran: the person's data folder is moved aside for the test and put back afterwards (a
	/// packaged classic app's writes are redirected only for files and folders it creates; it changes existing ones in
	/// place).
	/// </summary>
	[TestMethod]
	public void ThePackagedAppsDataLandsInLocalAppDataNotInThePackagesPrivateFolder()
	{
		var redirected = Path.Combine(Local, "Packages", installed!.Id.FamilyName, "LocalCache", "Local", DataName);
		if (Directory.Exists(Data)) Directory.Move(Data, Aside);
		try
		{
			using (var app = KnoloApp.LaunchPackaged(installed.Id.FamilyName + "!Knolo")) app.WaitForPage();
			Assert.IsFalse(Directory.Exists(redirected), $"the app's data went to the package's {redirected}");
			Assert.IsTrue(
				Directory.Exists(Data) && Directory.EnumerateFiles(Data, "*", SearchOption.AllDirectories).Any(),
				$"nothing written to {Data}");
		}
		finally
		{
			// The test's data first, once WebView2 let go of it; then the person's back.
			KnoloApp.RemoveFolder(Data);
			PutBack();
		}
	}

	/// <summary>
	/// A data directory where no Knolo runs, chosen through the alias: the window waits for that Knolo (`waiting for Knolo`),
	/// never the stand-in's page the app shows without a choice and without the default Knolo.
	/// </summary>
	[TestMethod]
	public void ThePackagesAliasPassesItsCommandLineSoAKnoloCanBeChosen()
	{
		var none = Path.Combine(Path.GetTempPath(), $"knolo-roam-windows-no-knolo-{Guid.NewGuid():N}");
		var start = new ProcessStartInfo(Path.Combine(Local, "Microsoft", "WindowsApps", Alias))
		{
			ArgumentList = { "--dir", none },
		};
		using var app = KnoloApp.AttachPackaged(Process.Start(start)!);
		KnoloApp.Until(
			() => $"waiting for the chosen Knolo (the cover says {app.CoverSays})", () => app.CoverSays == "waiting for Knolo");
	}

	/// <summary>
	/// Puts the person's data folder back from <see cref="Aside"/>, if it is there. A data folder in its place (the
	/// test's, which WebView2 still held or a killed run left, or one the app made since) is never deleted: it is kept
	/// under a name of its own, said in the test's output.
	/// </summary>
	static void PutBack()
	{
		if (!Directory.Exists(Aside)) return;
		if (Directory.Exists(Data))
		{
			var kept = $"{Data}.package-test-{DateTime.UtcNow:yyyyMMddHHmmss}";
			Directory.Move(Data, kept);
			Console.WriteLine($"{Data} was in the way of the person's data folder: kept as {kept}");
		}
		Directory.Move(Aside, Data);
	}

	/// <summary>The packages of the bundle's family (its name and signer) installed for this user.</summary>
	static IEnumerable<Package> Family()
	{
		var identity = bundleManifest.Element(BundleXml + "Identity")!;
		return Packages.FindPackagesForUser(
			string.Empty, (string)identity.Attribute("Name")!, (string)identity.Attribute("Publisher")!);
	}

	/// <summary>Removes the packages of the bundle's family installed for this user.</summary>
	static async Task Remove()
	{
		foreach (var package in Family().ToList())
		{
			var result = await Packages.RemovePackageAsync(package.Id.FullName);
			if (result.ExtendedErrorCode is not null)
				throw new InvalidOperationException($"{package.Id.FullName} not removed: {result.ErrorText}");
		}
	}
}
