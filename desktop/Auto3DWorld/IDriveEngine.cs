using System.Text.Json;

namespace Auto3DWorld;

public sealed class DriveInput
{
    public double Throttle { get; set; }
    public double Brake { get; set; }
    public double Steer { get; set; }
    public bool Handbrake { get; set; }
    public bool GearUp { get; set; }
    public bool GearDown { get; set; }
}

/// <summary>
/// Boundary between the native shell and whichever renderer owns Drive Mode.
/// Phase 1 is <see cref="WebViewDriveEngine"/>; Phase 2 can add a DX12 implementation
/// without changing the Showroom, Garage or vault.
/// </summary>
public interface IDriveEngine
{
    Task LoadVehicleAsync(string glbUrl, string vehicleId, string variantId, string paintHex);
    Task SetEnvironmentAsync(string mapId, string timeOfDay, string weather);
    void UpdateInput(DriveInput input);
    Task SetShineModeAsync(bool enabled);
    Task<JsonElement?> GetTelemetryAsync();
}

public sealed class WebViewDriveEngine : IDriveEngine
{
    private readonly DesktopBridge _bridge;

    public WebViewDriveEngine(DesktopBridge bridge)
    {
        _bridge = bridge;
    }

    public Task LoadVehicleAsync(string glbUrl, string vehicleId, string variantId, string paintHex)
    {
        _bridge.SendCommand("LoadVehicle", new { glbUrl, vehicleId, variantId, paintHex });
        return Task.CompletedTask;
    }

    public Task SetEnvironmentAsync(string mapId, string timeOfDay, string weather)
    {
        _bridge.SendCommand("SetEnvironment", new { mapId, timeOfDay, weather });
        return Task.CompletedTask;
    }

    public void UpdateInput(DriveInput input)
    {
        _bridge.SendCommand("UpdateInput", new
        {
            throttle = input.Throttle,
            brake = input.Brake,
            steer = input.Steer,
            handbrake = input.Handbrake,
            gearUp = input.GearUp,
            gearDown = input.GearDown,
        });
    }

    public Task SetShineModeAsync(bool enabled)
    {
        _bridge.SendCommand("SetShineMode", new { enabled });
        return Task.CompletedTask;
    }

    public Task<JsonElement?> GetTelemetryAsync()
    {
        return _bridge.GetTelemetryAsync();
    }
}
