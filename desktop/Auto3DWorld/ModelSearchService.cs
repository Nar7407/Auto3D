using System.IO;
using System.Net;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace Auto3DWorld;

public sealed record SearchModelCard(
    string Repo,
    string Id,
    string Name,
    string Author,
    string Username,
    string License,
    int FaceCount,
    string ThumbnailUrl,
    string ViewerUrl,
    string? DownloadUrl);

public sealed record BatchDownloadItem(
    string Repo,
    string Id,
    string Name,
    string? DownloadUrl);

public sealed record BatchDownloadResult(
    int Succeeded,
    int Failed,
    List<VaultModel> Models,
    List<string> Errors);

/// <summary>
/// Native C# HttpClient search & batch-download provider for Poly Haven, Poly Pizza, and Sketchfab.
/// </summary>
public sealed class ModelSearchService
{
    private static readonly HttpClient Http = CreateHttpClient();
    private readonly GlbVault _vault;
    private readonly SemaphoreSlim _polyHavenLock = new(1, 1);
    private List<(string Id, string Name, string Authors, string SearchText)>? _polyHavenCache;

    public ModelSearchService(GlbVault vault)
    {
        _vault = vault;
    }

    private static HttpClient CreateHttpClient()
    {
        var handler = new HttpClientHandler
        {
            AutomaticDecompression = DecompressionMethods.All,
        };
        var client = new HttpClient(handler)
        {
            Timeout = TimeSpan.FromSeconds(45),
        };
        client.DefaultRequestHeaders.UserAgent.ParseAdd("Auto3DWorld/1.0 (WinUI3 Desktop)");
        return client;
    }

    public async Task<List<SearchModelCard>> SearchAsync(
        string repo,
        string query,
        string? sketchfabToken = null,
        CancellationToken ct = default)
    {
        return repo.ToLowerInvariant() switch
        {
            "polyhaven" => await SearchPolyHavenAsync(query, ct),
            "polypizza" => await SearchPolyPizzaAsync(query, ct),
            "sketchfab" => await SearchSketchfabAsync(query, sketchfabToken, ct),
            _ => throw new NotSupportedException($"Repository '{repo}' uses the embedded WebView2 browser."),
        };
    }

    public async Task<BatchDownloadResult> DownloadBatchAsync(
        IReadOnlyList<BatchDownloadItem> items,
        string vehicleId,
        string kind,
        string? sketchfabToken,
        Action<int, int, string>? onProgress = null,
        CancellationToken ct = default)
    {
        var models = new List<VaultModel>();
        var errors = new List<string>();
        var succeeded = 0;
        var failed = 0;

        for (var i = 0; i < items.Count; i++)
        {
            ct.ThrowIfCancellationRequested();
            var item = items[i];
            onProgress?.Invoke(i, items.Count, item.Name);

            try
            {
                var model = await DownloadSingleAsync(item, vehicleId, kind, sketchfabToken, ct);
                models.Add(model);
                succeeded++;
            }
            catch (Exception ex)
            {
                failed++;
                errors.Add($"{item.Name}: {ex.Message}");
            }

            onProgress?.Invoke(i + 1, items.Count, item.Name);
        }

        return new BatchDownloadResult(succeeded, failed, models, errors);
    }

    private async Task<VaultModel> DownloadSingleAsync(
        BatchDownloadItem item,
        string vehicleId,
        string kind,
        string? sketchfabToken,
        CancellationToken ct)
    {
        var tempDir = Path.Combine(Path.GetTempPath(), "Auto3DWorld_DL_" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(tempDir);
        try
        {
            string glbPath;
            var safeLabel = string.IsNullOrWhiteSpace(item.Name)
                ? item.Id
                : item.Name.Trim();
            if (safeLabel.Length > 32)
            {
                safeLabel = safeLabel[..32].Trim();
            }

            switch (item.Repo.ToLowerInvariant())
            {
                case "polyhaven":
                    glbPath = await DownloadPolyHavenGlbAsync(item.Id, tempDir, ct);
                    break;

                case "polypizza":
                {
                    var url = item.DownloadUrl;
                    if (string.IsNullOrWhiteSpace(url))
                    {
                        throw new InvalidOperationException("Missing Poly Pizza .glb download URL.");
                    }

                    glbPath = Path.Combine(tempDir, $"{SanitizeFileStem(item.Id)}.glb");
                    await DownloadFileAsync(url, glbPath, headers: null, ct);
                    EnsureValidGlbHeader(glbPath);
                    break;
                }

                case "sketchfab":
                    glbPath = await DownloadSketchfabGlbAsync(item.Id, sketchfabToken, tempDir, ct);
                    break;

                default:
                    throw new NotSupportedException($"Direct download not supported for {item.Repo}");
            }

            return await _vault.ImportPathAsync(glbPath, vehicleId, item.Repo.ToLowerInvariant(), safeLabel, kind);
        }
        finally
        {
            try { Directory.Delete(tempDir, recursive: true); } catch { }
        }
    }

    private async Task<List<SearchModelCard>> SearchPolyHavenAsync(string query, CancellationToken ct)
    {
        var catalog = await GetPolyHavenCatalogAsync(ct);
        var tokens = (query ?? string.Empty)
            .Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Select(t => t.ToLowerInvariant())
            .ToArray();

        IEnumerable<(string Id, string Name, string Authors, string SearchText)> matches = catalog;
        if (tokens.Length > 0)
        {
            matches = catalog.Where(entry => tokens.All(t => entry.SearchText.Contains(t, StringComparison.Ordinal)));
        }

        return matches
            .Take(24)
            .Select(entry => new SearchModelCard(
                Repo: "polyhaven",
                Id: entry.Id,
                Name: entry.Name,
                Author: entry.Authors,
                Username: entry.Authors,
                License: "CC0",
                FaceCount: 0,
                ThumbnailUrl: $"https://cdn.polyhaven.com/asset_img/thumbs/{Uri.EscapeDataString(entry.Id)}.png?width=320",
                ViewerUrl: $"https://polyhaven.com/a/{Uri.EscapeDataString(entry.Id)}",
                DownloadUrl: null))
            .ToList();
    }

    private async Task<List<(string Id, string Name, string Authors, string SearchText)>> GetPolyHavenCatalogAsync(CancellationToken ct)
    {
        if (_polyHavenCache is not null)
        {
            return _polyHavenCache;
        }

        await _polyHavenLock.WaitAsync(ct);
        try
        {
            if (_polyHavenCache is not null)
            {
                return _polyHavenCache;
            }

            using var res = await Http.GetAsync("https://api.polyhaven.com/assets?t=models", ct);
            res.EnsureSuccessStatusCode();
            await using var stream = await res.Content.ReadAsStreamAsync(ct);
            using var doc = await JsonDocument.ParseAsync(stream, cancellationToken: ct);

            var list = new List<(string Id, string Name, string Authors, string SearchText)>();
            foreach (var prop in doc.RootElement.EnumerateObject())
            {
                var id = prop.Name;
                var obj = prop.Value;
                var name = obj.TryGetProperty("name", out var n) && n.ValueKind == JsonValueKind.String
                    ? n.GetString() ?? id
                    : id;

                var authorList = new List<string>();
                if (obj.TryGetProperty("authors", out var authors) && authors.ValueKind == JsonValueKind.Object)
                {
                    foreach (var a in authors.EnumerateObject())
                    {
                        authorList.Add(a.Name);
                    }
                }

                var tags = new List<string>();
                if (obj.TryGetProperty("tags", out var tArr) && tArr.ValueKind == JsonValueKind.Array)
                {
                    foreach (var t in tArr.EnumerateArray())
                    {
                        if (t.ValueKind == JsonValueKind.String) tags.Add(t.GetString() ?? "");
                    }
                }
                if (obj.TryGetProperty("categories", out var cArr) && cArr.ValueKind == JsonValueKind.Array)
                {
                    foreach (var c in cArr.EnumerateArray())
                    {
                        if (c.ValueKind == JsonValueKind.String) tags.Add(c.GetString() ?? "");
                    }
                }

                var authorStr = authorList.Count > 0 ? string.Join(", ", authorList) : "Poly Haven";
                var searchText = $"{id} {name} {authorStr} {string.Join(' ', tags)}".ToLowerInvariant();
                list.Add((id, name, authorStr, searchText));
            }

            _polyHavenCache = list;
            return list;
        }
        finally
        {
            _polyHavenLock.Release();
        }
    }

    private static async Task<string> DownloadPolyHavenGlbAsync(string assetId, string tempDir, CancellationToken ct)
    {
        using var res = await Http.GetAsync($"https://api.polyhaven.com/files/{Uri.EscapeDataString(assetId)}", ct);
        res.EnsureSuccessStatusCode();
        await using var stream = await res.Content.ReadAsStreamAsync(ct);
        using var doc = await JsonDocument.ParseAsync(stream, cancellationToken: ct);

        if (!doc.RootElement.TryGetProperty("gltf", out var gltfRoot) || gltfRoot.ValueKind != JsonValueKind.Object)
        {
            throw new InvalidOperationException("Poly Haven asset has no glTF/GLB files.");
        }

        JsonElement? chosenRes = null;
        foreach (var resKey in new[] { "1k", "2k", "4k" })
        {
            if (gltfRoot.TryGetProperty(resKey, out var candidate) && candidate.ValueKind == JsonValueKind.Object)
            {
                chosenRes = candidate;
                break;
            }
        }
        if (chosenRes is null)
        {
            foreach (var prop in gltfRoot.EnumerateObject())
            {
                if (prop.Value.ValueKind == JsonValueKind.Object)
                {
                    chosenRes = prop.Value;
                    break;
                }
            }
        }

        if (chosenRes is not { } resObj)
        {
            throw new InvalidOperationException("Poly Haven asset has no usable glTF resolution.");
        }

        var outGlb = Path.Combine(tempDir, $"{SanitizeFileStem(assetId)}.glb");
        if (resObj.TryGetProperty("glb", out var glbInfo) &&
            glbInfo.TryGetProperty("url", out var glbUrlEl) &&
            glbUrlEl.GetString() is { Length: > 0 } glbUrl)
        {
            await DownloadFileAsync(glbUrl, outGlb, headers: null, ct);
            EnsureValidGlbHeader(outGlb);
            return outGlb;
        }

        if (resObj.TryGetProperty("gltf", out var gltfInfo) &&
            gltfInfo.TryGetProperty("url", out var gltfUrlEl) &&
            gltfUrlEl.GetString() is { Length: > 0 } gltfUrl)
        {
            var packDir = Path.Combine(tempDir, "pack");
            Directory.CreateDirectory(packDir);
            var gltfPath = Path.Combine(packDir, $"{SanitizeFileStem(assetId)}.gltf");
            await DownloadFileAsync(gltfUrl, gltfPath, headers: null, ct);

            if (gltfInfo.TryGetProperty("include", out var includeObj) && includeObj.ValueKind == JsonValueKind.Object)
            {
                foreach (var inc in includeObj.EnumerateObject())
                {
                    if (!inc.Value.TryGetProperty("url", out var incUrlEl)) continue;
                    var incUrl = incUrlEl.GetString();
                    if (string.IsNullOrWhiteSpace(incUrl)) continue;

                    var rel = inc.Name.Replace('/', Path.DirectorySeparatorChar).TrimStart(Path.DirectorySeparatorChar);
                    var dest = Path.GetFullPath(Path.Combine(packDir, rel));
                    if (!dest.StartsWith(packDir, StringComparison.OrdinalIgnoreCase)) continue;
                    Directory.CreateDirectory(Path.GetDirectoryName(dest)!);
                    await DownloadFileAsync(incUrl, dest, headers: null, ct);
                }
            }

            ModelConverter.ConvertGltfToGlb(gltfPath, outGlb);
            return outGlb;
        }

        throw new InvalidOperationException("Poly Haven glTF entry had no download URL.");
    }

    private static async Task<List<SearchModelCard>> SearchPolyPizzaAsync(string query, CancellationToken ct)
    {
        var q = (query ?? string.Empty).Trim();
        var url = string.IsNullOrEmpty(q)
            ? "https://poly.pizza/explore"
            : $"https://poly.pizza/search/{Uri.EscapeDataString(q)}";

        using var res = await Http.GetAsync(url, ct);
        res.EnsureSuccessStatusCode();
        var html = await res.Content.ReadAsStringAsync(ct);

        var cards = new List<SearchModelCard>();
        var seen = new HashSet<string>(StringComparer.Ordinal);
        var regex = new Regex(
            @"<a\s+href=""/m/([^""]+)""[^>]*>.*?title=""([^""]*)"".*?src=""(https://static\.poly\.pizza/([a-f0-9-]+)\.webp)""",
            RegexOptions.Singleline | RegexOptions.IgnoreCase);

        foreach (Match m in regex.Matches(html))
        {
            var modelId = m.Groups[1].Value.Trim();
            if (!seen.Add(modelId)) continue;

            var title = WebUtility.HtmlDecode(m.Groups[2].Value).Trim();
            if (string.IsNullOrEmpty(title)) title = $"Poly Pizza {modelId}";
            var thumbUrl = m.Groups[3].Value.Trim();
            var uuid = m.Groups[4].Value.Trim();

            cards.Add(new SearchModelCard(
                Repo: "polypizza",
                Id: modelId,
                Name: title,
                Author: "Poly Pizza",
                Username: "polypizza",
                License: "CC-BY / Free",
                FaceCount: 0,
                ThumbnailUrl: thumbUrl,
                ViewerUrl: $"https://poly.pizza/m/{modelId}",
                DownloadUrl: $"https://static.poly.pizza/{uuid}.glb"));

            if (cards.Count >= 24) break;
        }

        return cards;
    }

    private static async Task<List<SearchModelCard>> SearchSketchfabAsync(
        string query,
        string? sketchfabToken,
        CancellationToken ct)
    {
        var q = (query ?? string.Empty).Trim();
        var url = $"https://api.sketchfab.com/v3/search?type=models&downloadable=true&q={Uri.EscapeDataString(q)}&count=24";

        using var req = new HttpRequestMessage(HttpMethod.Get, url);
        if (!string.IsNullOrWhiteSpace(sketchfabToken))
        {
            req.Headers.Authorization = new AuthenticationHeaderValue("Token", sketchfabToken.Trim());
        }

        using var res = await Http.SendAsync(req, ct);
        res.EnsureSuccessStatusCode();
        await using var stream = await res.Content.ReadAsStreamAsync(ct);
        using var doc = await JsonDocument.ParseAsync(stream, cancellationToken: ct);

        var cards = new List<SearchModelCard>();
        if (!doc.RootElement.TryGetProperty("results", out var results) || results.ValueKind != JsonValueKind.Array)
        {
            return cards;
        }

        foreach (var item in results.EnumerateArray())
        {
            var uid = item.TryGetProperty("uid", out var u) ? u.GetString() ?? "" : "";
            if (string.IsNullOrEmpty(uid)) continue;

            var name = item.TryGetProperty("name", out var n) ? n.GetString() ?? "Sketchfab Model" : "Sketchfab Model";
            var faceCount = item.TryGetProperty("faceCount", out var fc) && fc.TryGetInt32(out var fcVal) ? fcVal : 0;

            var author = "Sketchfab Creator";
            var username = "sketchfab";
            if (item.TryGetProperty("user", out var user) && user.ValueKind == JsonValueKind.Object)
            {
                if (user.TryGetProperty("displayName", out var dn) && dn.GetString() is { Length: > 0 } dnStr)
                    author = dnStr;
                if (user.TryGetProperty("username", out var un) && un.GetString() is { Length: > 0 } unStr)
                    username = unStr;
            }

            var license = "CC Attribution";
            if (item.TryGetProperty("license", out var lic) && lic.ValueKind == JsonValueKind.Object &&
                lic.TryGetProperty("label", out var licLabel) && licLabel.GetString() is { Length: > 0 } licStr)
            {
                license = licStr;
            }

            var viewerUrl = item.TryGetProperty("viewerUrl", out var vu) && vu.GetString() is { Length: > 0 } vuStr
                ? vuStr
                : $"https://sketchfab.com/3d-models/{uid}";

            var thumbUrl = "";
            if (item.TryGetProperty("thumbnails", out var thumbs) &&
                thumbs.TryGetProperty("images", out var imgs) &&
                imgs.ValueKind == JsonValueKind.Array)
            {
                foreach (var img in imgs.EnumerateArray())
                {
                    if (img.TryGetProperty("url", out var iUrl) && iUrl.GetString() is { Length: > 0 } iUrlStr)
                    {
                        thumbUrl = iUrlStr;
                        if (img.TryGetProperty("width", out var w) && w.TryGetInt32(out var wVal) && wVal >= 256 && wVal <= 720)
                        {
                            break;
                        }
                    }
                }
            }

            cards.Add(new SearchModelCard(
                Repo: "sketchfab",
                Id: uid,
                Name: name,
                Author: author,
                Username: username,
                License: license,
                FaceCount: faceCount,
                ThumbnailUrl: thumbUrl,
                ViewerUrl: viewerUrl,
                DownloadUrl: null));
        }

        return cards;
    }

    private static async Task<string> DownloadSketchfabGlbAsync(
        string uid,
        string? sketchfabToken,
        string tempDir,
        CancellationToken ct)
    {
        var token = (sketchfabToken ?? string.Empty).Trim();
        if (string.IsNullOrEmpty(token))
        {
            throw new InvalidOperationException("Add a free Sketchfab Personal API Token (sketchfab.com/settings/password) to download Sketchfab .glb models.");
        }

        using var req = new HttpRequestMessage(HttpMethod.Get, $"https://api.sketchfab.com/v3/models/{Uri.EscapeDataString(uid)}/download");
        req.Headers.Authorization = new AuthenticationHeaderValue("Token", token);

        using var res = await Http.SendAsync(req, ct);
        if (!res.IsSuccessStatusCode)
        {
            throw new InvalidOperationException($"Sketchfab download API returned {(int)res.StatusCode}.");
        }

        await using var stream = await res.Content.ReadAsStreamAsync(ct);
        using var doc = await JsonDocument.ParseAsync(stream, cancellationToken: ct);

        string? dlUrl = null;
        var isZip = false;
        if (doc.RootElement.TryGetProperty("glb", out var glb) &&
            glb.TryGetProperty("url", out var glbUrl) &&
            glbUrl.GetString() is { Length: > 0 } glbStr)
        {
            dlUrl = glbStr;
        }
        else if (doc.RootElement.TryGetProperty("gltf", out var gltf) &&
                 gltf.TryGetProperty("url", out var gltfUrl) &&
                 gltfUrl.GetString() is { Length: > 0 } gltfStr)
        {
            dlUrl = gltfStr;
            isZip = true;
        }

        if (string.IsNullOrEmpty(dlUrl))
        {
            throw new InvalidOperationException("This Sketchfab model does not provide a .glb or .gltf archive.");
        }

        var outGlb = Path.Combine(tempDir, $"{SanitizeFileStem(uid)}.glb");
        if (!isZip)
        {
            await DownloadFileAsync(dlUrl, outGlb, headers: null, ct);
            EnsureValidGlbHeader(outGlb);
            return outGlb;
        }

        var zipPath = Path.Combine(tempDir, $"{SanitizeFileStem(uid)}.zip");
        await DownloadFileAsync(dlUrl, zipPath, headers: null, ct);
        ModelConverter.ConvertToGlb(zipPath, outGlb);
        return outGlb;
    }

    private static async Task DownloadFileAsync(
        string url,
        string destPath,
        IDictionary<string, string>? headers,
        CancellationToken ct)
    {
        using var req = new HttpRequestMessage(HttpMethod.Get, url);
        if (headers is not null)
        {
            foreach (var kv in headers)
            {
                req.Headers.TryAddWithoutValidation(kv.Key, kv.Value);
            }
        }

        using var res = await Http.SendAsync(req, HttpCompletionOption.ResponseHeadersRead, ct);
        res.EnsureSuccessStatusCode();
        await using var src = await res.Content.ReadAsStreamAsync(ct);
        await using var dst = new FileStream(destPath, FileMode.Create, FileAccess.Write, FileShare.None);
        await src.CopyToAsync(dst, ct);
    }

    private static void EnsureValidGlbHeader(string glbPath)
    {
        var header = new byte[4];
        using var fs = File.OpenRead(glbPath);
        if (fs.Read(header, 0, 4) < 4 ||
            header[0] != (byte)'g' ||
            header[1] != (byte)'l' ||
            header[2] != (byte)'T' ||
            header[3] != (byte)'F')
        {
            throw new InvalidDataException("Downloaded file was not a valid .glb binary.");
        }
    }

    private static string SanitizeFileStem(string raw)
    {
        var chars = raw.Select(c => char.IsLetterOrDigit(c) || c == '-' || c == '_' ? c : '_').ToArray();
        var s = new string(chars).Trim('_');
        return string.IsNullOrEmpty(s) ? "model" : s;
    }
}
