using System.Collections.Concurrent;
using System.Text.Json;
using FastEndpoints;
using Microsoft.AspNetCore.Http;
using Starlights.Modules.Elements.Integration;

namespace Starlights.Modules.Elements.Endpoints.Compendium;

public sealed record LanguageTextRequest
{
    public string Language { get; init; } = string.Empty;

    public Guid Id { get; init; }
}

/// <param name="Text">The element's full description in the language; null when there is none.</param>
public sealed record LanguageTextResponse(string? Text);

/// <summary>GET /api/elements/language/{language}/text/{id}: one element's full description, from &lt;language&gt;.textes.json.</summary>
public sealed class LanguageTextEndpoint : Endpoint<LanguageTextRequest, LanguageTextResponse>
{
    // the file is read again only when it changes
    private static readonly ConcurrentDictionary<string, (DateTime Written, Dictionary<Guid, string> Texts)> Cache = new();

    public override void Configure()
    {
        Get("/language/{language}/text/{id}");
        AllowAnonymous();
        Group<ElementsGroup>();
    }

    public override async Task HandleAsync(LanguageTextRequest req, CancellationToken ct)
    {
        var language = LanguagePacks.Normalize(req.Language);
        if (language is null)
        {
            AddError("A language is a two- or three-letter code, like fr.");
            await Send.ErrorsAsync(cancellation: ct);
            return;
        }

        var path = Path.Combine(LanguagePackFolder.Folder(Config), $"{language}.textes.json");
        if (!File.Exists(path))
        {
            await Send.OkAsync(new LanguageTextResponse(null), ct);
            return;
        }

        var written = File.GetLastWriteTimeUtc(path);
        if (!Cache.TryGetValue(path, out var cached) || cached.Written != written)
        {
            try
            {
                cached = (written, LanguagePacks.ParseTexts(await File.ReadAllTextAsync(path, ct)));
            }
            catch (JsonException ex)
            {
                AddError($"The {language} descriptions file is not valid JSON: {ex.Message}");
                await Send.ErrorsAsync(StatusCodes.Status500InternalServerError, ct);
                return;
            }
            Cache[path] = cached;
        }

        await Send.OkAsync(new LanguageTextResponse(cached.Texts.GetValueOrDefault(req.Id)), ct);
    }
}
