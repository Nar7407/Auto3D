using System.Diagnostics;
using System.Numerics;
using Auto3DWorld.Drive;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media;
using SharpGen.Runtime;
using Vortice.Direct3D;
using Vortice.Direct3D12;
using Vortice.DXGI;
using Vortice.Mathematics;
using WinRT;
using static Vortice.Direct3D12.D3D12;
using static Vortice.DXGI.DXGI;

namespace Auto3DWorld;

/// <summary>
/// Native DirectX 12 Drive Mode engine. Owns the D3D12 device, composition
/// swapchain, 240 Hz Pacejka physics, SharpGLTF vehicle loader, and AAA HDR
/// renderer (4-cascade CSM shadows, Nishita sky, wet asphalt reflections, ACES).
/// </summary>
public sealed class NativeDriveEngine : IDisposable
{
    private const int FrameCount = 2;
    private static readonly Format BackBufferFormat = Format.B8G8R8A8_UNorm;

    private readonly SwapChainPanel _panel;
    private readonly GlbVault _vault;
    private readonly AutoResetEvent _frameEvent = new(false);
    private readonly DrivePhysics _physics = new();
    private readonly Stopwatch _clock = Stopwatch.StartNew();

    private IDXGIFactory6? _factory;
    private ID3D12Device? _device;
    private ID3D12CommandQueue? _queue;
    private ID3D12GraphicsCommandList4? _commandList;
    private ID3D12CommandAllocator[] _allocators = Array.Empty<ID3D12CommandAllocator>();
    private ID3D12DescriptorHeap? _rtvHeap;
    private CpuDescriptorHandle _rtvStart;
    private uint _rtvStride;
    private ID3D12Resource[] _backBuffers = Array.Empty<ID3D12Resource>();
    private CpuDescriptorHandle[] _rtvHandles = Array.Empty<CpuDescriptorHandle>();
    private IDXGISwapChain3? _swapChain;
    private ID3D12Fence? _fence;
    private ulong[] _fenceValues = new ulong[FrameCount];
    private ulong _fenceCounter;
    private DriveRenderer? _renderer;

    private bool _initialized;
    private bool _sizeDirty = true;
    private DriveInput _xinputState = new();
    private DriveInput _keyboardState = new();
    private double _lastFrameTimeSec;
    private string _adapterName = "DirectX 12 GPU";
    private string _vehicleSourceName = "Procedural GT";
    private string _environment = "race_circuit";
    private string _weather = "clear_noon";
    private long _lastHudAt;

    private bool _rangeMode;
    private float _rangeYaw;
    private float _rangePitch;
    private int _rangeAmmo;
    private int _rangeCapacity = 30;
    private float _rangeFireRate = 800f;
    private double _rangeLastShotSec;
    private int _rangeHits;
    private string _rangeWeapon = "M4A1";

    public NativeDriveEngine(SwapChainPanel panel, GlbVault vault)
    {
        _panel = panel;
        _vault = vault;
        _panel.SizeChanged += OnPanelSizeChanged;
        _panel.CompositionScaleChanged += OnCompositionScaleChanged;
        CompositionTarget.Rendering += OnRendering;
        _physics.OnSkidMark = (pos, heading) => _renderer?.AddSkidMark(pos, heading);
        _physics.OnImpactSparks = pos => _renderer?.AddImpactSparks(pos);
    }

    public bool IsActive { get; private set; }
    public bool IsRangeMode => _rangeMode;

    public event Action<DriveStatus>? StatusChanged;
    internal event Action<NativeTelemetrySnapshot>? TelemetryUpdated;
    public event Action<double, double>? RumbleRequested;
    public event Action<int, int, int>? RangeUpdated;

    public DriveStatus Status { get; private set; } = new("NATIVE DX12", "Idle");

    public async Task EnterAsync(
        string vehicleId,
        string variantId,
        string paintHex,
        string mapId,
        string weather,
        string driveMode = "sport",
        bool shineMode = true)
    {
        IsActive = true;
        UpdateEnvironment(mapId, weather);
        _physics.SetDriveMode(driveMode);
        _physics.Reset();

        var wasInitialized = _initialized;
        EnsureInitialized();
        if (wasInitialized)
        {
            ResizeIfNeeded(force: false);
        }

        if (_renderer is not null)
        {
            _renderer.ShineMode = shineMode;
            _renderer.ClearSkidMarks();
        }

        Publish($"NATIVE DX12 · {_adapterName}", "Loading vehicle & world…");
        var paintLinear = PaintToLinearVec4(paintHex);
        var path = _vault.ResolveDrivePath(vehicleId, variantId);

        var (vehicleAsset, worldData) = await Task.Run(() =>
        {
            var v = GltfMeshLoader.LoadOrFallback(path, paintLinear);
            var w = DriveWorldBuilder.Build(_environment, _weather);
            return (v, w);
        });

        WaitForGpu();
        _renderer?.LoadVehicle(vehicleAsset);
        _renderer?.LoadWorld(worldData.Props);
        _physics.SetWorldColliders(worldData.Colliders, worldData.DynamicPropCount);
        _vehicleSourceName = vehicleAsset.SourceName;
        _lastFrameTimeSec = _clock.Elapsed.TotalSeconds;

        Publish($"NATIVE DX12 · {_adapterName}", $"{_vehicleSourceName} · {_environment}/{_weather}");
    }

    public async Task EnterRangeAsync(
        string weaponId,
        string variantId,
        string paintHex,
        string caliber,
        int capacity,
        double fireRateRpm,
        bool shineMode = true)
    {
        IsActive = true;
        _rangeMode = true;
        _rangeYaw = 0f;
        _rangePitch = 0f;
        _rangeCapacity = Math.Clamp(capacity > 0 ? capacity : 30, 1, 100);
        _rangeAmmo = _rangeCapacity;
        _rangeFireRate = (float)Math.Clamp(fireRateRpm > 0 ? fireRateRpm : 800.0, 60.0, 1200.0);
        _rangeHits = 0;
        _rangeLastShotSec = 0;
        _rangeWeapon = caliber;

        var wasInitialized = _initialized;
        EnsureInitialized();
        if (wasInitialized)
        {
            ResizeIfNeeded(force: false);
        }

        if (_renderer is not null)
        {
            _renderer.ShineMode = shineMode;
            _renderer.RangeMode = true;
            _renderer.RangeYaw = 0f;
            _renderer.RangePitch = 0f;
            _renderer.RangeRecoil = 0f;
        }

        Publish($"NATIVE DX12 · {_adapterName}", "Loading firing range…");
        var paintLinear = PaintToLinearVec4(paintHex);
        var path = _vault.ResolveDrivePath(weaponId, variantId);

        var (gunAsset, worldData) = await Task.Run(() =>
        {
            var g = path is null
                ? GltfMeshLoader.BuildProceduralRifle(paintLinear)
                : GltfMeshLoader.LoadOrFallback(path, paintLinear);
            var w = RangeWorldBuilder.Build();
            return (g, w);
        });

        WaitForGpu();
        _renderer?.LoadRangeGun(gunAsset);
        _renderer?.LoadWorld(worldData.Props);
        _renderer?.ClearSkidMarks();
        _lastFrameTimeSec = _clock.Elapsed.TotalSeconds;
        RaiseRange();

        Publish($"NATIVE DX12 · {_adapterName}", "FIRING RANGE · 25 / 50 / 100 M");
    }

    public void SetAim(float yaw, float pitch)
    {
        _rangeYaw = Math.Clamp(yaw, -1.1f, 1.1f);
        _rangePitch = Math.Clamp(pitch, -0.6f, 0.6f);
        if (_renderer is not null)
        {
            _renderer.RangeYaw = _rangeYaw;
            _renderer.RangePitch = _rangePitch;
        }
    }

    /// <summary>Fires one round; returns (hit, distanceMeters) or null when empty/on cooldown.</summary>
    public (bool Hit, float Distance)? Fire()
    {
        if (!_rangeMode || !IsActive) return null;
        var now = _clock.Elapsed.TotalSeconds;
        if (now - _rangeLastShotSec < 60.0 / _rangeFireRate) return null;
        if (_rangeAmmo <= 0) return null;

        _rangeLastShotSec = now;
        _rangeAmmo--;
        _renderer?.TriggerMuzzleFlash();
        if (_renderer is not null) _renderer.RangeRecoil = 1f;
        RumbleRequested?.Invoke(0.55, 0.7);

        var origin = new Vector3(0f, 1.62f, 0.35f);
        var dir = new Vector3(
            MathF.Sin(_rangeYaw) * MathF.Cos(_rangePitch),
            MathF.Sin(_rangePitch),
            MathF.Cos(_rangeYaw) * MathF.Cos(_rangePitch));

        var bestT = float.MaxValue;
        var bestIndex = -1;
        for (var d = 0; d < RangeWorldBuilder.GongDistances.Length; d++)
        {
            var distance = RangeWorldBuilder.GongDistances[d];
            var radius = distance >= 100f ? 0.62f : distance >= 50f ? 0.5f : 0.4f;
            for (var l = 0; l < RangeWorldBuilder.GongOffsets.Length; l++)
            {
                var x = RangeWorldBuilder.GongOffsets[l] * (distance >= 100f ? 1.55f : distance >= 50f ? 1.3f : 1.0f);
                var center = new Vector3(x, 1.55f, distance);
                var t = Vector3.Dot(center - origin, dir);
                if (t <= 0f) continue;
                var closest = origin + dir * t;
                if (Vector3.DistanceSquared(closest, center) > radius * radius) continue;
                if (t < bestT)
                {
                    bestT = t;
                    bestIndex = d * RangeWorldBuilder.GongOffsets.Length + l;
                }
            }
        }

        var hit = bestIndex >= 0;
        if (hit)
        {
            _rangeHits++;
            _renderer?.PulseGong(bestIndex);
        }

        RaiseRange();
        return (hit, hit ? bestT : 0f);
    }

    public void Reload()
    {
        if (!_rangeMode) return;
        _rangeAmmo = _rangeCapacity;
        RaiseRange();
    }

    private void RaiseRange() => RangeUpdated?.Invoke(_rangeAmmo, _rangeCapacity, _rangeHits);

    public void UpdateEnvironment(string mapId, string weather)
    {
        var changed = false;
        if (!string.IsNullOrWhiteSpace(mapId) && mapId != _environment)
        {
            _environment = mapId;
            changed = true;
        }
        if (!string.IsNullOrWhiteSpace(weather) && weather != _weather)
        {
            _weather = weather;
            changed = true;
        }

        _physics.SetEnvironment(_environment, _weather);
        if (changed && IsActive && _initialized)
        {
            var worldData = DriveWorldBuilder.Build(_environment, _weather);
            WaitForGpu();
            _renderer?.ClearSkidMarks();
            _renderer?.UpdateAtmosphereCubemap(_environment, _weather);
            _renderer?.LoadWorld(worldData.Props);
            _physics.SetWorldColliders(worldData.Colliders, worldData.DynamicPropCount);
            Publish($"NATIVE DX12 · {_adapterName}", $"{_vehicleSourceName} · {_environment}/{_weather}");
        }
    }

    public void SetQualityPreset(string preset)
    {
        if (_renderer is null) return;
        WaitForGpu();
        _renderer.SetQualityPreset(preset.ToLowerInvariant() switch
        {
            "performance" => DriveQualityPreset.Performance,
            "high" => DriveQualityPreset.High,
            _ => DriveQualityPreset.Ultra,
        });
    }

    public void CycleCameraMode() => _physics.CycleCameraMode();
    public void CycleDriveMode() => _physics.CycleDriveMode();
    public bool ToggleCollisionOverlay()
    {
        if (_renderer is null) return false;
        _renderer.ShowCollisionOverlay = !_renderer.ShowCollisionOverlay;
        return _renderer.ShowCollisionOverlay;
    }
    public bool ShowCollisionOverlay => _renderer?.ShowCollisionOverlay ?? false;
    public void ToggleHeadlights()
    {
        if (_renderer is not null) _renderer.HeadlightsOn = !_renderer.HeadlightsOn;
    }
    public void ResetVehicle()
    {
        _physics.Reset();
        _renderer?.ClearSkidMarks();
    }

    public void FastTravel(float x, float z, float headingRad)
    {
        _physics.TeleportTo(new Vector2(x, z), headingRad);
        _renderer?.ClearSkidMarks();
    }

    public void UpdateInput(DriveInput input)
    {
        _xinputState = input;
    }

    public void UpdateKeyboardInput(DriveInput input)
    {
        _keyboardState = input;
    }

    public void Exit()
    {
        IsActive = false;
        _rangeMode = false;
        if (_renderer is not null) _renderer.RangeMode = false;
        RumbleRequested?.Invoke(0, 0);
        Publish("NATIVE DX12", "Idle");
    }

    private void EnsureInitialized()
    {
        if (_initialized) return;

        _factory = CreateDXGIFactory2<IDXGIFactory6>(false);

        ID3D12Device? device = null;
        for (uint index = 0;
             _factory.EnumAdapterByGpuPreference(index, GpuPreference.HighPerformance, out IDXGIAdapter1? adapter).Success;
             index++)
        {
            if (adapter is null) continue;
            try
            {
                if ((adapter.Description1.Flags & AdapterFlags.Software) != AdapterFlags.None) continue;
                if (D3D12CreateDevice(adapter, FeatureLevel.Level_12_0, out device).Success)
                {
                    _adapterName = adapter.Description1.Description.Trim('\0', ' ');
                    break;
                }
            }
            finally
            {
                adapter.Dispose();
            }
        }

        if (device is null)
        {
            throw new InvalidOperationException("No Direct3D 12 capable adapter was found.");
        }

        _device = device;
        _queue = _device.CreateCommandQueue(CommandListType.Direct);
        _fence = _device.CreateFence(0);

        _allocators = new ID3D12CommandAllocator[FrameCount];
        for (var i = 0; i < _allocators.Length; i++)
        {
            _allocators[i] = _device.CreateCommandAllocator(CommandListType.Direct);
        }

        _commandList = _device.CreateCommandList<ID3D12GraphicsCommandList4>(CommandListType.Direct, _allocators[0]);
        _commandList.Close();

        _device.CreateDescriptorHeap(new DescriptorHeapDescription
        {
            Type = DescriptorHeapType.RenderTargetView,
            DescriptorCount = FrameCount,
            Flags = DescriptorHeapFlags.None,
        }, out ID3D12DescriptorHeap? rtvHeap).CheckError();
        _rtvHeap = rtvHeap ?? throw new InvalidOperationException("Could not create RTV descriptor heap.");
        _rtvStart = _rtvHeap.GetCPUDescriptorHandleForHeapStart();
        _rtvStride = _device.GetDescriptorHandleIncrementSize(DescriptorHeapType.RenderTargetView);

        _renderer = new DriveRenderer(_device, _queue!);
        _initialized = true;
        CreateSwapChain();
    }

    private void CreateSwapChain()
    {
        var (width, height) = PanelPixelSize();
        var desc = new SwapChainDescription1
        {
            Width = width,
            Height = height,
            Format = BackBufferFormat,
            BufferCount = FrameCount,
            BufferUsage = Usage.RenderTargetOutput,
            SampleDescription = SampleDescription.Default,
            Scaling = Scaling.Stretch,
            SwapEffect = SwapEffect.FlipSequential,
            AlphaMode = AlphaMode.Ignore,
            Flags = SwapChainFlags.None,
        };

        using var temp = _factory!.CreateSwapChainForComposition(_queue!, desc, null);
        _swapChain = temp.QueryInterface<IDXGISwapChain3>();

        var guid = typeof(Vortice.WinUI.ISwapChainPanelNative).GUID;
        Result result = ((IWinRTObject)_panel).NativeObject.TryAs(guid, out nint nativeHandle);
        result.CheckError();

        using var panelNative = new Vortice.WinUI.ISwapChainPanelNative(nativeHandle);
        panelNative.SetSwapChain(_swapChain).CheckError();

        _swapChain.MatrixTransform = new Matrix3x2
        {
            M11 = 1f / Math.Max(_panel.CompositionScaleX, 0.01f),
            M22 = 1f / Math.Max(_panel.CompositionScaleY, 0.01f),
        };

        CreateSizeDependentResources();
    }

    private void CreateSizeDependentResources()
    {
        _backBuffers = new ID3D12Resource[FrameCount];
        _rtvHandles = new CpuDescriptorHandle[FrameCount];

        for (var i = 0; i < FrameCount; i++)
        {
            _backBuffers[i] = _swapChain!.GetBuffer<ID3D12Resource>((uint)i);
            _rtvHandles[i] = _rtvStart.Offset(i, _rtvStride);
            _device!.CreateRenderTargetView(_backBuffers[i], null, _rtvHandles[i]);
        }

        var (w, h) = PanelPixelSize();
        _renderer?.Resize(w, h);
    }

    private void ResizeIfNeeded(bool force)
    {
        if (_swapChain is null || _device is null) return;

        var (width, height) = PanelPixelSize();
        if (width == 0 || height == 0) return;

        var desc = _swapChain.Description1;
        if (!force && desc.Width == width && desc.Height == height) return;

        WaitForGpu();
        foreach (var buffer in _backBuffers) buffer.Dispose();

        _swapChain.ResizeBuffers(FrameCount, width, height, BackBufferFormat, SwapChainFlags.None).CheckError();
        CreateSizeDependentResources();

        _swapChain.MatrixTransform = new Matrix3x2
        {
            M11 = 1f / Math.Max(_panel.CompositionScaleX, 0.01f),
            M22 = 1f / Math.Max(_panel.CompositionScaleY, 0.01f),
        };
    }

    private (uint Width, uint Height) PanelPixelSize()
    {
        var scaleX = Math.Max(_panel.CompositionScaleX, 0.01f);
        var scaleY = Math.Max(_panel.CompositionScaleY, 0.01f);
        var width = (uint)Math.Max(1, Math.Round(_panel.ActualWidth * scaleX));
        var height = (uint)Math.Max(1, Math.Round(_panel.ActualHeight * scaleY));
        return (width, height);
    }

    private void OnRendering(object? sender, object e)
    {
        if (!IsActive || !_initialized || _swapChain is null || _device is null || _renderer is null) return;

        if (_sizeDirty)
        {
            _sizeDirty = false;
            ResizeIfNeeded(force: false);
        }

        try
        {
            var now = _clock.Elapsed.TotalSeconds;
            var dt = _lastFrameTimeSec > 0 ? Math.Clamp(now - _lastFrameTimeSec, 0.001, 0.05) : 1.0 / 60.0;
            _lastFrameTimeSec = now;

            var mergedInput = new DriveInput
            {
                Throttle = Math.Max(_xinputState.Throttle, _keyboardState.Throttle),
                Brake = Math.Max(_xinputState.Brake, _keyboardState.Brake),
                Steer = Math.Abs(_xinputState.Steer) > Math.Abs(_keyboardState.Steer) ? _xinputState.Steer : _keyboardState.Steer,
                Handbrake = _xinputState.Handbrake || _keyboardState.Handbrake,
                GearUp = _xinputState.GearUp || _keyboardState.GearUp,
                GearDown = _xinputState.GearDown || _keyboardState.GearDown,
            };

            NativeTelemetrySnapshot telemetry;
            if (_rangeMode)
            {
                if (mergedInput.Throttle > 0.35f || mergedInput.Brake > 0.35f) Fire();
                telemetry = BuildRangeTelemetry();
            }
            else
            {
                _physics.Step(dt, mergedInput);
                telemetry = _physics.BuildTelemetry();
            }

            RenderFrame(telemetry, dt);
            var removed = _device.DeviceRemovedReason;
            if (removed.Failure)
            {
                Publish("NATIVE DX12 ERROR", $"DeviceRemoved: 0x{removed.Code:X8}");
                IsActive = false;
                return;
            }

            if (!_rangeMode)
            {
                RumbleRequested?.Invoke(telemetry.RumbleLeft, telemetry.RumbleRight);

                if (Environment.TickCount64 - _lastHudAt > 33)
                {
                    _lastHudAt = Environment.TickCount64;
                    TelemetryUpdated?.Invoke(telemetry);
                }
            }
            else
            {
                RumbleRequested?.Invoke(0, 0);
            }
        }
        catch (Exception ex)
        {
            IsActive = false;
            RumbleRequested?.Invoke(0, 0);
            Publish("NATIVE DX12", $"Render stopped: {ex.Message}");
        }
    }

    private NativeTelemetrySnapshot BuildRangeTelemetry() => new(
        0f, 0f, "SAFE", 0f, "0", "STEEL TARGETS", 0f, false,
        0f, 0.35f, 0f, 0f, 0f, 0f, 0f, 0f, 0f, 0f,
        false, false, 0f, "range", "range_bay", "clear_noon", "range",
        0, 0, false, null, 0f, false, 0f, 0f, 0f, 0f,
        0, 0, false, "Tactical Range");

    private void RenderFrame(NativeTelemetrySnapshot telemetry, double dt)
    {
        var index = (int)_swapChain!.CurrentBackBufferIndex;

        if (_fence!.CompletedValue < _fenceValues[index])
        {
            _fence.SetEventOnCompletion(_fenceValues[index], _frameEvent).CheckError();
            _frameEvent.WaitOne();
        }

        _allocators[index].Reset();
        _commandList!.Reset(_allocators[index]);

        _renderer!.Render(
            _commandList,
            index,
            _rtvHandles[index],
            _backBuffers[index],
            telemetry,
            dt,
            _physics.DynamicProps,
            _physics.Colliders,
            _physics.CollidingIndices);

        _commandList.Close();
        _queue!.ExecuteCommandList(_commandList);
        _swapChain.Present(1, PresentFlags.None).CheckError();

        _fenceValues[index] = ++_fenceCounter;
        _queue.Signal(_fence, _fenceValues[index]);
    }

    private void WaitForGpu()
    {
        if (_queue is null || _fence is null) return;
        var value = ++_fenceCounter;
        _queue.Signal(_fence, value).CheckError();
        _fence.SetEventOnCompletion(value, _frameEvent).CheckError();
        _frameEvent.WaitOne();

        for (var i = 0; i < _fenceValues.Length; i++) _fenceValues[i] = value;
    }

    private void OnPanelSizeChanged(object sender, SizeChangedEventArgs e) => _sizeDirty = true;
    private void OnCompositionScaleChanged(SwapChainPanel sender, object args) => _sizeDirty = true;

    private void Publish(string headline, string detail)
    {
        Status = new DriveStatus(headline, detail);
        StatusChanged?.Invoke(Status);
    }

    private static Vector4 PaintToLinearVec4(string hex)
    {
        var clean = (hex ?? string.Empty).Trim().TrimStart('#');
        if (clean.Length < 6 ||
            !byte.TryParse(clean.AsSpan(0, 2), System.Globalization.NumberStyles.HexNumber, null, out var r) ||
            !byte.TryParse(clean.AsSpan(2, 2), System.Globalization.NumberStyles.HexNumber, null, out var g) ||
            !byte.TryParse(clean.AsSpan(4, 2), System.Globalization.NumberStyles.HexNumber, null, out var b))
        {
            return new Vector4(0.45f, 0.48f, 0.54f, 1f);
        }

        static float SrgbToLinear(byte c)
        {
            var s = c / 255f;
            return MathF.Pow(s, 2.2f);
        }

        return new Vector4(SrgbToLinear(r), SrgbToLinear(g), SrgbToLinear(b), 1f);
    }

    public void Dispose()
    {
        IsActive = false;
        CompositionTarget.Rendering -= OnRendering;
        _panel.SizeChanged -= OnPanelSizeChanged;
        _panel.CompositionScaleChanged -= OnCompositionScaleChanged;

        if (_initialized)
        {
            try { WaitForGpu(); } catch { }
        }

        if (_swapChain is not null)
        {
            var guid = typeof(Vortice.WinUI.ISwapChainPanelNative).GUID;
            try
            {
                ((IWinRTObject)_panel).NativeObject.TryAs(guid, out nint nativeHandle);
                using var panelNative = new Vortice.WinUI.ISwapChainPanelNative(nativeHandle);
                panelNative.SetSwapChain(null);
            }
            catch { }
        }

        _renderer?.Dispose();
        foreach (var buffer in _backBuffers) buffer.Dispose();
        foreach (var allocator in _allocators) allocator.Dispose();

        _commandList?.Dispose();
        _rtvHeap?.Dispose();
        _fence?.Dispose();
        _swapChain?.Dispose();
        _queue?.Dispose();
        _device?.Dispose();
        _factory?.Dispose();
        _frameEvent.Dispose();
    }
}

public sealed record DriveStatus(string Headline, string Detail);
