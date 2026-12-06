using System.IO;
using Microsoft.UI;
using Microsoft.UI.Windowing;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Input;
using Microsoft.Web.WebView2.Core;
using Windows.Graphics;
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
    private bool _isFullscreen;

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
            "--disable-gpu-vsync");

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

        core.AddWebResourceRequestedFilter(
            $"https://{AppHost}{VaultPrefix}*",
            CoreWebView2WebResourceContext.All);
        core.WebResourceRequested += OnWebResourceRequested;

        _vault = new GlbVault(_modelsRoot, () => WindowNative.GetWindowHandle(this));
        _vault.Initialize();

        _xinput = new XInputService();
        _bridge = new DesktopBridge(this, WebView, _vault, _xinput);
        _bridge.Attach();

        core.Navigate($"https://{AppHost}/index.html");
    }

    private async void OnWebResourceRequested(CoreWebView2 sender, CoreWebView2WebResourceRequestedEventArgs args)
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

            var file = await StorageFile.GetFileFromPathAsync(fullPath);
            var stream = await file.OpenReadAsync();
            var contentType = fullPath.EndsWith(".gltf", StringComparison.OrdinalIgnoreCase)
                ? "model/gltf+json"
                : "model/gltf-binary";
            args.Response = _environment.CreateWebResourceResponse(
                stream, 200, "OK",
                $"Content-Type: {contentType}\r\nContent-Length: {stream.Size}\r\nCache-Control: no-store\r\nAccess-Control-Allow-Origin: *");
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

    public bool IsFullscreen => _isFullscreen;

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

    public void Quit()
    {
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
        if (_isFullscreen)
        {
            args.Handled = true;
            ExitFullscreen();
        }
    }
}
