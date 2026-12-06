# Auto 3D World — Windows 11 Desktop (Phase 1)

Date: 2026-12-06
Status: Approved for Phase 1 implementation

## Intent

Ship the existing React + TypeScript + Three.js Auto 3D World as a signed-ready
Windows 11 desktop application with a native C#/.NET 8 WinUI 3 host, keeping the
Showroom, Forza-style Garage, OEM paints, Wireframe, X-Ray, Exploded View and the
current Three.js Drive engine intact. The app must feel native (frameless dark
titlebar, F11 fullscreen, native pickers, no browser chrome) and store imported
`.glb` variants on local disk with SQLite indexing instead of IndexedDB.

The real reason for the desktop build is headroom and control: dedicated GPU
preferences, uncapped frame pacing, native XInput with analog triggers and rumble,
and a disk vault that is not subject to browser storage quotas. WebView2 remains
Chromium, so the rendering ceiling is Edge-parity in Phase 1. A native DX12 /
Vortice drive renderer is Phase 2 and must be swappable without touching the
Showroom, Garage or vault.

## Goals

- WinUI 3 (.NET 8) shell, frameless dark titlebar, F11 fullscreen, dark WebView2.
- Host the existing Vite/React/Three.js build locally with no internet dependency.
- Native `FileOpenPicker` multi-file and folder import of `.glb` files.
- Copy imported models to `%LocalAppData%\Auto3DWorld\Models\`, index them in
  `%LocalAppData%\Auto3DWorld\vault.db` (SQLite), and load them by a local URL.
- Multiple `.glb` variants per vehicle, instant switching, Sketchfab Creator
  Studio bulk-library import preserved.
- Native XInput: RT/LT analog throttle/brake, left-stick progressive steering,
  LB/RB paddle shifts, B handbrake, dual-motor rumble.
- Keyboard parity: WASD/arrows, Space handbrake, C camera, Shift/Ctrl sequential
  shifts, F11 fullscreen.
- Graphics: 4096x4096 PCFSoft shadows, 256x256 CubeCamera reflections, existing
  SSAO/Reflector/foliage/skid/headlight pipeline retained.
- Stable `IDriveEngine` contract in both TypeScript and C# so Phase 2 can replace
  the WebGL drive surface with a native DX12 surface.

## Non-goals (Phase 1)

- Native DX12 renderer, SharpDX/Vortice renderer, or removing WebView2.
- Rewriting Showroom, Garage, X-Ray, Wireframe or Exploded View.
- Reducing the existing 600 KB Three.js engine.
- Bypassing WebView2 VRAM limits: large GLBs still have to fit in GPU memory.
- Anti-cheat, online services, installers/MSIX signing, auto-update.

## Constraints

- No .NET SDK is installed on the target dev machine; the repo bootstraps .NET 8
  into `.tools/dotnet`.
- WinUI 3 unpackaged apps need Windows App SDK. The build must be self-contained
  (`WindowsAppSDKSelfContained=true`) so end users need no runtime install.
- The developer PowerShell has script execution disabled for `npm.ps1`; use
  `npm.cmd` or `cmd /c npm`.
- `npm install` and `dotnet` bootstrap happen before build verification.
- WebView2 has no native file-system API; all disk access goes through C#.
- WebView2 virtual-host mapping does not add CORS headers. Models are therefore
  served from the *same* `auto3d.local` origin under `/__vault/` through a
  `WebResourceRequested` handler, not from a second host.

## Approach

### Considered

1. **WinUI 3 shell + existing Three.js engine in WebView2** (chosen). Keeps the
   exact engine and delivers native integration. Graphics are Edge-parity.
2. **Full C# rewrite of the renderer.** Unrealistic for Phase 1 and cannot keep
   the exact engine; deferred to an optional Phase 2 for Drive only.
3. **Thin wrapper with no native capabilities.** Does not meet the storage,
   picker, or XInput requirements.

### Boundary

The desktop app is a host, the web app is the product. C# never reaches into
React internals; the two sides speak one JSON message protocol. Later, a native
`IDriveEngine` implementation can consume the same commands and telemetry shape
while the rest of the web app continues to render Showroom and Garage.

## Architecture

```
Auto3DWorld.exe
├─ WinUI 3 shell (C#/.NET 8)
│  ├─ MainWindow.xaml        custom titlebar, F11, WebView2 host
│  ├─ DesktopBridge.cs       JSON postMessage RPC, telemetry, fullscreen
│  ├─ GlbVault.cs            SQLite + disk vault, pickers, URL routing
│  ├─ XInputService.cs       120 Hz XInput poll, rumble
│  └─ IDriveEngine.cs        contract + WebViewDriveEngine (Phase 1)
└─ WebView2 (https://auto3d.local/)
   ├─ dist/ (Vite build of the existing React app)
   └─ /__vault/<relative path> served by C# from %LocalAppData%

%LocalAppData%\Auto3DWorld\
├─ Models\<vehicleId>\<variantId>.glb
├─ vault.db
└─ WebView2\ (user data)
```

### `IDriveEngine` contract

Commands (C# → web, web can also originate them from UI):

| Command | Payload |
|---|---|
| `LoadVehicle` | `glbUrl`, `vehicleId`, `variantId`, `paintHex` |
| `SetEnvironment` | `mapId`, `timeOfDay`, `weather` |
| `UpdateInput` | `throttle`, `brake`, `steer`, `handbrake`, `gearShift` |
| `SetShineMode` | `enabled` |
| `GetTelemetry` | returns the latest `DriveTelemetry` |

C# interface:

```csharp
public interface IDriveEngine
{
    Task LoadVehicleAsync(string glbUrl, string vehicleId, string variantId, string paintHex);
    Task SetEnvironmentAsync(string mapId, string timeOfDay, string weather);
    void UpdateInput(DriveInput input);
    Task SetShineModeAsync(bool enabled);
    Task<DriveTelemetry?> GetTelemetryAsync();
}
```

`WebViewDriveEngine` implements it by posting JSON to the web app and caching the
latest telemetry. A future `NativeDriveEngine` uses a SwapChainPanel and the same
input/telemetry records.

TypeScript side: `src/engine/drive/IDriveEngine.ts` exports the same command and
telemetry types plus `DriveEngineBridge`, which:
- forwards C# commands to App callbacks (`loadVehicle`, `setEnvironment`,
  `setShineMode`, native input merge, telemetry fetch);
- sends throttle/brake/steer/handbrake/shift edges to `driveControlsRef`;
- sends telemetry and rumble requests back to C#.

The existing `ShowroomScene` + `DriveSimulator` remain the Phase 1 implementation
behind that bridge; no UI code learns which backend is active.

### Message protocol

All traffic is JSON via `chrome.webview.postMessage` and
`window.chrome.webview.addEventListener('message')`.

Requests from web:

```json
{ "id": "r1", "type": "invoke", "method": "vault.importFiles", "args": { "vehicleId": "..." } }
```

Responses from C#:

```json
{ "id": "r1", "type": "result", "ok": true, "result": [{ "id": "...", "name": "...", "url": "..." }] }
```

Events from C#:

```json
{ "type": "input", "throttle": 0.82, "brake": 0.0, "steer": -0.34, "handbrake": false, "gearUp": false, "gearDown": true }
{ "type": "telemetryRequest" }
```

Events from web:

```json
{ "type": "rumble", "left": 0.4, "right": 0.7 }
{ "type": "fullscreen", "action": "toggle" }
{ "type": "ready" }
```

### Vault schema

```sql
CREATE TABLE IF NOT EXISTS models (
  id          TEXT PRIMARY KEY,   -- <vehicleId>::<variantId>
  vehicle_id  TEXT NOT NULL,
  variant_id  TEXT NOT NULL,
  label       TEXT NOT NULL,
  file_name   TEXT NOT NULL,
  rel_path    TEXT NOT NULL UNIQUE,
  size_bytes  INTEGER NOT NULL,
  source      TEXT NOT NULL DEFAULT 'upload',
  created_at  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_models_vehicle ON models(vehicle_id);
```

Import rules:
- Multi-file picker filters `.glb`/`.gltf`; folder picker scans recursively.
- File copied to `Models/<sanitized vehicleId>/<variantId>.glb`; existing files
  are never overwritten (variant suffix on collision).
- `vehicleId` is supplied by the current garage selection; unmatched files use
  `unmatched` and are still listed for later assignment.
- Delete removes the row and file. Clear-all removes both.
- URL is `https://auto3d.local/__vault/<url-encoded rel_path>`.

### Native input

`XInputService` polls controller 0 every 8 ms:
- RT (0–255) → throttle 0–1, LT → brake 0–1.
- Left stick X → steer -1..1 with 0.12 deadzone and progressive curve.
- RB → upshift pulse, LB → downshift pulse, B → handbrake.
- D-pad up/down can also shift.
- Rumble: `XInputSetState(left, right)` from web `rumble` events, clamped and
  decayed to zero when the controller disconnects.

The web app merges native and keyboard input additively:
`throttle = max(keyboard, native)`, steering is clamped; analog values are
optional fields on `DriveControlsInput`, so the existing boolean path still works.

### Drive graphics changes

- Studio shadow map: 2048 → 4096 (hardware path only).
- CubeCamera render target: 128 → 256.
- Existing SSAO, bloom, speed post, Reflector, grass, skid ribbons and volumetric
  cones stay enabled. No new passes are required.
- WebView2 flags: `--force_high_performance_gpu`, `--enable-unsafe-webgpu`,
  `--ignore-gpu-blocklist`, `--enable-gpu-rasterization`,
  `--disable-frame-rate-limit`, `--disable-gpu-vsync`.
- WebView2 `DefaultBackgroundColor` set to `#0B0E14`; fullscreen via AppWindow.

### Manual gearbox

`DriveSimulator` gains:
- `manualGear: number | null` (null = automatic).
- Shift-up/down edges from keyboard Shift/Ctrl, LB/RB, or `UpdateInput.gearShift`.
- Gear band derived from the existing 6/7/8-speed threshold table.
- RPM target from the selected band; over-rev cuts throttle; a mild torque curve
  applies only in manual mode so automatic feel is unchanged.
- Reset returns to automatic.

## Integration points in the existing code

- `src/App.tsx`: keyboard handling, bridge listener, native input merge, rumble
  emission, exposure of LoadVehicle / SetEnvironment / SetShineMode callbacks.
- `src/types/vehicle.ts`: optional analog/shift fields on `DriveControlsInput`.
- `src/engine/ShowroomScene.tsx`: 4096 shadow map, 256 CubeCamera, pass telemetry
  to the bridge (already emits telemetry every 55 ms).
- `src/engine/physics/DriveSimulator.ts`: analog throttle/brake/steer, manual
  gear state, shift edges, telemetry flags for rumble.
- `src/services/glbStorageService.ts`: native vault adapter when
  `window.auto3d` exists; IndexedDB remains the browser fallback.
- `src/components/GlbAcquisitionModal.tsx` / `AISettingsModal.tsx`: native picker
  path for file inputs and a folder-import entry point.
- `src/main.tsx`: install the desktop file-input interceptor before render.

## Verification

- `npm.cmd run build` succeeds and produces `dist/`.
- `dotnet build desktop/Auto3DWorld/Auto3DWorld.csproj` succeeds.
- App launches, loads `https://auto3d.local/` with no console errors.
- Showroom → Garage → Showcase → Wireframe → X-Ray → Exploded → Shine toggle
  all still work.
- Native import of two `.glb` files creates disk files + SQLite rows; both
  variants appear and switch without reload.
- Folder import scans nested folders.
- Controller: throttle, brake, steer, LB/RB shift, B handbrake, rumble.
- Keyboard: WASD/arrows, Space, C, Shift/Ctrl, F11.
- 4096 shadows and CubeCamera 256 active on the hardware path; soft/failed-GPU
  fallback still renders.
- Drive mode telemetry updates; GetTelemetry returns latest values.

## Risks

- WinUI 3 unpackaged build may require Windows 10/11 SDK components; if
  `dotnet build` fails, install `Microsoft.Windows.SDK.BuildTools` via NuGet and
  document the exact command.
- Virtual-host asset requests may not support range reads; served files use a
  full FileStream response. If GLTFLoader needs range, replace with a local
  Kestrel server.
- 4096 shadows and 256 CubeCamera cost VRAM; the existing `detectSoftwareWebGL`
  guard and a new `GraphicsPreset` setting must still allow `High`/`60 FPS`.
- XInput is Windows-only and controller 0 only in Phase 1; hot-plug polling
  handles connect/disconnect but multiple controllers are out of scope.
- WebView2 is Chromium: this does not beat Edge rendering. Phase 2 is required
  for native DX12 visuals.
