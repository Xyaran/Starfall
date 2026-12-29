using System.Text.Json;
using System.Text.RegularExpressions;

namespace Starlights.Modules.Elements.Integration;

/// <summary>
/// A language pack: the books' elements in another language, by their Aurora id (ID_WOTC_PHB_CLASS_WIZARD →
/// « Magicien »). It is a file in the content folder (one &lt;code&gt;.json per language, see the language endpoint), never in git: like the books' own files, its text may not be free to share.
///
/// The pack only changes what is shown. The imported elements keep their English names, and characters keep storing
/// element ids (and the server's own English copy of the name), so a character built in one language opens the same
/// in any other. An element the pack does not name is shown in English.
/// </summary>
public static class LanguagePacks
{
    private static readonly Regex LanguageCode = new("^[a-z]{2,3}$", RegexOptions.CultureInvariant);

    /// <summary>A language code safe to use as a file name ("fr"); null for anything else.</summary>
    public static string? Normalize(string? language)
    {
        var code = language?.Trim().ToLowerInvariant();
        return code is not null && LanguageCode.IsMatch(code) ? code : null;
    }

    /// <summary>The pack's file as written: its attribution, and each Aurora id's name, short description and choices.</summary>
    public static LanguagePackFile Parse(string json)
    {
        var file = JsonSerializer.Deserialize<LanguagePackFile>(json, Options) ?? new LanguagePackFile();
        // an entry without a name says nothing: the English name stays
        var elements = (file.Elements ?? [])
            .Where(e => !string.IsNullOrWhiteSpace(e.Key) && !string.IsNullOrWhiteSpace(e.Value?.Name))
            .ToDictionary(e => e.Key.Trim(), e => new LanguagePackText(e.Value.Name!.Trim(), string.IsNullOrWhiteSpace(e.Value.Description) ? null : e.Value.Description!.Trim(), CleanChoices(e.Value.Choices)));
        return file with { Elements = elements };
    }

    /// <summary>
    /// The full descriptions (&lt;code&gt;.textes.json, plain text by Aurora id): a file of their own, generated, and
    /// read one element at a time.
    /// </summary>
    public static Dictionary<Guid, string> ParseTexts(string json) =>
        (JsonSerializer.Deserialize<LanguageTextsFile>(json, Options)?.Elements ?? [])
            .Where(e => !string.IsNullOrWhiteSpace(e.Key) && !string.IsNullOrWhiteSpace(e.Value))
            .ToDictionary(e => AuroraIds.ToGuid(e.Key.Trim()), e => e.Value.Trim());

    /// <summary>the element's choices (its Aurora &lt;select&gt;s, which have no id) by their English name; null without any</summary>
    private static Dictionary<string, string>? CleanChoices(Dictionary<string, string>? choices)
    {
        var clean = (choices ?? [])
            .Where(c => !string.IsNullOrWhiteSpace(c.Key) && !string.IsNullOrWhiteSpace(c.Value))
            .ToDictionary(c => c.Key.Trim(), c => c.Value.Trim());
        return clean.Count == 0 ? null : clean;
    }

    private static readonly JsonSerializerOptions Options = new() { PropertyNameCaseInsensitive = true, ReadCommentHandling = JsonCommentHandling.Skip, AllowTrailingCommas = true };
}

public sealed record LanguageTextsFile
{
    /// <summary>By Aurora id.</summary>
    public Dictionary<string, string>? Elements { get; init; }
}

public sealed record LanguagePackFile
{
    public string? Language { get; init; }

    /// <summary>Where the texts come from, and their licence (shown to the admin, kept with the pack).</summary>
    public string? Attribution { get; init; }

    /// <summary>By Aurora id.</summary>
    public Dictionary<string, LanguagePackText>? Elements { get; init; }
}

/// <summary>
/// An element's name and, if the pack has them, a short description (plain text) and the names of the choices it
/// offers: Aurora's &lt;select&gt; rules have no id, so a choice is named by its English name inside its element
/// ("Skill Proficiency (Sorcerer)" in ID_WOTC_PHB_CLASS_SORCERER).
/// </summary>
public sealed record LanguagePackText(string? Name, string? Description, Dictionary<string, string>? Choices = null);
