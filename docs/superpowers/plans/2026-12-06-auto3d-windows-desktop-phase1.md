# Auto 3D World Windows Desktop — Phase 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship a WinUI 3/.NET 8 host around the existing React/Three.js Auto 3D World with a native `.glb` vault, XInput, and a swappable `IDriveEngine` boundary.

**Architecture:** WinUI 3 hosts the Vite build in WebView2 from `https://auto3d.local`. C# owns the window, pickers, SQLite vault, disk files, and XInput; the web app keeps its existing Three.js engine. A JSON postMessage bridge is the only cross-boundary dependency. `IDriveEngine` isolates Drive Mode commands in both languages so Phase 2 can swap in a DX12 surface.

**Tech Stack:** C# .NET 8, WinUI 3 / Windows App SDK, WebView2, Microsoft.Data.Sqlite, XInput 1.4; React 19, TypeScript, Three.js 0.187, Vite 8.

**Spec:** `docs/superpowers/specs/2026-12-06-auto3d-windows-desktop-design.md`

## Global Constraints

- Target `net8.0-windows10.0.19041.0`, x64, unpackaged, `WindowsAppSDKSelfContained=true`.
- Vault root: `%LocalAppData%\Auto3DWorld\Models\`; database: `%LocalAppData%\Auto3DWorld\vault.db`.
- Models are served same-origin at `https://auto3d.local/__vault/<relPath>`.
- Keep IndexedDB behavior as the browser fallback; desktop uses the vault.
- Do not edit Showroom/Garage/X-Ray/Wireframe/Exploded rendering unless the task says so.
- 4096 shadows and 256 CubeCamera only on the hardware path; software fallback unchanged.
- No new web dependencies.

## Review Focus

- Duplicate imports and filename collisions must create a new variant, never overwrite a file.
- Vault path traversal (`..`, absolute paths, encoded slashes) must be rejected.
- XInput disconnect must stop input and rumble rather than freeze at the last value.
- A failed WebView2 asset request must show a 404, not the SPA HTML fallback.
- Importing a model while the same vehicle is selected must refresh variants without a reload.

---

### Task 1: WinUI 3 shell + toolchain

**Files:**
- Create: `desktop/Auto3DWorld/Auto3DWorld.csproj`
- Create: `desktop/Auto3DWorld/App.xaml`, `App.xaml.cs`
- Create: `desktop/Auto3DWorld/MainWindow.xaml`, `MainWindow.xaml.cs`
- Create: `desktop/Auto3DWorld/app.manifest`
- Create: `desktop/README.md`
- Modify: `.gitignore`

**Interfaces:**
- Produces: `MainWindow.ToggleFullscreen()`, `MainWindow.WebView`, `MainWindow.HandleWebMessage(string json)` used by `DesktopBridge`.

- [ ] Bootstrap .NET 8 into `.tools/dotnet` with `dotnet-install.ps1 -Channel 8.0`.
- [ ] Create the unpackaged WinUI csproj with WindowsAppSDK, WebView2, and Microsoft.Data.Sqlite packages; copy `dist/**` to output.
- [ ] Build a frameless dark window: custom titlebar row, drag region, min/max/close, `ExtendsContentIntoTitleBar = true`, dark AppWindow caption colors.
- [ ] Add `<WebView2>` and initialize with user data under `%LocalAppData%\Auto3DWorld\WebView2`, flags `--force_high_performance_gpu --enable-unsafe-webgpu --ignore-gpu-blocklist --enable-gpu-rasterization --disable-frame-rate-limit --disable-gpu-vsync`, dark default background.
- [ ] Map `auto3d.local` to the output `dist` folder; navigate to `https://auto3d.local/index.html`.
- [ ] Add F11/`Escape` handling from both XAML accelerators and the bridge.
- [ ] Verify: `dotnet build desktop/Auto3DWorld/Auto3DWorld.csproj -c Debug` succeeds.

### Task 2: SQLite `.glb` vault + native pickers

**Files:**
- Create: `desktop/Auto3DWorld/GlbVault.cs`
- Modify: `desktop/Auto3DWorld/MainWindow.xaml.cs` (attach vault + resource handler)

**Interfaces:**
- Produces: `GlbVault.ImportFilesAsync(string vehicleId)`, `ImportFolderAsync(string vehicleId)`, `ListAsync()`, `DeleteAsync(string id)`, `ClearAsync()`, `RenameAsync(string id, string label)`, `BeginWrite(string vehicleId, string fileName, string source)`, `AppendChunk(string uploadId, string base64)`, `FinishWrite(string uploadId)`, `AbortWrite(string uploadId)`, `TryResolveUrl(Uri requestUri, out string fullPath)`.
- Produces record: `{ id, vehicleId, variantId, label, fileName, relPath, sizeBytes, source, createdAt, url }`.

- [ ] Create directories and `models` table exactly as in the spec; enable WAL.
- [ ] Implement multi-file `FileOpenPicker` (`.glb`,`.gltf`) and recursive `FolderPicker`; sanitize ids, never overwrite, generate `v-<ticks>-<rand>` variant ids.
- [ ] Implement chunked upload for in-memory blobs (Sketchfab/AI) with a 128 MB per-write cap and cleanup on abort.
- [ ] Add `WebResourceRequested` filter for `https://auto3d.local/__vault/*`; reject `..`, decode, serve `model/gltf-binary` + `Cache-Control: no-store`, 404 on missing.
- [ ] Test by importing one file twice: two rows, two distinct files, both URLs return the GLB magic bytes.

### Task 3: JSON bridge + `IDriveEngine` contract

**Files:**
- Create: `desktop/Auto3DWorld/DesktopBridge.cs`
- Create: `desktop/Auto3DWorld/IDriveEngine.cs`
- Create: `desktop/Auto3DWorld/WebViewDriveEngine.cs`
- Create: `src/engine/drive/IDriveEngine.ts`
- Create: `src/services/desktopBridge.ts`
- Modify: `desktop/Auto3DWorld/MainWindow.xaml.cs`
- Modify: `src/main.tsx`

**Interfaces:**
- C# `IDriveEngine` exactly as the spec.
- TS exports: `isDesktop`, `invoke<T>(method, args)`, `onDesktopEvent(cb)`, `sendDesktopEvent(msg)`, `pickNativeGlbFiles()`, `pickNativeGlbFolder()`, `setDesktopFullscreen(action)`, `sendRumble(left, right)`.
- TS types: `DriveEngineCommand` = `LoadVehicle | SetEnvironment | UpdateInput | SetShineMode | GetTelemetry`; `DriveInput`; `DriveTelemetryLite`.

- [ ] Implement request/response dispatch with ids; unknown methods return `{ ok:false, error }` and never throw across the boundary.
- [ ] Route `vault.*` to `GlbVault`, `app.fullscreen` to the window, `rumble` to XInput, and telemetry requests to the latest cache.
- [ ] Implement `WebViewDriveEngine` by posting JSON and caching telemetry.
- [ ] In `src/main.tsx`, install the desktop file-input interceptor before render: intercept only `input[type=file]` whose `accept` includes `.glb`, open the native picker, fetch vault URLs into `File` objects tagged `__auto3dNative`, assign via `DataTransfer`, dispatch `change`.
- [ ] Verify: clicking any `.glb` file input opens a native picker, not Chromium’s; cancelling leaves the input untouched.

### Task 4: Vault-backed storage in the web app

**Files:**
- Modify: `src/services/glbStorageService.ts`
- Create: `src/services/desktopVault.ts`
- Modify: `src/components/AISettingsModal.tsx` (desktop folder import)
- Modify: `src/App.tsx` (refresh variants after desktop import)

**Interfaces:**
- Consumes: `isDesktop`, `invoke`, `pickNativeGlbFolder`, `pickNativeGlbFiles`.
- Produces: same exported functions of `glbStorageService.ts`; desktop branch converts `NativeVaultModel` to `StoredGlbRecord`/`GlbVariant`.

- [ ] Add `desktopVault.ts`: list/upload-chunked/delete/rename/clear and `recordToVariant`.
- [ ] In `addGlbVariant`, return the tagged native variant when present; otherwise chunk-upload the blob (2 MB base64 chunks) and return the vault variant. Browser path stays IndexedDB.
- [ ] Mirror `getGlbRecord` (fetch URL → Blob), `renameGlbVariant`, `deleteGlbVariant`, `clearVehicleGlbVariants`, `clearAllGlbBlobs`, `listGlbVariantsByVehicle` to the vault when desktop.
- [ ] Add a desktop-only “Import Folder” button beside Bulk Upload; map filenames via `matchFilenameToVehicle`, then call the existing `addGlbVariant` path.
- [ ] Verify: two variants for one vehicle appear in Garage, switch instantly, survive app restart, and leave files in `%LocalAppData%\Auto3DWorld\Models\`.

### Task 5: XInput, analog controls, manual shifting, rumble

**Files:**
- Create: `desktop/Auto3DWorld/XInputService.cs`
- Modify: `desktop/Auto3DWorld/MainWindow.xaml.cs`
- Modify: `src/types/vehicle.ts`
- Modify: `src/App.tsx`
- Modify: `src/engine/physics/DriveSimulator.ts`

**Interfaces:**
- C# `XInputService.Start(Action<DriveInput> onInput)`, `SetRumble(double left, double right)`, `Dispose()`; 120 Hz poll.
- TS `DriveControlsInput` gains optional `throttleAxis`, `brakeAxis`, `steerAxis`, `gearUp`, `gearDown`.
- `DriveSimulator` gains `manualGear` behavior driven by shift edges; telemetry gains `shiftPulse` (0–1) for rumble.

- [ ] Poll controller 0: RT/LT → 0–1, left X → curved steer with 0.12 deadzone, RB/LB → shift pulses, B → handbrake, d-pad up/down → shift.
- [ ] Send `{type:'input', ...}` at 120 Hz only while a controller is connected; on disconnect send a neutral frame once.
- [ ] Merge native input with keyboard in `App.tsx` (max throttle/brake, clamped steer) and map Shift/Ctrl to shift edges; F11 to bridge.
- [ ] Implement manual gear selection in `DriveSimulator`: first shift captures the current auto gear, up/down clamps 1..N, RPM uses the selected band, over-rev cuts throttle, mild torque curve applies only in manual mode; reset returns to auto.
- [ ] Emit rumble from telemetry: gravel/snow/curb baseline, drift boost, shift pulse spike; C# maps clamped values to the two motors.
- [ ] Verify with a controller: analog ramps, paddle shift changes gear + RPM, handbrake drifts, rumble on gravel/shift; unplugging mid-drive zeroes input and rumble.

### Task 6: Graphics pass + build verification

**Files:**
- Modify: `src/engine/ShowroomScene.tsx`
- Modify: `src/services/desktopBridge.ts` (ready/telemetry hooks)
- Modify: `package.json` scripts if needed

**Interfaces:**
- Consumes: existing `isSoft` detection.

- [ ] Studio key light shadow map 2048 → 4096 on hardware; keep 2048/off on software.
- [ ] CubeCamera render target 128 → 256.
- [ ] Confirm SSAO, bloom, Reflector, grass, skid, volumetric cones still active in Drive mode.
- [ ] Run `npm.cmd install --legacy-peer-deps`, `npm.cmd run build`, `dotnet build`.
- [ ] Launch the app; verify Showcase, Garage, Wireframe, X-Ray, Exploded, Shine, Drive, native import, controller.
- [ ] Commit the Phase 1 snapshot.

## Self-Review

Spec coverage: shell (T1), vault/pickers (T2), bridge/contract (T3), web storage (T4), input/physics/rumble (T5), graphics/build (T6). Non-goals untouched.

Risks: WinUI XAML build may need `Microsoft.Windows.SDK.BuildTools`; WebView2 virtual-host range behavior; 4096 shadows on low-VRAM GPUs. All are documented in the spec’s Risks section.
