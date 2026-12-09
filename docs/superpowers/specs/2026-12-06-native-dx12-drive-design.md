# Auto 3D World — Hybrid WinUI 3 + Native DirectX 12 Drive Mode

Date: 2026-12-06
Status: Approved for Phase 2 implementation
Supersedes: the "native renderer is Phase 2" note in the Phase 1 design

## Intent

Keep every completed inspection and configuration tool — Showroom, Forza-style
Garage, OEM paints, Wireframe, X-Ray cutaway, Exploded View, Sketchfab bulk import
and the SQLite `.glb` vault — in the existing React/Three.js UI hosted by WinUI 3.
Replace only **Drive Mode** with a native C# Direct3D 12 renderer that draws the
same `.glb` and active OEM paint directly on the RTX 4050.

The browser is the right tool for a product configurator. It is the wrong tool for
a 240 Hz driving simulation with cascaded 4096² shadows, screen-space GI, wet
asphalt reflections and GPU-driven vegetation. Phase 1 proved the host and the
data path. Phase 2 spends the GPU headroom the desktop shell unlocked.

The driving force for this phase is a user requirement, not a nice-to-have:
Drive Mode must beat browser/WebGL rendering and look like a modern AAA PC title
from day one.

## Goals

- A WinUI 3 `SwapChainPanel` overlays the WebView2 control only while driving.
- D3D12 Feature Level 12_0+ device selected by high-performance GPU preference,
  so the RTX 4050 is used on hybrid laptops.
- Same asset as the Showroom: `.glb` resolved from
  `%LocalAppData%\Auto3DWorld\Models\`, OEM paint applied as a PBR base-colour
  override.
- HDR linear pipeline: ACES Filmic tonemap, Nishita/Rayleigh-Mie sky, height fog.
- 4-cascade 4096² PCF shadow maps, stable under camera motion.
- GPU-instanced/`ExecuteIndirect` environment: grass, trees, curbs, cliffs,
  Gerstner ocean, neon city.
- SSR plus planar wet-asphalt reflection, GTAO/SSAO, per-pixel motion blur,
  selective bloom that honours Shine/Unshine.
- Fixed 240 Hz Pacejka physics, native XInput analog triggers and rumble.
- Showroom, Garage and vault keep working with the native path disabled or on
  hardware that cannot create a D3D12 device; they must never depend on it.
- `IDriveEngine` stays the only seam. Swapping back to the WebGL drive engine is
  a one-line host decision.

## Non-goals

- Rewriting Showroom, Garage, X-Ray, Wireframe or Exploded View in C#.
- Replacing WebView2.
- A full content pipeline (DCC export, compression, LOD authoring). Phase 2
  consumes runtime `.glb` and generates LODs/instances procedurally.
- Multiplayer, anti-cheat, replay, audio synthesis beyond engine/tyre basics.
- Linux, macOS, Xbox or consoles.
- Photoreal human characters. The scene is vehicle, road and scenery.

## Constraints

- .NET SDK is repo-local: `.tools\dotnet\dotnet.exe` (8.0.428). The app is
  self-contained; end users install no runtime.
- `TargetFramework` is `net8.0-windows10.0.19041.0`. Vortice must be **3.6.2**,
  the last line whose packages declare `net8.0`; 3.8.x targets net9/net10.
  `Vortice.WinUI` 3.6.2 has a `net8.0-windows10.0.19041` target and pulls
  Windows App SDK 1.6.240829007.
- `SharpGLTF.Core` **1.0.7** for runtime `.glb` reading.
- `SwapChainPanel` is composited by WinUI. The swapchain must be created with
  `CreateSwapChainForComposition` and attached through
  `Vortice.WinUI.ISwapChainPanelNative`.
- The panel is opaque. Nothing in the DOM renders above it, so the drive HUD
  must be a WinUI layer (see "Native HUD gap").
- Shader compilation is a build/runtime choice: Vortice.Dxc ships managed
  bindings but not the DXC native DLLs; the first shader milestone must either
  ship `dxcompiler.dll`/`dxil.dll` or fall back to `D3DCompile` (Vortice.D3DCompiler).
  The scaffold uses no shaders, only clears.
- MSI is per-user and self-contained; native package assemblies add ~2–4 MB to
  the payload.

## Approaches considered

1. **Hybrid: WinUI 3 + WebView2 UI + native D3D12 drive (chosen).** Preserves
   every delivered feature and gives a native renderer where it matters.
2. **Full C# rewrite of everything.** Throws away a working configurator and
   months of UI work for no user-visible gain in Showroom/Garage.
3. **Stay on WebGL and raise settings.** Cannot reach the requested visual target;
   that was already established in Phase 1.
4. **Render native DX12 inside WebView2 via WebGPU.** WebView2 exposes WebGPU on
   Windows, but the feature set and control (bindless, mesh shaders, explicit
   memory, multiple render targets, custom present) are constrained and
   driver-dependent. Rejected.

## Architecture

```
Auto3DWorld.exe (self-contained, per-user)
├─ WinUI 3 shell
│  ├─ MainWindow.xaml            titlebar, F11, WebView2, SwapChainPanel, native HUD
│  ├─ DesktopBridge.cs           JSON RPC, drive enter/exit, input routing
│  ├─ GlbVault.cs                SQLite + disk vault; resolves native model paths
│  ├─ XInputService.cs           120 Hz poll + rumble; feeds both engines
│  ├─ IDriveEngine.cs            boundary + WebViewDriveEngine
│  └─ Drive/
│     ├─ NativeDriveEngine.cs    host lifecycle, swapchain, frame loop (this phase)
│     ├─ DriveRenderer.cs        device, queues, descriptor heaps, passes (next)
│     ├─ DriveScene.cs           environment and vehicle draw lists (next)
│     ├─ Physics/                fixed 240 Hz Pacejka step (next)
│     └─ Shaders/                HLSL + compiled blobs (next)
└─ WebView2  https://auto3d.local/  (React: Showroom, Garage, Vault, X-Ray, ...)

%LocalAppData%\Auto3DWorld\
├─ Models\<vehicleId>\<variantId>.glb
├─ vault.db
└─ WebView2\
```

The shell owns one window. Driving toggles visibility, not windows:

```
RootGrid
├─ TitleBar (row 0)
└─ content (row 1)
   ├─ WebView2          (always present, keeps React state warm)
   ├─ SwapChainPanel    (Collapsed unless driving; native 3D)
   └─ DriveHud Grid     (Collapsed unless driving; WinUI text + exit button)
```

## Render pipeline

Target: 1440p/4K at 60–120 FPS on a laptop RTX 4050 (Ada, 6 GB). Quality scales
through presets before resolution.

### Frame graph

1. **Cull / indirect setup (compute).** Frustum + Hi-Z occlusion against the
   previous depth. Writes `ExecuteIndirect` argument buffers for opaque,
   alpha-tested and shadow passes. Per-instance data in a structured buffer.
2. **Shadow pass.** Four cascades, 4096² each, `D32_Float`, fitted to view frustum
   with texel snapping; render opaque + alpha-tested. PCF 5×5 via `Gather`, with
   normal-offset and cascade-blend dithering.
3. **Depth prepass** (optional at high preset) to reject overdraw before G-buffer.
4. **G-buffer pass.** MRT: albedo+roughness, normal+metallic, depth, velocity.
   Materials from glTF PBR metallic-roughness; paint override replaces base colour
   while keeping metallic/roughness and clearcoat if present.
5. **Forward+ lighting.** Light list built by a compute cluster job
   (16×16×24 clusters), then deferred/forward hybrid shading samples sun, sky,
   image-based lighting and local lights.
6. **Sky.** Nishita single-scattering with Rayleigh/Mie, transmittance and
   multiple-scattering LUTs. Sun direction drives the directional light and the
   sky radiance probe.
7. **Fog.** Analytic height fog plus a half-resolution volumetric raymarch
   (64 steps, blue-noise jitter) for headlights and sun shafts.
8. **SSAO/GTAO.** Half-resolution horizon-based AO, 4 slices × 8 steps, depth-aware
   denoise, folded into ambient before composite.
9. **Reflections.** Hi-Z SSR at half resolution for general surfaces; a mirrored
   planar pass for the wet-asphalt road, roughness-blurred and masked by the
   wetness map.
10. **Environment.** Instanced grass (wind vertex animation), multi-LOD trees,
    beveled FIA curbs, cliff layers, Gerstner ocean (compute displacement + FFT
    normals), neon city emissive grids.
11. **Transparency / particles.** Tyre smoke, spray, dust, brake glow.
12. **Motion blur.** Per-pixel reconstruction from the velocity buffer, scaled by
    shutter; disabled below a speed threshold to keep the showroom-crisp feel.
13. **Bloom.** Selective: emissive mask (LEDs, exhaust, neon), 6-level
    down/up-sample chain. Multiplied by Shine mode so Unshine stays matte.
14. **Tonemap / grade.** ACES Filmic, exposure from a luminance histogram, slight
    vignette and chromatic aberration at speed. Optional HDR10 presentation when
    the display reports it.

### Resource strategy

- `RGBA16Float` HDR target, `D32_Float` depth, `R11G11B10_Float` optional normal
  encoding.
- Triple-buffered frame resources with a fence per frame; one direct queue, one
  compute queue, one copy queue.
- Descriptor heaps: RTV/DSV non-shader-visible, one large shader-visible
  CBV/SRV/UAV heap plus a sampler heap.
- Root signatures use root constants for per-frame data and descriptor tables
  for material/instance buffers.
- Pipeline state cached by hash; no runtime PSO compilation spikes.
- Occlusion culling starts disabled at the first mesh milestone and is enabled
  once the depth pyramid is stable.

## Physics

- Fixed step 240 Hz on a dedicated thread; accumulator decouples it from render.
- Pacejka Magic Formula per wheel with slip ratio and slip angle, combined-slip
  weighting, load-sensitive friction.
- Longitudinal/lateral load transfer, suspension raycasts and anti-roll bars.
- Engine torque curve, gearbox with launch control, differential, aero drag and
  downforce, surface friction (asphalt, wet, gravel, snow, curb).
- Renderer consumes an immutable state snapshot (double-buffered struct); it never
  reads physics objects directly.
- Input comes from `XInputService` (analog RT/LT, stick, paddles) and keyboard.
- Telemetry is produced in the same shape as the web `DriveTelemetry` so the HUD
  and rumble logic can be shared conceptually.

## Asset pipeline

- `GlbVault` resolves the drive `.glb`: explicit `variantId` when the web app
  supplies one, otherwise the newest model assigned to the vehicle. Missing model
  leaves the environment running with a native "no model" HUD hint.
- `SharpGLTF.Schema2.ModelRoot.Load(path)` reads positions, normals, tangents,
  UV0, indices and node transforms.
- Geometry is baked to world space per draw, then uploaded to committed default
  buffers through an upload ring; no per-frame allocation.
- Materials map to a compact GPU struct: base colour, metallic, roughness,
  emissive, alpha mode, UV scale. Paint override converts the OEM hex from sRGB
  to linear and replaces base colour; clearcoat uses the same override.
- Textures are decoded with Windows Imaging Component (WIC) and uploaded as BC7
  where available, BC1/uncompressed fallback. A texture budget caps VRAM and
  downsamples the largest mips first.
- SharpGLTF object graphs are discarded after upload; only GPU resources remain.

## WinUI ↔ D3D12 integration

- The engine creates `<SwapChainPanel>` at `ActualWidth/Height × CompositionScale`
  pixels, `B8G8R8A8_UNorm`, `FlipSequential`, `AlphaMode.Ignore`, and calls
  `factory.CreateSwapChainForComposition(queue, desc)`.
- `new Vortice.WinUI.ISwapChainPanelNative(nint)` attaches the swapchain; the
  handle comes from `((IWinRTObject)panel).NativeObject.TryAs(...)`.
- `MatrixTransform = 1/CompositionScale` maps physical pixels onto the panel's
  device-independent layout size, so per-monitor DPI is correct.
- `SizeChanged` and `CompositionScaleChanged` schedule a resize; the engine waits
  for the GPU, releases back-buffer references, then `ResizeBuffers`.
- Driving uses `CompositionTarget.Rendering` on the UI thread in the scaffold.
  The production renderer moves command recording to a dedicated thread and only
  presents on the UI/compositor cadence. Device-lost and TDR are handled by
  recreating device, swapchain and size-dependent resources.
- The device stays alive across drive sessions; the swapchain is created on first
  entry. Leaving Drive Mode unsubscribes rendering and collapses the panel.

## Native HUD gap (decision)

The React drive HUD cannot render above an opaque `SwapChainPanel`. Two options
were considered:

1. **Native WinUI HUD overlay (chosen).** A transparent `Grid` above the
   `SwapChainPanel` with WinUI `TextBlock`/`ProgressBar` elements and an Exit
   button. It is updated from the same telemetry snapshot. Cheap, crisp, and
   available in the scaffold.
2. **D3D12 text rendering.** Full control and no XAML pass, but needs a font
   atlas/slug renderer and duplicates layout. Deferred until the in-world HUD
   moves to 3D.

Phase 3 can replace the XAML HUD with an in-world D3D HUD behind a
`IDriveHud` seam; the bridge contract does not change.

## Bridge and host changes

- `driveState` (web → native) gains optional context:
  `{ vehicleId, variantId, paintHex, mapId, weather }`. `active: true` shows the
  panel and enters the native engine; `false` hides it.
- Native → web `{ type: 'driveExit' }` resets React `driving`, so the WebView HUD
  and drive loop stop when the native Exit button is used.
- `XInputService` routes to the native engine while it owns Drive Mode and to the
  web engine otherwise. Keyboard continues to reach the focused WebView.
- `GetTelemetry` returns the latest snapshot from whichever engine is active.
- `GlbVault.ResolveDrivePath(vehicleId, variantId)` is the only new vault API.
- If device creation or first present fails, the host hides the panel and leaves
  the WebGL drive engine in control; the failure is logged and surfaced as a
  toast, never a crash.

## Milestones

- **M0 — scaffold (this phase).** Packages, `SwapChainPanel`, device/queue/fence,
  composition swapchain, RTVs, resize, clear-to-colour frame loop, native HUD
  shell, drive enter/exit routing, GLB path resolution and parse check.
- **M1 — vehicle.** Upload glTF geometry, camera rig, PBR base pass with one
  directional light, paint override, sky-only IBL.
- **M2 — shadows and sky.** CSM 4×4096, Nishita sky, tonemap, exposure.
- **M3 — environment.** Instancing/`ExecuteIndirect`, grass, trees, curbs, cliffs,
  Gerstner ocean, neon city; wet road.
- **M4 — physics.** 240 Hz Pacejka step, gearbox, surfaces, camera chase, XInput
  feel, rumble, telemetry into the native HUD.
- **M5 — post and polish.** GTAO, SSR, planar reflection, motion blur, selective
  bloom, fog volumetrics, settings presets and fallback.
- **M6 — ship.** Installer payload check, device-lost recovery, telemetry parity,
  performance validation at 1440p and 4K.

## Risks

- **Vortice API drift.** 3.6.2 is pinned; the framework samples use helpers we do
  not import. Every device/swapchain call is validated by a build before more
  code is stacked on it.
- **DXC packaging.** Vortice.Dxc needs `dxcompiler.dll`/`dxil.dll` beside the exe;
  forgetting them fails at first shader. M1 must add them to the payload or use
  D3DCompile.
- **Hybrid GPU.** Adapter selection must prefer high performance and fall back
  when `EnumAdapterByGpuPreference` is unavailable (pre-1803 DXGI). A discrete-only
  assumption silently renders on the iGPU.
- **Composition latency.** `SwapChainPanel` adds a compositor hop versus
  exclusive fullscreen. Measure input-to-photon; if it is too high, offer an
  exclusive-fullscreen present path.
- **VRAM.** 4×4096 shadows plus G-buffers plus textures can exceed 6 GB. Presets
  must reduce cascade resolution and texture budget before resolution.
- **GLB variability.** Real Sketchfab assets have huge textures, multiple UVs,
  transparent materials and non-uniform scales. The loader needs caps and a
  validation pass; a malformed file must degrade, not crash.
- **Physics/render coupling.** A shared mutable state between 240 Hz physics and
  the renderer invites tearing and races. Keep the snapshot boundary strict.
- **HUD parity.** The native HUD is a reimplementation. Missing fields are
  visible regressions; keep the telemetry shape identical and gate the switch
  behind the same settings.
- **Self-contained size.** DXC DLLs and native packages grow the MSI. Confirm the
  payload and shortcuts still build after M1.

## Verification

- `dotnet build desktop/Auto3DWorld/Auto3DWorld.csproj` succeeds with Vortice and
  SharpGLTF restored.
- App launches; Showroom, Garage, vault and native import still work with the
  drive panel collapsed.
- "Drive It" shows the `SwapChainPanel`, the clear colour animates, and the native
  HUD appears; "Exit" returns to React with `driving` reset.
- Resizing the window and moving between monitors keeps the panel correctly
  scaled and the swapchain valid.
- A vault model for the current vehicle is found and parses; a missing model
  leaves the environment running and shows the HUD hint.
- Controller input reaches the native engine while driving and the web engine
  afterwards.
- `nvidia-smi`/Task Manager shows the RTX 4050 under load, not the iGPU.
- F11 and Escape still behave; no unhandled exception on device loss.
- MSI still builds and installs after the payload grows.
