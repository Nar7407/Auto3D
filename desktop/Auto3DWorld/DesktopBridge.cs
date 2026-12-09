using System.Text.Json;
using Microsoft.Web.WebView2.Core;

namespace Auto3DWorld;

public sealed class DesktopBridge
{
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        DefaultIgnoreCondition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull,
    };

    private readonly MainWindow _window;
    private readonly Microsoft.UI.Xaml.Controls.WebView2 _webView;
    private readonly GlbVault _vault;
    private readonly XInputService _xinput;
    private readonly NativeDriveEngine _nativeDrive;
    private readonly ModelSearchService _searchService;
    private JsonElement? _telemetry;
    private bool _driveActive;

    public bool DriveActive => _driveActive;

    public DesktopBridge(
        MainWindow window,
        Microsoft.UI.Xaml.Controls.WebView2 webView,
        GlbVault vault,
        XInputService xinput,
        NativeDriveEngine nativeDrive)
    {
        _window = window;
        _webView = webView;
        _vault = vault;
        _xinput = xinput;
        _nativeDrive = nativeDrive;
        _searchService = new ModelSearchService(vault);
    }

    public void Attach()
    {
        if (_webView.CoreWebView2 is not null)
        {
            _webView.CoreWebView2.WebMessageReceived += OnWebMessageReceived;
        }

        _xinput.Input += OnControllerInput;
        _xinput.Start();
    }

    public void SendCommand(string command, object payload)
    {
        Send(new { type = "driveCommand", command, payload });
    }

    public void NotifyDriveExit()
    {
        Send(new { type = "driveExit" });
    }

    public void SendVaultModelCaptured(VaultModel model)
    {
        Send(new { type = "vaultModelCaptured", model });
    }

    public void SendRepoBrowserEvent(string eventName, object payload)
    {
        Send(new { type = "repoBrowserEvent", eventName, payload });
    }

    public void SendSearchBatchProgress(int done, int total, string currentTitle)
    {
        Send(new { type = "searchBatchProgress", done, total, currentTitle });
    }

    public Task<JsonElement?> GetTelemetryAsync()
    {
        return Task.FromResult(_telemetry?.Clone());
    }

    private void OnControllerInput(DriveInput input)
    {
        if (!_driveActive)
        {
            return;
        }

        if (_nativeDrive.IsActive)
        {
            _nativeDrive.UpdateInput(input);
            return;
        }

        _window.DispatcherQueue.TryEnqueue(() => Send(new
        {
            type = "input",
            throttle = input.Throttle,
            brake = input.Brake,
            steer = input.Steer,
            handbrake = input.Handbrake,
            gearUp = input.GearUp,
            gearDown = input.GearDown,
        }));
    }

    private void OnWebMessageReceived(CoreWebView2 sender, CoreWebView2WebMessageReceivedEventArgs args)
    {
        _ = HandleMessageAsync(args.WebMessageAsJson);
    }

    private async Task HandleMessageAsync(string json)
    {
        try
        {
            using var document = JsonDocument.Parse(json);
            var root = document.RootElement;
            if (!root.TryGetProperty("type", out var typeElement))
            {
                return;
            }

            switch (typeElement.GetString())
            {
                case "invoke":
                    await HandleInvokeAsync(root);
                    break;

                case "driveState":
                    _driveActive = GetBool(root, "active");
                    if (_driveActive)
                    {
                        var shineMode = !root.TryGetProperty("shineMode", out var sm) || sm.ValueKind != JsonValueKind.False;
                        if (GetString(root, "mode") == "range")
                        {
                            _window.EnterRangeMode(
                                GetString(root, "weaponId"),
                                GetString(root, "variantId"),
                                GetString(root, "paintHex", "#17191c"),
                                GetString(root, "caliber", "5.56x45mm NATO"),
                                (int)GetDouble(root, "capacity"),
                                GetDouble(root, "fireRateRpm"),
                                shineMode);
                            break;
                        }

                        var mapId = GetString(root, "mapId", "race_circuit");
                        var weather = GetString(root, "weather", "clear_noon");
                        var driveMode = GetString(root, "driveMode", "sport");
                        _nativeDrive.UpdateEnvironment(mapId, weather);
                        _window.EnterDriveMode(
                            GetString(root, "vehicleId"),
                            GetString(root, "variantId"),
                            GetString(root, "paintHex", "#8a8f98"),
                            mapId,
                            weather,
                            driveMode,
                            shineMode);
                    }
                    else
                    {
                        _xinput.SetRumble(0, 0);
                        _window.ExitDriveMode(notifyWeb: false);
                    }

                    break;

                case "rumble":
                    _xinput.SetRumble(GetDouble(root, "left"), GetDouble(root, "right"));
                    break;

                case "telemetry":
                    if (root.TryGetProperty("telemetry", out var telemetry))
                    {
                        _telemetry = telemetry.Clone();
                    }

                    break;

                case "fullscreen":
                    var action = GetString(root, "action", "toggle");
                    if (action == "exit")
                    {
                        _window.ExitFullscreen();
                    }
                    else if (action == "enter")
                    {
                        if (!_window.IsFullscreen)
                        {
                            _window.ToggleFullscreen();
                        }
                    }
                    else
                    {
                        _window.ToggleFullscreen();
                    }

                    break;

                case "ready":
                    Send(new { type = "native", version = "1.0.0", platform = "winui3" });
                    break;

                case "minimize":
                    _window.Minimize();
                    break;

                case "quit":
                    _window.Quit();
                    break;
            }
        }
        catch
        {
            // Malformed messages are ignored; they must never crash the host.
        }
    }

    private async Task HandleInvokeAsync(JsonElement root)
    {
        var id = GetString(root, "id");
        var method = GetString(root, "method");
        var args = root.TryGetProperty("args", out var a) && a.ValueKind == JsonValueKind.Object ? a : default;

        try
        {
            object? result = method switch
            {
                "vault.list" => await _vault.ListAsync(),
                "vault.importFiles" => await _vault.ImportFilesAsync(GetString(args, "vehicleId")),
                "vault.importFolder" => await _vault.ImportFolderAsync(GetString(args, "vehicleId")),
                "vault.delete" => await _vault.DeleteAsync(GetString(args, "id")),
                "vault.clear" => await ClearVaultAsync(),
                "vault.rename" => await _vault.RenameAsync(GetString(args, "id"), GetString(args, "label")),
                "vault.assignVehicle" => await _vault.AssignVehicleAsync(GetString(args, "id"), GetString(args, "vehicleId")),
                "vault.beginWrite" => _vault.BeginWrite(
                    GetString(args, "vehicleId"),
                    GetString(args, "fileName"),
                    args.TryGetProperty("label", out var label) && label.ValueKind == JsonValueKind.String ? label.GetString() : null,
                    GetString(args, "source", "upload"),
                    GetString(args, "kind", "vehicle")),
                "vault.appendChunk" => _vault.AppendChunk(GetString(args, "uploadId"), GetString(args, "base64")),
                "vault.finishWrite" => _vault.FinishWrite(GetString(args, "uploadId")),
                "vault.abortWrite" => AbortWrite(GetString(args, "uploadId")),
                "settings.get" => await _vault.GetSettingAsync(GetString(args, "key")),
                "settings.set" => await SetSettingAsync(GetString(args, "key"), GetString(args, "value")),
                "search.query" => await _searchService.SearchAsync(
                    GetString(args, "repo", "sketchfab"),
                    GetString(args, "query"),
                    GetString(args, "token")),
                "search.downloadBatch" => await HandleSearchBatchDownloadAsync(args),
                "repoBrowser.show" => await ShowRepoBrowserAsync(args),
                "repoBrowser.setBounds" => SetRepoBrowserBounds(args),
                "repoBrowser.hide" => HideRepoBrowser(),
                "repoBrowser.back" => RepoBrowserBack(),
                "repoBrowser.forward" => RepoBrowserForward(),
                "repoBrowser.reload" => RepoBrowserReload(),
                "drive.getTelemetry" => _telemetry?.Clone(),
                "app.fullscreen" => ToggleFullscreen(GetString(args, "action", "toggle")),
                "app.minimize" => MinimizeWindow(),
                "app.quit" => Quit(),
                _ => throw new InvalidOperationException($"Unknown bridge method: {method}"),
            };

            SendResult(id, true, result, null);
        }
        catch (Exception ex)
        {
            SendResult(id, false, null, ex.Message);
        }
    }

    private async Task<object?> HandleSearchBatchDownloadAsync(JsonElement args)
    {
        var vehicleId = GetString(args, "vehicleId", "unmatched");
        var kind = GetString(args, "kind", "vehicle");
        var token = GetString(args, "token");
        var items = new List<BatchDownloadItem>();

        if (args.ValueKind == JsonValueKind.Object &&
            args.TryGetProperty("items", out var arr) &&
            arr.ValueKind == JsonValueKind.Array)
        {
            foreach (var el in arr.EnumerateArray())
            {
                items.Add(new BatchDownloadItem(
                    Repo: GetString(el, "repo"),
                    Id: GetString(el, "id"),
                    Name: GetString(el, "name"),
                    DownloadUrl: el.TryGetProperty("downloadUrl", out var du) && du.ValueKind == JsonValueKind.String
                        ? du.GetString()
                        : null));
            }
        }

        return await _searchService.DownloadBatchAsync(
            items,
            vehicleId,
            kind,
            token,
            (done, total, title) => _window.DispatcherQueue.TryEnqueue(() => SendSearchBatchProgress(done, total, title)));
    }

    private async Task<object?> ShowRepoBrowserAsync(JsonElement args)
    {
        await _window.ShowRepoBrowserAsync(
            GetDouble(args, "x"),
            GetDouble(args, "y"),
            GetDouble(args, "width"),
            GetDouble(args, "height"),
            GetString(args, "url"),
            GetString(args, "repoId", "thingiverse"),
            GetString(args, "vehicleId", "unmatched"),
            GetString(args, "kind", "vehicle"));
        return true;
    }

    private object? SetRepoBrowserBounds(JsonElement args)
    {
        _window.SetRepoBrowserBounds(
            GetDouble(args, "x"),
            GetDouble(args, "y"),
            GetDouble(args, "width"),
            GetDouble(args, "height"));
        return true;
    }

    private object? HideRepoBrowser()
    {
        _window.HideRepoBrowser();
        return true;
    }

    private object? RepoBrowserBack()
    {
        _window.RepoBrowserGoBack();
        return true;
    }

    private object? RepoBrowserForward()
    {
        _window.RepoBrowserGoForward();
        return true;
    }

    private object? RepoBrowserReload()
    {
        _window.RepoBrowserReload();
        return true;
    }

    private async Task<object?> SetSettingAsync(string key, string value)
    {
        await _vault.SetSettingAsync(key, value);
        return true;
    }

    private async Task<object?> ClearVaultAsync()
    {
        await _vault.ClearAsync();
        return true;
    }

    private object? AbortWrite(string uploadId)
    {
        _vault.AbortWrite(uploadId);
        return true;
    }

    private object? ToggleFullscreen(string action)
    {
        if (action == "exit")
        {
            _window.ExitFullscreen();
        }
        else if (action == "enter")
        {
            if (!_window.IsFullscreen)
            {
                _window.ToggleFullscreen();
            }
        }
        else
        {
            _window.ToggleFullscreen();
        }

        return true;
    }

    private object? MinimizeWindow()
    {
        _window.Minimize();
        return true;
    }

    private object? Quit()
    {
        _window.Quit();
        return true;
    }

    private void SendResult(string id, bool ok, object? result, string? error)
    {
        Send(new { id, type = "result", ok, result, error });
    }

    private void Send(object payload)
    {
        var core = _webView.CoreWebView2;
        if (core is null)
        {
            return;
        }

        try
        {
            core.PostWebMessageAsJson(JsonSerializer.Serialize(payload, JsonOptions));
        }
        catch
        {
            // Navigation may have replaced the document; drop the message.
        }
    }

    private static string GetString(JsonElement element, string name, string fallback = "")
    {
        return element.ValueKind == JsonValueKind.Object &&
               element.TryGetProperty(name, out var value) &&
               value.ValueKind == JsonValueKind.String
            ? value.GetString() ?? fallback
            : fallback;
    }

    private static bool GetBool(JsonElement element, string name)
    {
        return element.ValueKind == JsonValueKind.Object &&
               element.TryGetProperty(name, out var value) &&
               value.ValueKind is JsonValueKind.True or JsonValueKind.False &&
               value.GetBoolean();
    }

    private static double GetDouble(JsonElement element, string name)
    {
        return element.ValueKind == JsonValueKind.Object &&
               element.TryGetProperty(name, out var value) &&
               value.ValueKind == JsonValueKind.Number &&
               value.TryGetDouble(out var number)
            ? number
            : 0;
    }
}
