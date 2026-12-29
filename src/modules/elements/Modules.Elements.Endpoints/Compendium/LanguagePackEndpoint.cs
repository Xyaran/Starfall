using System.Collections.Concurrent;
using System.Text.Json;
using FastEndpoints;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Configuration;
using Starlights.Modules.Elements.Data;
using Starlights.Modules.Elements.Integration;
using Starlights.Platform.Data;

namespace Starlights.Modules.Elements.Endpoints.Compendium;

/// <summary>Where the language packs are: Content:LanguagesPath, by default &lt;Content:Folder&gt;/languages.</summary>
public static class LanguagePackFolder
{
    public static string Folder(IConfiguration config) =>
        config["Content:LanguagesPath"] ?? Path.Combine(config["Content:Folder"] ?? "/data/content", "languages");
}

public sealed record LanguagePackRequest
{
    public string Language { get; init; } = string.Empty;
}

/// <summary>One element the pack names: its id, type and English name as imported, and its text in the language.</summary>
public sealed record LanguagePackEntry(Guid Id, string AuroraId, string Type, string English, string Name, string? Description, Dictionary<string, string>? Choices);

/// <param name="Missing">Aurora ids in the pack that this server has not imported (a typo, or a book not brought in).</param>
public sealed record LanguagePackResponse(string Language, string? Attribution, List<LanguagePackEntry> Elements, List<string> Missing);

/// <summary>GET /api/elements/language/{language}: the language pack for the elements this server has; empty without one.</summary>
public sealed class LanguagePackEndpoint : Endpoint<LanguagePackRequest, LanguagePackResponse>
{
    // the pack is read again only when its file changes
    private static readonly ConcurrentDictionary<string, (DateTime Written, LanguagePackResponse Response)> Cache = new();

    private readonly IPersistence _persistence;

    public LanguagePackEndpoint(IPersistence persistence)
    {
        _persistence = persistence;
    }

    public override void Configure()
    {
        Get("/language/{language}");
        AllowAnonymous();
        Group<ElementsGroup>();
    }

    public override async Task HandleAsync(LanguagePackRequest req, CancellationToken ct)
    {
        var language = LanguagePacks.Normalize(req.Language);
        if (language is null)
        {
            AddError("A language is a two- or three-letter code, like fr.");
            await Send.ErrorsAsync(cancellation: ct);
            return;
        }

        var path = Path.Combine(LanguagePackFolder.Folder(Config), $"{language}.json");
        if (!File.Exists(path))
        {
            await Send.OkAsync(new LanguagePackResponse(language, null, [], []), ct);
            return;
        }

        var written = File.GetLastWriteTimeUtc(path);
        if (Cache.TryGetValue(path, out var cached) && cached.Written == written)
        {
            await Send.OkAsync(cached.Response, ct);
            return;
        }

        LanguagePackFile pack;
        try
        {
            pack = LanguagePacks.Parse(await File.ReadAllTextAsync(path, ct));
        }
        catch (JsonException ex)
        {
            AddError($"The {language} language pack is not valid JSON: {ex.Message}");
            await Send.ErrorsAsync(StatusCodes.Status500InternalServerError, ct);
            return;
        }

        var byId = pack.Elements!.ToDictionary(e => AuroraIds.ToGuid(e.Key), e => (AuroraId: e.Key, Text: e.Value));
        var elements = await _persistence.GetRepository<IElementsRepository>().GetElementsByIdsAsync(byId.Keys.ToList());
        var entries = elements
            .Select(element => (element, pack: byId[element.Id]))
            .Select(e => new LanguagePackEntry(e.element.Id, e.pack.AuroraId, e.element.Type, e.element.Name, e.pack.Text.Name!, e.pack.Text.Description, e.pack.Text.Choices))
            .OrderBy(e => e.AuroraId, StringComparer.Ordinal)
            .ToList();
        var found = entries.Select(e => e.AuroraId).ToHashSet();
        var missing = byId.Values.Select(v => v.AuroraId).Where(id => !found.Contains(id)).Order(StringComparer.Ordinal).ToList();

        var response = new LanguagePackResponse(language, pack.Attribution, entries, missing);
        Cache[path] = (written, response);
        await Send.OkAsync(response, ct);
    }
}
