// The Knolo the app shows, named on its command line as knolo-roam names it (`apps/roam/src/bin.ts`): `--knolo <name>` (the Knolo of
// that name, `%LOCALAPPDATA%\Knolo\knolos\<name>`; Knolo Roam's `isKnoloName`), `--dir <path>` (the Knolo kept in that one directory),
// or neither: the default Knolo (`%LOCALAPPDATA%\Knolo\knolos\default`). The macOS app chooses a Knolo by its data directory too
// (KnoloChoice.swift: the default Knolo, or a directory); there it is the launch argument `-KnoloDataDirectory`, a user default.
//
// The last one given wins, as in knolo-roam. Where knolo-roam refuses a command line, so does the app, saying why in a
// sentence of its own (KnoloWindow shows it): `--knolo` and `--dir` together, a name knolo-roam refuses, an option with no value
// or an empty one. Other arguments are left alone, unlike knolo-roam: Windows starts the app with its own (`--updated`,
// Updater.cs). System.CommandLine parses (`--knolo dev`, `--knolo=dev`); no `@file` is read as a response file.
//
// A path's environment variables are expanded (`%LOCALAPPDATA%\Knolo\knolos\dev` from PowerShell, which leaves them as
// written), as the macOS app expands a `~`; a relative one is taken from the working directory, as knolo-roam takes it.
//
// The packaged app (MSIX) gets no command line from Start or the taskbar; its app execution alias `knolo-app`
// (Package/AppxManifest.xml) starts it with one: `knolo-app --knolo dev`. Restart to Update starts it again with the same
// choice (Arguments).
//
// TODO: decide whether a choice outlives one launch (the macOS app's `defaults write … KnoloDataDirectory`: a stored
// setting).
using System.CommandLine;
using System.CommandLine.Parsing;
using System.Text.RegularExpressions;

namespace Knolo.Core;

/// <summary>The Knolo the app shows: the default Knolo, a named Knolo, a Knolo in a directory, or a command line refused.</summary>
public abstract partial record KnoloChoice
{
	/// <summary>The default Knolo: no <c>--knolo</c> or <c>--dir</c>.</summary>
	public sealed record DefaultKnolo : KnoloChoice;

	/// <summary>The Knolo named <paramref name="Name"/>: <c>--knolo &lt;name&gt;</c>.</summary>
	public sealed record Named(string Name) : KnoloChoice;

	/// <summary>The Knolo kept in the directory <paramref name="Path"/>, a full path: <c>--dir &lt;path&gt;</c>.</summary>
	public sealed record InDirectory(string Path) : KnoloChoice;

	/// <summary>A command line knolo-roam would refuse, and why, as a sentence a person reads.</summary>
	public sealed record Refused(string Reason) : KnoloChoice;

	/// <summary>How to name a Knolo on the app's command line, said after a refusal.</summary>
	public const string Usage = "Start Knolo Roam with --knolo <name> or --dir <path>.";

	/// <summary>
	/// The Knolo the command line <paramref name="arguments"/> (the program first, as <c>Environment.GetCommandLineArgs</c>
	/// gives it) chooses, relative paths taken from <paramref name="workingDirectory"/>.
	/// </summary>
	public static KnoloChoice Of(IReadOnlyList<string> arguments, string workingDirectory)
	{
		var knolo = Repeatable("--knolo");
		var dir = Repeatable("--dir");
		knolo.Validators.Add(result => Check(result, name => IsKnoloName(name) ? null : $"No Knolo can be named {name}."));
		dir.Validators.Add(result => Check(result, _ => null));
		var command = new Command("Knolo") { Options = { knolo, dir }, TreatUnmatchedTokensAsErrors = false };
		command.Validators.Add(result =>
		{
			if (result.GetResult(knolo) is not null && result.GetResult(dir) is not null)
				result.AddError("--knolo and --dir can't be given together.");
		});
		var parsed = command.Parse([.. arguments.Skip(1)], new ParserConfiguration { ResponseFileTokenReplacer = null });
		// Every error is a validator's own: the arity takes any count, unknown tokens and response files are off.
		if (parsed.Errors.Count > 0) return new Refused(parsed.Errors[0].Message);
		if (parsed.GetValue(knolo) is [.., var name]) return new Named(name);
		if (parsed.GetValue(dir) is not [.., var directory]) return new DefaultKnolo();
		return new InDirectory(
			System.IO.Path.GetFullPath(Environment.ExpandEnvironmentVariables(directory), workingDirectory));
	}

	/// <summary>
	/// The option <paramref name="name"/>, at most one value after each time it is given (knolo-roam: the last one wins).
	/// Any count is taken, so a missing value is <see cref="Check"/>'s to say, in its words.
	/// </summary>
	static Option<string[]> Repeatable(string name) =>
		new(name) { Arity = ArgumentArity.ZeroOrMore, AllowMultipleArgumentsPerToken = false };

	/// <summary>
	/// Refuses the option <paramref name="result"/> when a time it is given has no value or an empty one, else when
	/// <paramref name="refusal"/> names a reason for its last value.
	/// </summary>
	static void Check(OptionResult result, Func<string, string?> refusal)
	{
		if (result.Tokens.Count < result.IdentifierTokenCount || result.Tokens.Any(token => token.Value.Length == 0))
			result.AddError($"{result.Option.Name} needs a value.");
		else if (result.Tokens is [.., { Value: var last }] && refusal(last) is { } reason) result.AddError(reason);
	}

	/// <summary>Whether <paramref name="name"/> can name a Knolo, as Knolo Roam's <c>isKnoloName</c>.</summary>
	static bool IsKnoloName(string name) => KnoloName().IsMatch(name);

	[GeneratedRegex(@"^[a-z0-9][a-z0-9_-]{0,31}\z")]
	private static partial Regex KnoloName();

	/// <summary>
	/// The data directory of the chosen Knolo, the Knolos' folder <paramref name="knolos"/> (<c>%LOCALAPPDATA%\Knolo\knolos</c>)
	/// holding the named ones; none for the default Knolo or a refused command line.
	/// </summary>
	public string? DataDirectory(string knolos) => this switch
	{
		Named named => System.IO.Path.Combine(knolos, named.Name),
		InDirectory directory => directory.Path,
		_ => null,
	};

	/// <summary>
	/// The command line's arguments that choose this Knolo again, as one string Windows splits as
	/// <c>CommandLineToArgvW</c> does (Restart to Update's restart); empty for the default Knolo.
	/// </summary>
	public string Arguments() => this switch
	{
		Named named => "--knolo " + named.Name,
		InDirectory directory => "--dir " + Quoted(directory.Path),
		_ => "",
	};

	/// <summary>
	/// <paramref name="path"/> in double quotes, its trailing backslashes doubled, so the closing quote stays one
	/// (<c>"C:\\"</c> for <c>C:\</c>): a Windows path holds no double quote.
	/// </summary>
	static string Quoted(string path)
	{
		int trailing = path.Length - path.TrimEnd('\\').Length;
		return "\"" + path + new string('\\', trailing) + "\"";
	}
}
