// The Knolo the app shows (KnoloChoice.cs): knolo-roam's `--knolo <name>` and `--dir <path>` (also with `=`), the last one given,
// knolo-roam's refusals (both together, a name knolo-roam refuses, no value or an empty one), other arguments left alone, no
// response file; paths full, their environment variables expanded; the data directory each names; and the arguments
// Restart to Update names the same Knolo with again.
using System.Runtime.InteropServices;
using Knolo.Core;

namespace Knolo.Core.Tests;

[TestClass]
public sealed class KnoloChoiceTests
{
	const string Here = @"C:\Work";

	static KnoloChoice Of(params string[] arguments) => KnoloChoice.Of(["Knolo.exe", .. arguments], Here);

	[TestMethod]
	public void KnoloRoamsOptionsNameAKnoloAsKnoloRoamTakesThem()
	{
		Assert.AreEqual(new KnoloChoice.Named("dev"), Of("--knolo", "dev"));
		Assert.AreEqual(new KnoloChoice.Named("dev"), Of("--knolo=dev"));
		Assert.AreEqual(new KnoloChoice.InDirectory(@"C:\Knolos\dev"), Of("--dir", @"C:\Knolos\dev"));
		Assert.AreEqual(new KnoloChoice.InDirectory(@"C:\Knolos\dev"), Of(@"--dir=C:\Knolos\dev"));
		Assert.AreEqual(new KnoloChoice.InDirectory(@"C:\Work\knolo"), Of("--dir", "knolo"), "relative to the working directory");
		Assert.AreEqual(new KnoloChoice.Named("two"), Of("--knolo", "one", "--knolo", "two"), "the last one given");
		Assert.AreEqual(new KnoloChoice.Named("dev"), Of("--knolo", "Bad", "--knolo", "dev"), "only the last one is checked");
		Assert.AreEqual(new KnoloChoice.DefaultKnolo(), Of());
	}

	[TestMethod]
	public void OtherArgumentsAreLeftAlone()
	{
		Assert.AreEqual(new KnoloChoice.Named("dev"), Of("--updated", "--knolo", "dev"), "Windows' own");
		Assert.AreEqual(new KnoloChoice.DefaultKnolo(), Of("--KNOLO", "dev"), "knolo-roam's options are in lower case");
		Assert.AreEqual(new KnoloChoice.DefaultKnolo(), Of("-KnoloDataDirectory", @"C:\Knolos\dev"), "the macOS app's spelling");
		Assert.AreEqual(new KnoloChoice.DefaultKnolo(), Of("@C:\args.rsp"), "no response file");
		Assert.AreEqual(new KnoloChoice.Named("dev"), Of("--knolo", "dev", "extra"), "one value after each");
	}

	[TestMethod]
	public void WhatKnoloRoamRefusesIsRefused()
	{
		var together = new KnoloChoice.Refused("--knolo and --dir can't be given together.");
		Assert.AreEqual(together, Of("--knolo", "dev", "--dir", @"C:\Knolos\dev"));
		Assert.AreEqual(together, Of("--dir", @"C:\Knolos\dev", "--knolo", "dev"));
		Assert.AreEqual(new KnoloChoice.Refused("No Knolo can be named Dev."), Of("--knolo", "Dev"), "upper case");
		Assert.IsInstanceOfType<KnoloChoice.Refused>(Of("--knolo", "-dev"), "a name starting with -");
		Assert.IsInstanceOfType<KnoloChoice.Refused>(Of("--knolo", new string('a', 33)), "longer than 32");
		Assert.IsInstanceOfType<KnoloChoice.Refused>(Of("--knolo", "dev\n"), "a line break after it");
		var noName = new KnoloChoice.Refused("--knolo needs a value.");
		var noPath = new KnoloChoice.Refused("--dir needs a value.");
		Assert.AreEqual(noName, Of("--knolo"), "no value");
		Assert.IsInstanceOfType<KnoloChoice.Refused>(Of("--knolo", "--dir", "x"), "another option where its value goes");
		Assert.AreEqual(noName, Of("--knolo", "--knolo", "dev"), "no value the first time");
		Assert.AreEqual(noPath, Of("--dir", ""), "an empty value");
		Assert.AreEqual(noPath, Of("--dir="), "an empty value after =");
	}

	[TestMethod]
	public void APathsEnvironmentVariablesAreExpanded()
	{
		Environment.SetEnvironmentVariable("KNOLO_CHOICE_TEST", @"C:\Knolos");
		Assert.AreEqual(new KnoloChoice.InDirectory(@"C:\Knolos\dev"), Of("--dir", @"%KNOLO_CHOICE_TEST%\dev"));
	}

	[TestMethod]
	public void EachChoiceHasItsDataDirectory()
	{
		const string knolos = @"C:\Users\anna\AppData\Local\Knolo\knolos";
		Assert.AreEqual(@$"{knolos}\dev", Of("--knolo", "dev").DataDirectory(knolos));
		Assert.AreEqual(@"C:\Knolos\dev", Of("--dir", @"C:\Knolos\dev").DataDirectory(knolos));
		Assert.IsNull(Of().DataDirectory(knolos), "the default Knolo");
	}

	[TestMethod]
	public void ItsArgumentsChooseTheSameKnoloAgain()
	{
		foreach (var choice in new[] { Of("--knolo", "dev"), Of("--dir", @"C:\My Knolos\dev"), Of("--dir", @"C:\"), Of() })
		{
			var again = KnoloChoice.Of(["Knolo.exe", "--updated", .. Split(choice.Arguments())], @"D:\Elsewhere");
			Assert.AreEqual(choice, again, choice.Arguments());
		}
	}

	/// <summary><paramref name="line"/> split into arguments by Windows (<c>CommandLineToArgvW</c>).</summary>
	static string[] Split(string line)
	{
		// The program first: its name is read by other rules than the arguments after it.
		nint argv = CommandLineToArgvW("Knolo.exe " + line, out int count);
		try
		{
			return [
				.. Enumerable.Range(1, count - 1)
					.Select(at => Marshal.PtrToStringUni(Marshal.ReadIntPtr(argv, at * nint.Size))!),
			];
		}
		finally
		{
			LocalFree(argv);
		}
	}

	[DllImport("shell32.dll", CharSet = CharSet.Unicode)]
	static extern nint CommandLineToArgvW(string line, out int count);

	[DllImport("kernel32.dll")]
	static extern nint LocalFree(nint memory);
}
