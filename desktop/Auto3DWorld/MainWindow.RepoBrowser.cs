using System.IO;
using Microsoft.UI.Xaml;
using Microsoft.Web.WebView2.Core;
using Windows.UI;

namespace Auto3DWorld;

public sealed partial class MainWindow
{
    private bool _repoBrowserInitialized;
    private bool _repoBrowserInitializing;
    private string _activeRepoId = "thingiverse";
    private string _activeRepoVehicleId = "unmatched";
    private string _activeRepoKind = "vehicle";
    private string? _lastRepoNavUrl;

    public async Task ShowRepoBrowserAsync(
        double x,
        double y,
        double width,
        double height,
        string url,
        string repoId,
        string vehicleId,
        string kind)
    {
        _activeRepoId = string.IsNullOrWhiteSpace(repoId) ? "thingiverse" : repoId;
        _activeRepoVehicleId = string.IsNullOrWhiteSpace(vehicleId) ? "unmatched" : vehicleId;
        _activeRepoKind = kind == "gun" ? "gun" : "vehicle";

        ApplyRepoBrowserBounds(x, y, width, height);
        RepoBrowserWebView.Visibility = Visibility.Visible;

        await EnsureRepoBrowserInitializedAsync();
        if (RepoBrowserWebView.CoreWebView2 is null)
        {
            return;
        }

        if (!string.IsNullOrWhiteSpace(url) && !string.Equals(_lastRepoNavUrl, url, StringComparison.Ordinal))
        {
            _lastRepoNavUrl = url;
            RepoBrowserWebView.CoreWebView2.Navigate(url);
        }
    }

    public void SetRepoBrowserBounds(double x, double y, double width, double height)
    {
        ApplyRepoBrowserBounds(x, y, width, height);
    }

    public void HideRepoBrowser()
    {
        RepoBrowserWebView.Visibility = Visibility.Collapsed;
    }

    public void RepoBrowserGoBack()
    {
        if (RepoBrowserWebView.CoreWebView2?.CanGoBack == true)
        {
            RepoBrowserWebView.CoreWebView2.GoBack();
        }
    }

    public void RepoBrowserGoForward()
    {
        if (RepoBrowserWebView.CoreWebView2?.CanGoForward == true)
        {
            RepoBrowserWebView.CoreWebView2.GoForward();
        }
    }

    public void RepoBrowserReload()
    {
        RepoBrowserWebView.CoreWebView2?.Reload();
    }

    private void ApplyRepoBrowserBounds(double x, double y, double width, double height)
    {
        RepoBrowserWebView.Margin = new Thickness(Math.Max(0, x), Math.Max(0, y), 0, 0);
        RepoBrowserWebView.Width = Math.Max(120, width);
        RepoBrowserWebView.Height = Math.Max(120, height);
    }

    private async Task EnsureRepoBrowserInitializedAsync()
    {
        if (_repoBrowserInitialized || _repoBrowserInitializing)
        {
            return;
        }

        _repoBrowserInitializing = true;
        try
        {
            await RepoBrowserWebView.EnsureCoreWebView2Async();
            var core = RepoBrowserWebView.CoreWebView2;
            if (core is null)
            {
                return;
            }

            RepoBrowserWebView.DefaultBackgroundColor = Color.FromArgb(255, 11, 14, 20);
            core.Settings.AreDefaultContextMenusEnabled = true;
            core.Settings.IsStatusBarEnabled = false;
            core.Settings.AreDevToolsEnabled = false;

            core.DownloadStarting += OnRepoDownloadStarting;
            core.NavigationStarting += (_, e) =>
            {
                _bridge?.SendRepoBrowserEvent("navigating", new { url = e.Uri });
            };
            core.NavigationCompleted += (_, e) =>
            {
                _bridge?.SendRepoBrowserEvent("navigated", new
                {
                    url = core.Source ?? "",
                    ok = e.IsSuccess,
                    canGoBack = core.CanGoBack,
                    canGoForward = core.CanGoForward,
                });
            };
            core.NewWindowRequested += (_, e) =>
            {
                if (!string.IsNullOrWhiteSpace(e.Uri))
                {
                    e.Handled = true;
                    core.Navigate(e.Uri);
                }
            };

            _repoBrowserInitialized = true;
        }
        finally
        {
            _repoBrowserInitializing = false;
        }
    }

    private void OnRepoDownloadStarting(CoreWebView2 sender, CoreWebView2DownloadStartingEventArgs args)
    {
        var op = args.DownloadOperation;
        var originalName = Path.GetFileName(args.ResultFilePath);
        if (string.IsNullOrWhiteSpace(originalName))
        {
            originalName = "model.glb";
        }

        var ext = Path.GetExtension(originalName).ToLowerInvariant();
        if (!ModelConverter.IsSupportedDownload(originalName))
        {
            // Still allow non-3D downloads? Only intercept supported 3D assets & archives,
            // or if extension is empty, stage it and inspect on completion.
            if (!string.IsNullOrEmpty(ext))
            {
                return;
            }
        }

        var downloadsDir = Path.Combine(_appRoot, "Downloads");
        Directory.CreateDirectory(downloadsDir);
        var stagedPath = Path.Combine(downloadsDir, $"{Guid.NewGuid():N}_{originalName}");

        args.ResultFilePath = stagedPath;
        args.Handled = true;

        var repoId = _activeRepoId;
        var vehicleId = _activeRepoVehicleId;
        var kind = _activeRepoKind;

        _bridge?.SendRepoBrowserEvent("downloadStatus", new
        {
            state = "downloading",
            fileName = originalName,
            repoId,
        });

        op.StateChanged += (operation, _) =>
        {
            if (operation.State == CoreWebView2DownloadState.Completed)
            {
                _ = ProcessCapturedDownloadAsync(stagedPath, originalName, repoId, vehicleId, kind);
            }
            else if (operation.State == CoreWebView2DownloadState.Interrupted)
            {
                try { if (File.Exists(stagedPath)) File.Delete(stagedPath); } catch { }
                DispatcherQueue.TryEnqueue(() =>
                {
                    _bridge?.SendRepoBrowserEvent("downloadStatus", new
                    {
                        state = "error",
                        fileName = originalName,
                        repoId,
                        error = $"Download interrupted: {operation.InterruptReason}",
                    });
                });
            }
        };
    }

    private async Task ProcessCapturedDownloadAsync(
        string stagedPath,
        string originalName,
        string repoId,
        string vehicleId,
        string kind)
    {
        if (_vault is null)
        {
            return;
        }

        var tempGlbDir = Path.Combine(Path.GetTempPath(), "Auto3DWorld_Convert_" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(tempGlbDir);

        try
        {
            DispatcherQueue.TryEnqueue(() =>
            {
                _bridge?.SendRepoBrowserEvent("downloadStatus", new
                {
                    state = "converting",
                    fileName = originalName,
                    repoId,
                });
            });

            var result = await Task.Run(async () =>
            {
                var outGlb = Path.Combine(tempGlbDir, Path.GetFileNameWithoutExtension(originalName) + ".glb");
                var stem = ModelConverter.ConvertToGlb(stagedPath, outGlb);
                var label = string.IsNullOrWhiteSpace(stem) ? Path.GetFileNameWithoutExtension(originalName) : stem;
                if (label.Length > 32)
                {
                    label = label[..32].Trim();
                }

                return await _vault.ImportPathAsync(outGlb, vehicleId, repoId, label, kind);
            });

            DispatcherQueue.TryEnqueue(() =>
            {
                _bridge?.SendVaultModelCaptured(result);
                _bridge?.SendRepoBrowserEvent("downloadStatus", new
                {
                    state = "captured",
                    fileName = originalName,
                    repoId,
                    model = result,
                });
            });
        }
        catch (Exception ex)
        {
            DispatcherQueue.TryEnqueue(() =>
            {
                _bridge?.SendRepoBrowserEvent("downloadStatus", new
                {
                    state = "error",
                    fileName = originalName,
                    repoId,
                    error = ex.Message,
                });
            });
        }
        finally
        {
            try { if (File.Exists(stagedPath)) File.Delete(stagedPath); } catch { }
            try { Directory.Delete(tempGlbDir, recursive: true); } catch { }
        }
    }
}
