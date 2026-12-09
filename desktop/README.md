# Auto 3D World — Windows 11 Desktop (Phase 1)

A WinUI 3 (.NET 8) host around the existing React + Three.js web app. The shell
owns the window, the `.glb` vault, native file pickers and XInput; the web app in
`../` still owns the Showroom, Garage and Drive rendering.

## Build

The repo does not require a system .NET install: the SDK is bootstrapped locally.

```powershell
# 1. One-time .NET 8 SDK bootstrap into .tools/dotnet
New-Item -ItemType Directory -Force -Path .tools | Out-Null
Invoke-WebRequest -UseBasicParsing "https://dot.net/v1/dotnet-install.ps1" -OutFile ".tools\dotnet-install.ps1"
powershell -NoProfile -ExecutionPolicy Bypass -File ".tools\dotnet-install.ps1" -Channel 8.0 -InstallDir ".tools\dotnet"

# 2. Web bundle (the desktop build copies dist/ into its output)
npm.cmd install --legacy-peer-deps
npm.cmd run build

# 3. Desktop app (self-contained win-x64)
.tools\dotnet\dotnet.exe build desktop\Auto3DWorld\Auto3DWorld.csproj -c Debug
```

Run `desktop\Auto3DWorld\bin\Debug\net8.0-windows10.0.19041.0\win-x64\Auto3DWorld.exe`.
The build is self-contained, so the target machine needs neither the .NET
runtime nor the Windows App SDK runtime pre-installed. WebView2 itself must be
present (it ships with Windows 11).

## Install on this PC

Build the per-user Windows Installer:

```powershell
powershell -ExecutionPolicy Bypass -File installer\build-installer.ps1
```

That produces `installer\Auto3DWorld.msi`. Double-click it, or install silently:

```powershell
msiexec /i installer\Auto3DWorld.msi /qn
```

It installs to `%LocalAppData%\Programs\Auto3DWorld` (no administrator prompt)
and creates **Auto 3D World** shortcuts on the Desktop and in the Start Menu.
Uninstall it from Settings → Apps → Installed apps whenever you want.

The MSI needs WiX v5, which is free (v7 now requires the OSMF EULA):

```powershell
.tools\dotnet\dotnet.exe tool install --tool-path .tools\wix wix --version 5.0.2
```

## Runtime locations

- Vault models: `%LocalAppData%\Auto3DWorld\Models\<vehicleId>\<variantId>.glb`
- Vault index + uploads: `%LocalAppData%\Auto3DWorld\vault.db`, `...\uploads`
- WebView2 profile: `%LocalAppData%\Auto3DWorld\WebView2`

Models are served same-origin at `https://auto3d.local/__vault/...` by a
`WebResourceRequested` handler, which sidesteps WebView2 CORS restrictions.

## Structure

| File | Role |
|---|---|
| `MainWindow.xaml(.cs)` | Frameless dark window, WebView2 host, F11 fullscreen, vault URL handler |
| `GlbVault.cs` | SQLite + disk vault, multi-file/folder pickers, chunked uploads |
| `DesktopBridge.cs` | JSON `postMessage` RPC, telemetry, input forwarding |
| `XInputService.cs` | 120 Hz controller poll, analog triggers/stick, shift edges, rumble |
| `IDriveEngine.cs` | Swappable Drive Mode boundary (`WebViewDriveEngine` for Phase 1) |

Web side: `src/services/desktopBridge.ts`, `src/services/desktopVault.ts`,
`src/services/glbStorageService.ts` (vault adapter with IndexedDB fallback).

## Controls

- Keyboard: WASD/arrows, Space handbrake, C camera, Shift/Ctrl sequential shifts, F11 fullscreen.
- Controller: RT/LT throttle/brake, left stick steering, RB/LB or D-pad up/down shift, B handbrake, rumble.

## Notes

- Drive Mode runs at `4096²` PCFSoft shadows and a `256²` reflection probe on the
  hardware path; software WebGL keeps `2048²`.
- WebView2 launches with a high-performance GPU hint and uncapped frame pacing.
- Phase 2 can replace `WebViewDriveEngine` with a native DX12 renderer; the
  Showroom, Garage and vault do not depend on it.
