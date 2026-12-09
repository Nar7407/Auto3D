using System.IO;
using System.Numerics;
using Auto3DWorld.Drive;
using Microsoft.UI;
using Microsoft.UI.Windowing;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Input;
using Microsoft.UI.Xaml.Media;
using Microsoft.UI.Xaml.Media.Imaging;
using Microsoft.Web.WebView2.Core;
using Windows.Graphics;
using Windows.Graphics.Imaging;
using Windows.Security.Cryptography;
using Windows.Storage;
using Windows.Storage.Streams;
using Windows.System;
using Windows.UI;
using WinRT.Interop;

namespace Auto3DWorld;

public sealed partial class MainWindow : Window
{
    private const string AppHost = "auto3d.local";
    private const string VaultPrefix = "/__vault/";

    private readonly string _appRoot;
    private readonly string _modelsRoot;
    private readonly string _webRoot;
    private CoreWebView2Environment? _environment;
    private GlbVault? _vault;
    private XInputService? _xinput;
    private DesktopBridge? _bridge;
    private NativeDriveEngine? _nativeDrive;
    private bool _isFullscreen;
    private NativeTelemetrySnapshot? _lastTelemetry;
    private Vector2? _gpsWaypoint;
    private long _lastMapClickTicks;
    private float _lastMapClickX;
    private float _lastMapClickY;

    public DesktopBridge? Bridge => _bridge;

    public MainWindow()
    {
        InitializeComponent();

        var local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
        _appRoot = Path.Combine(local, "Auto3DWorld");
        _modelsRoot = Path.Combine(_appRoot, "Models");
        _webRoot = ResolveWebRoot();
        Directory.CreateDirectory(_modelsRoot);
        Directory.CreateDirectory(_appRoot);

        AppWindow.Title = "Auto 3D World";
        var area = DisplayArea.GetFromWindowId(AppWindow.Id, DisplayAreaFallback.Primary);
        const int width = 1440;
        const int height = 900;
        AppWindow.MoveAndResize(new RectInt32(
            area.WorkArea.X + Math.Max(0, (area.WorkArea.Width - width) / 2),
            area.WorkArea.Y + Math.Max(0, (area.WorkArea.Height - height) / 2),
            width,
            height));

        ExtendsContentIntoTitleBar = true;
        SetTitleBar(TitleBar);

        var caption = AppWindow.TitleBar;
        caption.ExtendsContentIntoTitleBar = true;
        caption.ButtonBackgroundColor = Colors.Transparent;
        caption.ButtonInactiveBackgroundColor = Colors.Transparent;
        caption.ButtonForegroundColor = Colors.White;
        caption.ButtonInactiveForegroundColor = Color.FromArgb(255, 148, 163, 184);
        caption.ButtonHoverBackgroundColor = Color.FromArgb(40, 255, 255, 255);
        caption.ButtonHoverForegroundColor = Colors.White;
        caption.ButtonPressedBackgroundColor = Color.FromArgb(64, 255, 255, 255);
        caption.ButtonPressedForegroundColor = Colors.White;

        BuildMapPins();
        _ = LoadWorldMapAsync();
    }

    private async Task LoadWorldMapAsync()
    {
        try
        {
            var bytes = await Task.Run(WorldMapRenderer.Render);
            var buffer = CryptographicBuffer.CreateFromByteArray(bytes);
            var bitmap = SoftwareBitmap.CreateCopyFromBuffer(
                buffer,
                BitmapPixelFormat.Bgra8,
                WorldMapRenderer.Size,
                WorldMapRenderer.Size,
                BitmapAlphaMode.Premultiplied);
            var source = new SoftwareBitmapSource();
            await source.SetBitmapAsync(bitmap);
            WorldMapImage.Source = source;
            MiniMapImage.Source = source;
        }
        catch (Exception ex)
        {
            WorldMapHintText.Text = $"Map generation failed: {ex.Message}";
        }
    }

    private void BuildMapPins()
    {
        foreach (var lm in WorldMapRenderer.Landmarks)
        {
            var (x, y) = WorldToMapCanvas(lm.X, lm.Z);
            var dot = new Microsoft.UI.Xaml.Shapes.Ellipse
            {
                Width = 14,
                Height = 14,
                Fill = new SolidColorBrush(Color.FromArgb(255, (byte)(lm.Color.X * 255f), (byte)(lm.Color.Y * 255f), (byte)(lm.Color.Z * 255f))),
                Stroke = new SolidColorBrush(Colors.White),
                StrokeThickness = 1.5,
                Tag = lm,
            };
            Microsoft.UI.Xaml.Controls.ToolTipService.SetToolTip(dot, lm.Name);
            dot.PointerPressed += MapPin_PointerPressed;
            Microsoft.UI.Xaml.Controls.Canvas.SetLeft(dot, x - 7);
            Microsoft.UI.Xaml.Controls.Canvas.SetTop(dot, y - 7);
            MapPinCanvas.Children.Add(dot);
        }
    }

    private static (float X, float Y) WorldToMapCanvas(float worldX, float worldZ) =>
        (WorldMapRenderer.MapX(worldX) / WorldMapRenderer.Size * 520f,
         WorldMapRenderer.MapY(worldZ) / WorldMapRenderer.Size * 520f);

    private void UpdateMiniMap(NativeTelemetrySnapshot t)
    {
        const double scale = 1.55;
        var carX = WorldMapRenderer.MapX(t.X);
        var carY = WorldMapRenderer.MapY(t.Z);
        var angle = -t.HeadingRad * 180.0 / Math.PI;
        var rad = angle * Math.PI / 180.0;
        var cos = Math.Cos(rad);
        var sin = Math.Sin(rad);

        MiniMapTransform.ScaleX = scale;
        MiniMapTransform.ScaleY = scale;
        MiniMapTransform.Rotation = angle;
        MiniMapTransform.CenterX = 0;
        MiniMapTransform.CenterY = 0;
        MiniMapTransform.TranslateX = 78.0 - (cos * carX * scale - sin * carY * scale);
        MiniMapTransform.TranslateY = 78.0 - (sin * carX * scale + cos * carY * scale);
    }

    private void UpdateGpsLine()
    {
        if (_lastTelemetry is not { } t || _gpsWaypoint is not { } wp) return;
        var (x0, y0) = WorldToMapCanvas(t.X, t.Z);
        var (x1, y1) = WorldToMapCanvas(wp.X, wp.Y);
        WorldMapGpsGlow.X1 = x0; WorldMapGpsGlow.Y1 = y0;
        WorldMapGpsGlow.X2 = x1; WorldMapGpsGlow.Y2 = y1;
        WorldMapGpsLine.X1 = x0; WorldMapGpsLine.Y1 = y0;
        WorldMapGpsLine.X2 = x1; WorldMapGpsLine.Y2 = y1;
        WorldMapGpsMarker.Visibility = Visibility.Visible;
        Microsoft.UI.Xaml.Controls.Canvas.SetLeft(WorldMapGpsMarker, x1 - 7);
        Microsoft.UI.Xaml.Controls.Canvas.SetTop(WorldMapGpsMarker, y1 - 7);
    }

    private void SetGpsWaypoint(float worldX, float worldZ, string? name = null)
    {
        _gpsWaypoint = new Vector2(worldX, worldZ);
        UpdateGpsLine();
        if (_lastTelemetry is { } t)
        {
            var dist = Vector2.Distance(new Vector2(t.X, t.Z), _gpsWaypoint.Value);
            WorldMapHintText.Text = $"GPS: {name ?? "WAYPOINT"} · {dist:0} m · Double-click map to fast travel";
        }
    }

    private static string ResolveWebRoot()
    {
        var candidates = new[]
        {
            Path.Combine(AppContext.BaseDirectory, "dist"),
            Path.GetFullPath(Path.Combine(AppContext.BaseDirectory, "..", "..", "..", "..", "..", "..", "dist")),
        };

        foreach (var candidate in candidates)
        {
            if (File.Exists(Path.Combine(candidate, "index.html")))
            {
                return candidate;
            }
        }

        return candidates[0];
    }

    private async void RootGrid_Loaded(object sender, RoutedEventArgs e)
    {
        RootGrid.Loaded -= RootGrid_Loaded;
        await InitializeWebViewAsync();
    }

    private async Task InitializeWebViewAsync()
    {
        var userData = Path.Combine(_appRoot, "WebView2");
        Directory.CreateDirectory(userData);

        // WebView2 honors these before environment creation, which avoids relying on
        // projection-specific environment option constructors.
        Environment.SetEnvironmentVariable("WEBVIEW2_USER_DATA_FOLDER", userData);
        Environment.SetEnvironmentVariable(
            "WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS",
            "--force_high_performance_gpu " +
            "--enable-unsafe-webgpu " +
            "--ignore-gpu-blocklist " +
            "--enable-gpu-rasterization " +
            "--enable-zero-copy " +
            "--disable-frame-rate-limit " +
            "--disable-gpu-vsync " +
            "--disable-background-timer-throttling " +
            "--disable-renderer-backgrounding " +
            "--disable-backgrounding-occluded-windows");

        await WebView.EnsureCoreWebView2Async();

        var core = WebView.CoreWebView2;
        if (core is null)
        {
            return;
        }

        _environment = core.Environment;
        WebView.DefaultBackgroundColor = Color.FromArgb(255, 11, 14, 20);
        core.Settings.AreDefaultContextMenusEnabled = false;
        core.Settings.IsStatusBarEnabled = false;
        core.Settings.AreDevToolsEnabled = true;
        core.Settings.IsZoomControlEnabled = false;

        if (!File.Exists(Path.Combine(_webRoot, "index.html")))
        {
            core.NavigateToString(
                "<html><body style='background:#0b0e14;color:#f8fafc;font-family:Segoe UI;padding:40px'>" +
                "<h2>Auto 3D World</h2><p>Web build not found. Run <code>npm run build</code> and rebuild the desktop app.</p>" +
                "</body></html>");
            return;
        }

        core.SetVirtualHostNameToFolderMapping(
            AppHost,
            _webRoot,
            CoreWebView2HostResourceAccessKind.Allow);

        _vault = new GlbVault(_modelsRoot, () => WindowNative.GetWindowHandle(this));
        _vault.Initialize();

        core.SetVirtualHostNameToFolderMapping(
            "vault.auto3d.local",
            _modelsRoot,
            CoreWebView2HostResourceAccessKind.Allow);

        core.AddWebResourceRequestedFilter(
            $"https://{AppHost}{VaultPrefix}*",
            CoreWebView2WebResourceContext.All);
        core.WebResourceRequested += OnWebResourceRequested;

        _xinput = new XInputService();
        _nativeDrive = new NativeDriveEngine(DrivePanel, _vault);
        _nativeDrive.StatusChanged += OnDriveStatusChanged;
        _nativeDrive.TelemetryUpdated += OnNativeTelemetryUpdated;
        _nativeDrive.RumbleRequested += (l, r) => _xinput?.SetRumble(l, r);
        _nativeDrive.RangeUpdated += OnRangeUpdated;
        _bridge = new DesktopBridge(this, WebView, _vault, _xinput, _nativeDrive);
        _bridge.Attach();

        core.Navigate($"https://{AppHost}/index.html");
    }

    private void OnWebResourceRequested(CoreWebView2 sender, CoreWebView2WebResourceRequestedEventArgs args)
    {
        if (_environment is null || _vault is null)
        {
            return;
        }

        var deferral = args.GetDeferral();
        try
        {
            if (!_vault.TryResolveUrl(args.Request.Uri, out var fullPath))
            {
                using var forbidden = new InMemoryRandomAccessStream();
                args.Response = _environment.CreateWebResourceResponse(
                    forbidden, 403, "Forbidden",
                    "Content-Type: text/plain\r\nCache-Control: no-store");
                return;
            }

            var fs = new FileStream(fullPath, FileMode.Open, FileAccess.Read, FileShare.Read);
            var stream = fs.AsRandomAccessStream();
            var contentType = fullPath.EndsWith(".gltf", StringComparison.OrdinalIgnoreCase)
                ? "model/gltf+json"
                : "model/gltf-binary";
            args.Response = _environment.CreateWebResourceResponse(
                stream, 200, "OK",
                $"Content-Type: {contentType}\r\nContent-Length: {fs.Length}\r\nCache-Control: no-store\r\nAccess-Control-Allow-Origin: *");
        }
        catch (Exception)
        {
            using var missing = new InMemoryRandomAccessStream();
            args.Response = _environment.CreateWebResourceResponse(
                missing, 404, "Not Found",
                "Content-Type: text/plain\r\nCache-Control: no-store");
        }
        finally
        {
            deferral.Complete();
        }
    }

    private readonly HashSet<VirtualKey> _pressedKeys = new();
    private int _qualityIndex = 2; // 0=Perf, 1=High, 2=Ultra

    public bool IsFullscreen => _isFullscreen;

    public async void EnterDriveMode(
        string vehicleId,
        string variantId,
        string paintHex,
        string environment,
        string weather,
        string driveMode = "sport",
        bool shineMode = true)
    {
        if (_nativeDrive is null)
        {
            return;
        }

        _pressedKeys.Clear();
        HideRepoBrowser();
        DrivePanel.Visibility = Visibility.Visible;
        DriveHud.Visibility = Visibility.Visible;
        DrivePanel.UpdateLayout();
        RootGrid.Focus(FocusState.Programmatic);

        try
        {
            await _nativeDrive.EnterAsync(vehicleId, variantId, paintHex, environment, weather, driveMode, shineMode);
        }
        catch (Exception ex)
        {
            // No DX12 device or swapchain: fall back to the WebGL drive engine.
            System.Diagnostics.Debug.WriteLine($"Native drive unavailable: {ex}");
            ExitDriveMode(notifyWeb: false);
        }
    }

    public async void EnterRangeMode(
        string weaponId,
        string variantId,
        string paintHex,
        string caliber,
        int capacity,
        double fireRateRpm,
        bool shineMode = true)
    {
        if (_nativeDrive is null) return;

        _pressedKeys.Clear();
        HideRepoBrowser();
        DrivePanel.Visibility = Visibility.Visible;
        DriveHud.Visibility = Visibility.Collapsed;
        RangeHud.Visibility = Visibility.Visible;
        RangeWeaponText.Text = caliber;
        RangeAmmoText.Text = capacity.ToString();
        RangeCapacityText.Text = $"/ {capacity}";
        RangeHitsText.Text = "0";
        RangeLastHitText.Text = "";
        RangeFireModeText.Text = $"SEMI · {fireRateRpm:0} RPM";
        DrivePanel.UpdateLayout();
        RootGrid.Focus(FocusState.Programmatic);

        try
        {
            await _nativeDrive.EnterRangeAsync(weaponId, variantId, paintHex, caliber, capacity, fireRateRpm, shineMode);
        }
        catch (Exception ex)
        {
            System.Diagnostics.Debug.WriteLine($"Native range unavailable: {ex}");
            ExitDriveMode(notifyWeb: false);
        }
    }

    private void OnRangeUpdated(int ammo, int capacity, int hits)
    {
        DispatcherQueue.TryEnqueue(() =>
        {
            RangeAmmoText.Text = ammo.ToString();
            RangeCapacityText.Text = $"/ {capacity}";
            RangeHitsText.Text = hits.ToString();
            RangeLastHitText.Text = ammo == 0 ? "EMPTY · R TO RELOAD" : "";
        });
    }

    public void ExitDriveMode(bool notifyWeb)
    {
        _pressedKeys.Clear();
        _nativeDrive?.Exit();
        DrivePanel.Visibility = Visibility.Collapsed;
        DriveHud.Visibility = Visibility.Collapsed;
        RangeHud.Visibility = Visibility.Collapsed;

        if (notifyWeb)
        {
            _bridge?.NotifyDriveExit();
        }
    }

    private void OnNativeTelemetryUpdated(Auto3DWorld.Drive.NativeTelemetrySnapshot t)
    {
        DispatcherQueue.TryEnqueue(() =>
        {
            SpeedText.Text = $"{MathF.Round(t.SpeedKmh):0}";
            GearText.Text = t.Gear;
            SurfaceText.Text = t.SurfaceStatus;

            // Update circular Forza-style RPM arc (-225 deg to +45 deg => 135 deg to 405 deg in screen coords)
            var rpmClamped = Math.Clamp(t.RpmNorm, 0.01f, 1.0f);
            var sweepDeg = rpmClamped * 270.0;
            var endAngleRad = (135.0 + sweepDeg) * Math.PI / 180.0;
            const double cx = 118.0;
            const double cy = 118.0;
            const double radius = 100.0;
            var endX = cx + radius * Math.Cos(endAngleRad);
            var endY = cy + radius * Math.Sin(endAngleRad);
            RpmArcSegment.Point = new Windows.Foundation.Point(endX, endY);
            RpmArcSegment.IsLargeArc = sweepDeg > 180.0;

            var rpmColor = t.RpmNorm > 0.88f
                ? Color.FromArgb(255, 239, 68, 68)
                : (t.RpmNorm > 0.72f ? Color.FromArgb(255, 245, 158, 11) : Color.FromArgb(255, 34, 211, 238));
            RpmArcPath.Stroke = new Microsoft.UI.Xaml.Media.SolidColorBrush(rpmColor);

            var absActive = t.LongitudinalG < -0.35f && t.SpeedKmh > 12f;
            TcPill.Background = new Microsoft.UI.Xaml.Media.SolidColorBrush(
                t.TractionControlActive ? Color.FromArgb(210, 245, 158, 11) : Color.FromArgb(34, 255, 255, 255));
            TcText.Foreground = new Microsoft.UI.Xaml.Media.SolidColorBrush(
                t.TractionControlActive ? Colors.Black : Color.FromArgb(255, 100, 116, 139));
            AbsPill.Background = new Microsoft.UI.Xaml.Media.SolidColorBrush(
                absActive ? Color.FromArgb(210, 239, 68, 68) : Color.FromArgb(34, 255, 255, 255));
            AbsText.Foreground = new Microsoft.UI.Xaml.Media.SolidColorBrush(
                absActive ? Colors.White : Color.FromArgb(255, 100, 116, 139));

            RpmValueText.Text = $"{t.RpmText} RPM";
            DriveModeButton.Content = t.DriveMode.ToUpperInvariant();
            CameraButton.Content = $"CAM: {t.CameraMode.ToUpperInvariant()}";

            var totalDrift = t.DriftScore + t.ActiveDriftPoints;
            DriftScoreText.Text = t.ActiveDriftPoints > 0
                ? $"{totalDrift:N0} (+{t.ActiveDriftPoints})"
                : $"{totalDrift:N0} PTS";

            if (t.SpeedTrapGate is not null)
            {
                SpeedTrapBanner.Visibility = Visibility.Visible;
                SpeedTrapTitle.Text = t.SpeedTrapIsRecord
                    ? $"NEW RECORD · {t.SpeedTrapGate}"
                    : $"SPEED TRAP · {t.SpeedTrapGate}";
                SpeedTrapValue.Text = $"{t.SpeedTrapKmh:0} KM/H";
            }
            else
            {
                SpeedTrapBanner.Visibility = Visibility.Collapsed;
            }

            if (t.LaunchControlActive)
            {
                LaunchControlBadge.Visibility = Visibility.Visible;
                GForceText.Visibility = Visibility.Collapsed;
            }
            else
            {
                LaunchControlBadge.Visibility = Visibility.Collapsed;
                GForceText.Visibility = Visibility.Visible;
                GForceText.Text = $"{MathF.Abs(t.LateralG):0.0}G LAT · {t.DownforceKg:0} KG DF";
            }

            if (_nativeDrive?.ShowCollisionOverlay == true)
            {
                CollisionDebugBanner.Visibility = Visibility.Visible;
                CollisionDebugSpeedText.Text = $"SPEED: {t.SpeedKmh:0.0} KM/H";
                CollisionDebugCellsText.Text = $"SPATIAL-HASH COLLIDERS: {t.CollidersInCurrentCells}";
                CollisionDebugEventsText.Text = $"COLLISION EVENTS: {t.CollisionEventsThisFrame}";
            }
            else
            {
                CollisionDebugBanner.Visibility = Visibility.Collapsed;
            }

            // Update Corner Mini-Map & World Map Live Arrow
            _lastTelemetry = t;
            RegionNameText.Text = t.RegionName;
            var headingDeg = t.HeadingRad * 180.0 / Math.PI;
            UpdateMiniMap(t);

            if (WorldMapOverlay.Visibility == Visibility.Visible)
            {
                WorldMapCarRotate.Angle = headingDeg;
                var (mapX, mapY) = WorldToMapCanvas(t.X, t.Z);
                Microsoft.UI.Xaml.Controls.Canvas.SetLeft(WorldMapCarArrow, mapX);
                Microsoft.UI.Xaml.Controls.Canvas.SetTop(WorldMapCarArrow, mapY);
                UpdateGpsLine();
            }
        });
    }

    private void QualityPreset_Click(object sender, RoutedEventArgs e)
    {
        _qualityIndex = (_qualityIndex + 1) % 3;
        var (presetKey, label) = _qualityIndex switch
        {
            0 => ("performance", "60 FPS PERF"),
            1 => ("high", "HIGH 2K CSM"),
            _ => ("ultra", "ULTRA 4K CSM"),
        };
        QualityPresetButton.Content = label;
        _nativeDrive?.SetQualityPreset(presetKey);
        RootGrid.Focus(FocusState.Programmatic);
    }

    private void DriveMode_Click(object sender, RoutedEventArgs e)
    {
        _nativeDrive?.CycleDriveMode();
        RootGrid.Focus(FocusState.Programmatic);
    }

    private void CameraCycle_Click(object sender, RoutedEventArgs e)
    {
        _nativeDrive?.CycleCameraMode();
        RootGrid.Focus(FocusState.Programmatic);
    }

    private void RootGrid_KeyDown(object sender, KeyRoutedEventArgs e)
    {
        if (_nativeDrive?.IsActive != true) return;

        var firstPress = _pressedKeys.Add(e.Key);
        if (firstPress)
        {
            switch (e.Key)
            {
                case VirtualKey.C:
                    _nativeDrive.CycleCameraMode();
                    break;
                case VirtualKey.B:
                    _nativeDrive.CycleDriveMode();
                    break;
                case VirtualKey.M:
                    ToggleWorldMap();
                    break;
                case VirtualKey.L:
                    _nativeDrive.ToggleHeadlights();
                    break;
                case VirtualKey.R:
                    if (_nativeDrive.IsRangeMode) _nativeDrive.Reload();
                    else _nativeDrive.ResetVehicle();
                    break;
                case VirtualKey.F3:
                    var active = _nativeDrive.ToggleCollisionOverlay();
                    CollisionDebugBanner.Visibility = active ? Visibility.Visible : Visibility.Collapsed;
                    break;
            }
        }

        PushKeyboardInput();
    }

    private void ToggleWorldMap()
    {
        var opening = WorldMapOverlay.Visibility != Visibility.Visible;
        WorldMapOverlay.Visibility = opening ? Visibility.Visible : Visibility.Collapsed;
        if (opening && _lastTelemetry is { } t)
        {
            WorldMapCarRotate.Angle = t.HeadingRad * 180.0 / Math.PI;
            var (mapX, mapY) = WorldToMapCanvas(t.X, t.Z);
            Microsoft.UI.Xaml.Controls.Canvas.SetLeft(WorldMapCarArrow, mapX);
            Microsoft.UI.Xaml.Controls.Canvas.SetTop(WorldMapCarArrow, mapY);
            UpdateGpsLine();
        }
        RootGrid.Focus(FocusState.Programmatic);
    }

    private void WorldMapToggle_Click(object sender, RoutedEventArgs e) => ToggleWorldMap();

    private void WorldMapCanvas_PointerPressed(object sender, PointerRoutedEventArgs e)
    {
        var pt = e.GetCurrentPoint(WorldMapCanvas).Position;
        var now = Environment.TickCount64;
        var isDouble = now - _lastMapClickTicks < 420
                    && MathF.Abs((float)pt.X - _lastMapClickX) < 16f
                    && MathF.Abs((float)pt.Y - _lastMapClickY) < 16f;

        _lastMapClickTicks = now;
        _lastMapClickX = (float)pt.X;
        _lastMapClickY = (float)pt.Y;

        var (worldX, worldZ) = WorldMapRenderer.WorldAt(
            (float)pt.X / 520f * WorldMapRenderer.Size,
            (float)pt.Y / 520f * WorldMapRenderer.Size);

        if (isDouble)
        {
            _nativeDrive?.FastTravel(worldX, worldZ, 0f);
            _gpsWaypoint = null;
            WorldMapGpsLine.Visibility = Visibility.Collapsed;
            WorldMapGpsGlow.Visibility = Visibility.Collapsed;
            WorldMapGpsMarker.Visibility = Visibility.Collapsed;
            WorldMapOverlay.Visibility = Visibility.Collapsed;
            RootGrid.Focus(FocusState.Programmatic);
            _lastMapClickTicks = 0;
            return;
        }

        SetGpsWaypoint(worldX, worldZ);
    }

    private void MapPin_PointerPressed(object sender, PointerRoutedEventArgs e)
    {
        if (sender is FrameworkElement { Tag: WorldMapRenderer.Landmark lm })
        {
            SetGpsWaypoint(lm.X, lm.Z, lm.Name);
            e.Handled = true;
        }
    }

    private void FastTravelNw_Click(object sender, RoutedEventArgs e)
    {
        _nativeDrive?.FastTravel(-280f, 135f, MathF.PI * 0.5f);
        WorldMapOverlay.Visibility = Visibility.Collapsed;
        RootGrid.Focus(FocusState.Programmatic);
    }

    private void FastTravelNe_Click(object sender, RoutedEventArgs e)
    {
        _nativeDrive?.FastTravel(440f, 0f, MathF.PI * 0.5f);
        WorldMapOverlay.Visibility = Visibility.Collapsed;
        RootGrid.Focus(FocusState.Programmatic);
    }

    private void FastTravelSe_Click(object sender, RoutedEventArgs e)
    {
        _nativeDrive?.FastTravel(620f, -620f, MathF.PI * 0.75f);
        WorldMapOverlay.Visibility = Visibility.Collapsed;
        RootGrid.Focus(FocusState.Programmatic);
    }

    private void FastTravelSw_Click(object sender, RoutedEventArgs e)
    {
        _nativeDrive?.FastTravel(-480f, 0f, -MathF.PI * 0.5f);
        WorldMapOverlay.Visibility = Visibility.Collapsed;
        RootGrid.Focus(FocusState.Programmatic);
    }

    private void RootGrid_KeyUp(object sender, KeyRoutedEventArgs e)
    {
        if (_nativeDrive?.IsActive != true) return;
        _pressedKeys.Remove(e.Key);
        PushKeyboardInput();
    }

    private void PushKeyboardInput()
    {
        if (_nativeDrive is null) return;
        var throttle = (_pressedKeys.Contains(VirtualKey.W) || _pressedKeys.Contains(VirtualKey.Up)) ? 1.0 : 0.0;
        var brake = (_pressedKeys.Contains(VirtualKey.S) || _pressedKeys.Contains(VirtualKey.Down)) ? 1.0 : 0.0;
        var left = (_pressedKeys.Contains(VirtualKey.A) || _pressedKeys.Contains(VirtualKey.Left)) ? 1.0 : 0.0;
        var right = (_pressedKeys.Contains(VirtualKey.D) || _pressedKeys.Contains(VirtualKey.Right)) ? 1.0 : 0.0;

        _nativeDrive.UpdateKeyboardInput(new DriveInput
        {
            Throttle = throttle,
            Brake = brake,
            Steer = right - left,
            Handbrake = _pressedKeys.Contains(VirtualKey.Space),
            GearUp = _pressedKeys.Contains(VirtualKey.Shift) || _pressedKeys.Contains(VirtualKey.LeftShift) || _pressedKeys.Contains(VirtualKey.RightShift),
            GearDown = _pressedKeys.Contains(VirtualKey.Control) || _pressedKeys.Contains(VirtualKey.LeftControl) || _pressedKeys.Contains(VirtualKey.RightControl),
        });
    }

    private void OnDriveStatusChanged(DriveStatus status)
    {
        DispatcherQueue.TryEnqueue(() =>
        {
            DriveHeadline.Text = status.Headline;
            DriveStatusText.Text = status.Detail;
        });
    }

    private void DriveExit_Click(object sender, RoutedEventArgs e)
    {
        ExitDriveMode(notifyWeb: true);
    }

    private void RangeExit_Click(object sender, RoutedEventArgs e)
    {
        ExitDriveMode(notifyWeb: true);
    }

    private void RangeReload_Click(object sender, RoutedEventArgs e)
    {
        _nativeDrive?.Reload();
        RootGrid.Focus(FocusState.Programmatic);
    }

    private void DrivePanel_PointerMoved(object sender, PointerRoutedEventArgs e)
    {
        if (_nativeDrive?.IsActive != true || !_nativeDrive.IsRangeMode) return;
        var w = Math.Max(1.0, DrivePanel.ActualWidth);
        var h = Math.Max(1.0, DrivePanel.ActualHeight);
        var pt = e.GetCurrentPoint(DrivePanel).Position;
        var yaw = ((float)(pt.X / w) - 0.5f) * 1.7f;
        var pitch = -((float)(pt.Y / h) - 0.5f) * 0.8f;
        _nativeDrive.SetAim(yaw, pitch);
        if (e.GetCurrentPoint(DrivePanel).Properties.IsLeftButtonPressed)
        {
            _nativeDrive.Fire();
        }
    }

    private void DrivePanel_PointerPressed(object sender, PointerRoutedEventArgs e)
    {
        if (_nativeDrive?.IsActive != true || !_nativeDrive.IsRangeMode) return;
        var point = e.GetCurrentPoint(DrivePanel);
        if (!point.Properties.IsLeftButtonPressed) return;
        _nativeDrive.Fire();
        e.Handled = true;
    }

    public void ToggleFullscreen()
    {
        _isFullscreen = !_isFullscreen;

        if (_isFullscreen)
        {
            AppWindow.SetPresenter(AppWindowPresenterKind.FullScreen);
            TitleBar.Visibility = Visibility.Collapsed;
            TitleRow.Height = new GridLength(0);
        }
        else
        {
            AppWindow.SetPresenter(AppWindowPresenterKind.Overlapped);
            TitleBar.Visibility = Visibility.Visible;
            TitleRow.Height = new GridLength(40);
        }
    }

    public void ExitFullscreen()
    {
        if (_isFullscreen)
        {
            ToggleFullscreen();
        }
    }

    public void Minimize()
    {
        if (_isFullscreen)
        {
            ExitFullscreen();
        }

        if (AppWindow.Presenter is OverlappedPresenter overlapped)
        {
            overlapped.Minimize();
        }
    }

    private void Minimize_Click(object sender, RoutedEventArgs e)
    {
        Minimize();
    }

    public void Quit()
    {
        _nativeDrive?.Dispose();
        _nativeDrive = null;
        _xinput?.Dispose();
        Close();
    }

    private void Fullscreen_Invoked(KeyboardAccelerator sender, KeyboardAcceleratorInvokedEventArgs args)
    {
        args.Handled = true;
        ToggleFullscreen();
    }

    private void Escape_Invoked(KeyboardAccelerator sender, KeyboardAcceleratorInvokedEventArgs args)
    {
        if (WorldMapOverlay.Visibility == Visibility.Visible)
        {
            args.Handled = true;
            WorldMapOverlay.Visibility = Visibility.Collapsed;
            RootGrid.Focus(FocusState.Programmatic);
            return;
        }

        if (_nativeDrive?.IsActive == true)
        {
            args.Handled = true;
            ExitDriveMode(notifyWeb: true);
            return;
        }

        if (_isFullscreen)
        {
            args.Handled = true;
            ExitFullscreen();
        }
    }
}
