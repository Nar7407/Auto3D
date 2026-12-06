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
    private JsonElement? _telemetry;
    private bool _driveActive;

    public bool DriveActive => _driveActive;

    public DesktopBridge(
        MainWindow window,
        Microsoft.UI.Xaml.Controls.WebView2 webView,
        GlbVault vault,
        XInputService xinput)
    {
        _window = window;
        _webView = webView;
        _vault = vault;
        _xinput = xinput;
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
                    if (!_driveActive)
                    {
                        _xinput.SetRumble(0, 0);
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
                    GetString(args, "source", "upload")),
                "vault.appendChunk" => _vault.AppendChunk(GetString(args, "uploadId"), GetString(args, "base64")),
                "vault.finishWrite" => _vault.FinishWrite(GetString(args, "uploadId")),
                "vault.abortWrite" => AbortWrite(GetString(args, "uploadId")),
                "drive.getTelemetry" => _telemetry?.Clone(),
                "app.fullscreen" => ToggleFullscreen(GetString(args, "action", "toggle")),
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
