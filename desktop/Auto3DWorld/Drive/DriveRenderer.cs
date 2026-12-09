using System.Numerics;
using System.Runtime.CompilerServices;
using System.Runtime.InteropServices;
using Vortice.Direct3D12;
using Vortice.DXGI;
using Vortice.Mathematics;

namespace Auto3DWorld.Drive;

internal enum DriveQualityPreset
{
    Performance = 0, // 1024x1024 CSM, 3x3 PCF
    High = 1,        // 2048x2048 CSM, 3x3 PCF
    Ultra = 2,       // 4096x4096 CSM, 5x5 PCF
}

[StructLayout(LayoutKind.Sequential, Pack = 16)]
internal struct FrameCBData
{
    public Matrix4x4 ViewProj;
    public Matrix4x4 InvViewProj;
    public Matrix4x4 Cascade0;
    public Matrix4x4 Cascade1;
    public Matrix4x4 Cascade2;
    public Matrix4x4 Cascade3;
    public Vector4 CascadeSplits;
    public Vector4 CameraPos;
    public Vector4 SunDir;
    public Vector4 SunColor;
    public Vector4 SkyZenith;
    public Vector4 SkyHorizon;
    public Vector4 HeadlightPosL;
    public Vector4 HeadlightPosR;
    public Vector4 HeadlightDir;
    public Vector4 ScreenParams;
}

[StructLayout(LayoutKind.Sequential, Pack = 16)]
internal struct DrawCBData
{
    public Matrix4x4 World;
    public Vector4 BaseColor;
    public Vector4 PbrParams;
    public Vector4 EmissiveColor;
}

[StructLayout(LayoutKind.Sequential, Pack = 16)]
internal struct ShadowCascadeCBData
{
    public Matrix4x4 LightViewProj;
}

internal sealed class GpuMeshHandle : IDisposable
{
    public required ID3D12Resource VertexBuffer { get; init; }
    public required ID3D12Resource IndexBuffer { get; init; }
    public required VertexBufferView Vbv { get; init; }
    public required IndexBufferView Ibv { get; init; }
    public required uint IndexCount { get; init; }

    public void Dispose()
    {
        VertexBuffer.Dispose();
        IndexBuffer.Dispose();
    }
}

internal sealed class UploadedSubMesh
{
    public required GpuMeshHandle Gpu { get; init; }
    public required DriveSubMesh Meta { get; init; }
    public int SrvSlot { get; init; } = 3; // Default 1x1 white
}

/// <summary>
/// DirectX 12 AAA Drive Mode renderer:
/// - 4-cascade CSM shadow atlas (up to 4096x4096)
/// - Procedural HDR Sky Cubemap (TextureCube with mipmaps) for PBR IBL
/// - Anisotropic 16x procedural Asphalt & Grass PBR textures + embedded .glb textures
/// - RGBA16Float HDR target + ACES Filmic tonemapping + selective bloom
/// </summary>
internal sealed class DriveRenderer : IDisposable
{
    private const int FrameCount = 2;
    private const int MaxDrawsPerFrame = 2048;
    private const int MaxSkids = 360;
    private const int FrameCbSlotBytes = 768;
    private const int DrawCbSlotBytes = 256;
    private const int ShadowCbSlotBytes = 256;

    // SRV heap layout:
    // 0: ShadowAtlas (Texture2DArray)
    // 1: EnvCubemap (TextureCube)
    // 2: HdrTarget (Texture2D)
    // 3: White 1x1 (Texture2D)
    // 4: Asphalt 1024x1024 (Texture2D)
    // 5: Terrain 1024x1024 (Texture2D)
    // 6..63: Vehicle .glb BaseColor textures
    private const int SrvWhiteSlot = 3;
    private const int SrvAsphaltSlot = 4;
    private const int SrvTerrainSlot = 5;
    private const int SrvVehicleBaseSlot = 6;
    private const int MaxSrvSlots = 64;

    private readonly ID3D12Device _device;
    private readonly ID3D12CommandQueue _uploadQueue;
    private readonly ID3D12DescriptorHeap _srvHeap;
    private readonly ID3D12DescriptorHeap _dsvHeap;
    private readonly ID3D12DescriptorHeap _hdrRtvHeap;
    private readonly uint _srvStride;
    private readonly uint _dsvStride;

    private readonly ID3D12RootSignature _rootSig;
    private readonly ID3D12PipelineState _skyPso;
    private readonly ID3D12PipelineState _shadowPso;
    private readonly ID3D12PipelineState _pbrOpaquePso;
    private readonly ID3D12PipelineState _pbrAlphaPso;
    private readonly ID3D12PipelineState _debugWirePso;
    private readonly ID3D12PipelineState _postPso;

    private readonly ID3D12Resource[] _cbUpload = new ID3D12Resource[FrameCount];
    private readonly nint[] _cbMapped = new nint[FrameCount];

    private ID3D12Resource? _hdrTarget;
    private ID3D12Resource? _sceneDepth;
    private ID3D12Resource? _shadowAtlas;
    private ID3D12Resource? _envCubemap;
    private ID3D12Resource? _whiteTex;
    private ID3D12Resource? _asphaltTex;
    private ID3D12Resource? _terrainTex;
    private readonly List<ID3D12Resource> _vehicleTextures = new();

    private int _shadowSize = 4096;
    private uint _width = 1280;
    private uint _height = 720;

    private readonly List<UploadedSubMesh> _vehicleParts = new();
    private readonly List<UploadedSubMesh> _rangeGunParts = new();
    private readonly float[] _gongFlash = new float[16];
    private float _rangeMuzzleFlash;
    private readonly List<(GpuMeshHandle Gpu, WorldPropDraw Prop)> _worldProps = new();
    private readonly Dictionary<DriveSubMesh, GpuMeshHandle> _meshCache = new();
    private readonly List<(Matrix4x4 World, float Alpha)> _skidMarks = new(MaxSkids);
    private readonly List<(Vector3 Pos, Vector3 Vel, float Life)> _sparks = new(128);
    private GpuMeshHandle? _skidQuad;
    private GpuMeshHandle? _contactAoQuad;
    private GpuMeshHandle? _sparkBox;
    private GpuMeshHandle? _debugBox;
    private GpuMeshHandle? _debugCylinder;

    private Vector3 _camPos = new(0, 3.2f, -26f);
    private Vector3 _camLook = new(0, 0.8f, -15f);
    private float _orbitAngle;
    private float _timeSec;

    public DriveQualityPreset QualityPreset { get; private set; } = DriveQualityPreset.Ultra;
    public bool ShineMode { get; set; } = true;
    public bool HeadlightsOn { get; set; } = true;
    public bool ShowCollisionOverlay { get; set; }
    public bool RangeMode { get; set; }
    public float RangeYaw { get; set; }
    public float RangePitch { get; set; }
    public float RangeRecoil { get; set; }

    public DriveRenderer(ID3D12Device device, ID3D12CommandQueue queue)
    {
        _device = device;
        _uploadQueue = queue;
        _srvStride = _device.GetDescriptorHandleIncrementSize(DescriptorHeapType.ConstantBufferViewShaderResourceViewUnorderedAccessView);
        _dsvStride = _device.GetDescriptorHandleIncrementSize(DescriptorHeapType.DepthStencilView);

        _srvHeap = _device.CreateDescriptorHeap(new DescriptorHeapDescription
        {
            Type = DescriptorHeapType.ConstantBufferViewShaderResourceViewUnorderedAccessView,
            DescriptorCount = MaxSrvSlots,
            Flags = DescriptorHeapFlags.ShaderVisible,
        });

        _dsvHeap = _device.CreateDescriptorHeap(new DescriptorHeapDescription
        {
            Type = DescriptorHeapType.DepthStencilView,
            DescriptorCount = 5,
            Flags = DescriptorHeapFlags.None,
        });

        _hdrRtvHeap = _device.CreateDescriptorHeap(new DescriptorHeapDescription
        {
            Type = DescriptorHeapType.RenderTargetView,
            DescriptorCount = 1,
            Flags = DescriptorHeapFlags.None,
        });

        _rootSig = CreateRootSignature();
        (_skyPso, _shadowPso, _pbrOpaquePso, _pbrAlphaPso, _debugWirePso, _postPso) = CreatePipelines();

        var totalCbBytes = (ulong)(FrameCbSlotBytes + ShadowCbSlotBytes * 4 + DrawCbSlotBytes * MaxDrawsPerFrame);
        for (var i = 0; i < FrameCount; i++)
        {
            _cbUpload[i] = _device.CreateCommittedResource(
                HeapProperties.UploadHeapProperties,
                HeapFlags.None,
                ResourceDescription.Buffer(totalCbBytes),
                ResourceStates.GenericRead);

            unsafe
            {
                void* mapped = null;
                _cbUpload[i].Map(0, null, &mapped).CheckError();
                _cbMapped[i] = (nint)mapped;
            }
        }

        _skidQuad = UploadSubMesh(GltfMeshLoader.CreateBoxMesh(
            Vector3.Zero,
            new Vector3(0.32f, 0.012f, 0.95f),
            new Vector4(0.025f, 0.025f, 0.028f, 0.78f),
            metallic: 0f,
            roughness: 0.95f));

        _contactAoQuad = UploadSubMesh(GltfMeshLoader.CreateBoxMesh(
            new Vector3(0f, 0.022f, 0f),
            new Vector3(2.15f, 0.008f, 4.75f),
            new Vector4(0.0f, 0.0f, 0.0f, 0.72f),
            metallic: 0f,
            roughness: 1.0f));

        _sparkBox = UploadSubMesh(GltfMeshLoader.CreateBoxMesh(
            Vector3.Zero,
            new Vector3(0.09f, 0.09f, 0.24f),
            new Vector4(1f, 0.75f, 0.2f, 1f),
            emissive: new Vector3(12f, 6.5f, 1.4f)));

        _debugBox = UploadSubMesh(GltfMeshLoader.CreateBoxMesh(
            Vector3.Zero,
            Vector3.One,
            new Vector4(1f, 1f, 1f, 1f)));

        _debugCylinder = UploadSubMesh(CreateUnitCylinder(14));

        RebuildShadowAtlas(4096);
        BuildStaticTextures();
        BuildSkyCubemap("race_circuit", "clear_noon");
    }

    public void SetQualityPreset(DriveQualityPreset preset)
    {
        if (QualityPreset == preset) return;
        QualityPreset = preset;
        var targetShadow = preset switch
        {
            DriveQualityPreset.Ultra => 4096,
            DriveQualityPreset.High => 2048,
            _ => 1024,
        };
        RebuildShadowAtlas(targetShadow);
    }

    public void UpdateAtmosphereCubemap(string env, string weather)
    {
        BuildSkyCubemap(env, weather);
    }

    private GpuDescriptorHandle GpuSrvAt(int slot) =>
        new() { Ptr = _srvHeap.GetGPUDescriptorHandleForHeapStart().Ptr + (ulong)slot * _srvStride };

    private CpuDescriptorHandle CpuSrvAt(int slot) =>
        new() { Ptr = _srvHeap.GetCPUDescriptorHandleForHeapStart().Ptr + (nuint)(slot * _srvStride) };

    private CpuDescriptorHandle CpuDsvAt(int slot) =>
        new() { Ptr = _dsvHeap.GetCPUDescriptorHandleForHeapStart().Ptr + (nuint)(slot * _dsvStride) };

    public void Resize(uint width, uint height)
    {
        _width = Math.Max(1, width);
        _height = Math.Max(1, height);

        _hdrTarget?.Dispose();
        _sceneDepth?.Dispose();

        _hdrTarget = _device.CreateCommittedResource(
            HeapProperties.DefaultHeapProperties,
            HeapFlags.None,
            ResourceDescription.Texture2D(
                Format.R16G16B16A16_Float,
                _width,
                _height,
                1,
                1,
                1,
                0,
                ResourceFlags.AllowRenderTarget),
            ResourceStates.PixelShaderResource,
            new ClearValue(Format.R16G16B16A16_Float, new Color4(0.02f, 0.03f, 0.06f, 1f)));

        _sceneDepth = _device.CreateCommittedResource(
            HeapProperties.DefaultHeapProperties,
            HeapFlags.None,
            ResourceDescription.Texture2D(
                Format.D32_Float,
                _width,
                _height,
                1,
                1,
                1,
                0,
                ResourceFlags.AllowDepthStencil),
            ResourceStates.DepthWrite,
            new ClearValue(Format.D32_Float, 1.0f, 0));

        var rtvHandle = _hdrRtvHeap.GetCPUDescriptorHandleForHeapStart();
        _device.CreateRenderTargetView(_hdrTarget, null, rtvHandle);

        var dsvHandle = _dsvHeap.GetCPUDescriptorHandleForHeapStart();
        _device.CreateDepthStencilView(_sceneDepth, null, dsvHandle);

        var hdrSrvHandle = CpuSrvAt(2);
        _device.CreateShaderResourceView(_hdrTarget, new ShaderResourceViewDescription
        {
            Format = Format.R16G16B16A16_Float,
            ViewDimension = ShaderResourceViewDimension.Texture2D,
            Shader4ComponentMapping = ShaderComponentMapping.Default,
            Texture2D = new Texture2DShaderResourceView { MipLevels = 1 },
        }, hdrSrvHandle);
    }

    public void LoadVehicle(VehicleMeshAsset asset)
    {
        foreach (var part in _vehicleParts) part.Gpu.Dispose();
        _vehicleParts.Clear();
        foreach (var tex in _vehicleTextures) tex.Dispose();
        _vehicleTextures.Clear();

        var texSlotCursor = SrvVehicleBaseSlot;
        var uploadedByData = new Dictionary<DecodedTextureData, int>();

        foreach (var sub in asset.Parts)
        {
            var srvSlot = SrvWhiteSlot;
            if (sub.BaseColorTexture is not null)
            {
                if (!uploadedByData.TryGetValue(sub.BaseColorTexture, out srvSlot))
                {
                    if (texSlotCursor < MaxSrvSlots)
                    {
                        var res = UploadRgbaTexture2D(
                            sub.BaseColorTexture.Width,
                            sub.BaseColorTexture.Height,
                            sub.BaseColorTexture.RgbaPixels);
                        _vehicleTextures.Add(res);
                        srvSlot = texSlotCursor++;
                        var handle = CpuSrvAt(srvSlot);
                        _device.CreateShaderResourceView(res, new ShaderResourceViewDescription
                        {
                            Format = Format.R8G8B8A8_UNorm,
                            ViewDimension = ShaderResourceViewDimension.Texture2D,
                            Shader4ComponentMapping = ShaderComponentMapping.Default,
                            Texture2D = new Texture2DShaderResourceView { MipLevels = 1 },
                        }, handle);
                        uploadedByData[sub.BaseColorTexture] = srvSlot;
                    }
                    else
                    {
                        srvSlot = SrvWhiteSlot;
                    }
                }
            }

            _vehicleParts.Add(new UploadedSubMesh
            {
                Gpu = UploadSubMesh(sub),
                Meta = sub,
                SrvSlot = srvSlot,
            });
        }
    }

    /// <summary>Uploads the first-person range viewmodel (real GLB or procedural).</summary>
    public void LoadRangeGun(VehicleMeshAsset asset)
    {
        foreach (var part in _rangeGunParts) part.Gpu.Dispose();
        _rangeGunParts.Clear();
        foreach (var sub in asset.Parts)
        {
            _rangeGunParts.Add(new UploadedSubMesh
            {
                Gpu = UploadSubMesh(sub),
                Meta = sub,
                SrvSlot = SrvWhiteSlot,
            });
        }
    }

    public void PulseGong(int index)
    {
        if (index >= 0 && index < _gongFlash.Length) _gongFlash[index] = 0.55f;
    }

    public void TriggerMuzzleFlash() => _rangeMuzzleFlash = 0.06f;

    public void LoadWorld(List<WorldPropDraw> props)
    {
        foreach (var gpu in _meshCache.Values) gpu.Dispose();
        _meshCache.Clear();
        _worldProps.Clear();

        foreach (var p in props)
        {
            if (!_meshCache.TryGetValue(p.Mesh, out var gpu))
            {
                gpu = UploadSubMesh(p.Mesh);
                _meshCache[p.Mesh] = gpu;
            }
            _worldProps.Add((gpu, p));
        }
    }

    public void AddSkidMark(Vector3 pos, float headingRad)
    {
        if (_skidMarks.Count >= MaxSkids) _skidMarks.RemoveAt(0);
        var m = Matrix4x4.CreateRotationY(headingRad) * Matrix4x4.CreateTranslation(pos);
        _skidMarks.Add((m, 0.78f));
    }

    public void ClearSkidMarks()
    {
        _skidMarks.Clear();
        _sparks.Clear();
    }

    public void AddImpactSparks(Vector3 hitPos)
    {
        var rng = Random.Shared;
        for (var i = 0; i < 14; i++)
        {
            if (_sparks.Count >= 120) _sparks.RemoveAt(0);
            var vel = new Vector3(
                (float)(rng.NextDouble() * 10 - 5),
                (float)(rng.NextDouble() * 5 + 2.5),
                (float)(rng.NextDouble() * 10 - 5));
            _sparks.Add((hitPos, vel, 0.45f + (float)rng.NextDouble() * 0.25f));
        }
    }

    public void Render(
        ID3D12GraphicsCommandList4 cmd,
        int frameIndex,
        CpuDescriptorHandle backBufferRtv,
        ID3D12Resource backBuffer,
        NativeTelemetrySnapshot t,
        double dtSec,
        ReadOnlySpan<DrivePhysics.DynamicPropState> dynamicProps = default,
        IReadOnlyList<WorldCollider>? colliders = null,
        IReadOnlySet<int>? collidingIndices = null)
    {
        if (_hdrTarget is null || _sceneDepth is null || _shadowAtlas is null || _envCubemap is null) return;

        _timeSec += (float)dtSec;
        var aspect = _width / (float)Math.Max(1, _height);
        var speedNorm = Math.Clamp(t.SpeedKmh / 280f, 0f, 1f);
        var range = RangeMode;

        var (view, proj, camPos) = ComputeCamera(t, aspect, speedNorm, (float)dtSec);
        var viewProj = view * proj;
        Matrix4x4.Invert(viewProj, out var invViewProj);

        var (sunDir, sunCol, zenithCol, horizonCol, sunIntensity, wetness, fogDensity, exposure) =
            EvaluateAtmosphere(range ? "clear_noon" : t.Environment, t.Weather, new Vector2(t.X, t.Z));

        var carPos = range ? Vector3.Zero : new Vector3(t.X, WorldTerrain.Height(t.X, t.Z), t.Z);
        var cascadeDistances = new[] { 18f, 52f, 130f, 320f };
        var cascades = new Matrix4x4[4];
        for (var c = 0; c < 4; c++)
        {
            cascades[c] = ComputeCascadeMatrix(carPos, sunDir, cascadeDistances[c], _shadowSize);
        }

        var fwd = new Vector3(MathF.Sin(t.HeadingRad), 0f, MathF.Cos(t.HeadingRad));
        var right = new Vector3(MathF.Cos(t.HeadingRad), 0f, -MathF.Sin(t.HeadingRad));
        var hlLeft = carPos + fwd * 2.15f - right * 0.68f + Vector3.UnitY * 0.58f;
        var hlRight = carPos + fwd * 2.15f + right * 0.68f + Vector3.UnitY * 0.58f;
        var hlPower = (HeadlightsOn || t.Weather is "midnight" or "rainstorm" || t.Environment == "night_neon_city") ? 1f : 0f;

        var frameCb = new FrameCBData
        {
            ViewProj = Matrix4x4.Transpose(viewProj),
            InvViewProj = Matrix4x4.Transpose(invViewProj),
            Cascade0 = Matrix4x4.Transpose(cascades[0]),
            Cascade1 = Matrix4x4.Transpose(cascades[1]),
            Cascade2 = Matrix4x4.Transpose(cascades[2]),
            Cascade3 = Matrix4x4.Transpose(cascades[3]),
            CascadeSplits = new Vector4(cascadeDistances[0], cascadeDistances[1], cascadeDistances[2], 0.045f),
            CameraPos = new Vector4(camPos, _timeSec),
            SunDir = new Vector4(sunDir, sunIntensity),
            SunColor = new Vector4(sunCol, wetness),
            SkyZenith = new Vector4(zenithCol, fogDensity),
            SkyHorizon = new Vector4(horizonCol, ShineMode ? 1f : 0f),
            HeadlightPosL = new Vector4(hlLeft, hlPower),
            HeadlightPosR = new Vector4(hlRight, speedNorm),
            HeadlightDir = new Vector4(Vector3.Normalize(fwd + new Vector3(0, -0.08f, 0)), exposure),
            ScreenParams = new Vector4(_width, _height, _shadowSize, (float)QualityPreset),
        };
        WriteStruct(_cbMapped[frameIndex], frameCb);

        var carWorld =
            Matrix4x4.CreateRotationX(t.PitchRad) *
            Matrix4x4.CreateRotationZ(t.RollRad) *
            Matrix4x4.CreateRotationY(t.HeadingRad) *
            Matrix4x4.CreateTranslation(t.X, 0.02f, t.Z);

        var drawCursor = 0;
        var baseGpuAddr = _cbUpload[frameIndex].GPUVirtualAddress;
        var baseCpuPtr = _cbMapped[frameIndex];

        ulong AllocDrawCb(in DrawCBData data)
        {
            if (drawCursor >= MaxDrawsPerFrame) return baseGpuAddr;
            var offset = FrameCbSlotBytes + ShadowCbSlotBytes * 4 + drawCursor * DrawCbSlotBytes;
            WriteStruct(baseCpuPtr + offset, data);
            drawCursor++;
            return baseGpuAddr + (ulong)offset;
        }

        var worldCbAddrs = new ulong[_worldProps.Count];
        var carXZ = range ? Vector2.Zero : new Vector2(t.X, t.Z);
        var propVisible = new bool[_worldProps.Count];
        var propShadowVisible = new bool[_worldProps.Count];
        for (var i = 0; i < _worldProps.Count; i++)
        {
            var prop = _worldProps[i].Prop;
            if (prop.AlwaysDraw)
            {
                propVisible[i] = true;
                propShadowVisible[i] = prop.CastShadow;
            }
            else
            {
                var d2 = Vector2.DistanceSquared(carXZ, new Vector2(prop.BoundsCenter.X, prop.BoundsCenter.Z));
                propVisible[i] = d2 < 920f * 920f;
                propShadowVisible[i] = prop.CastShadow && d2 < 340f * 340f;
            }

            if (!propVisible[i]) continue;

            var propWorld = prop.World;
            var gongFlash = 0f;
            if (range && prop.RangeGongIndex >= 0)
            {
                var gi = prop.RangeGongIndex;
                if (gi < _gongFlash.Length && _gongFlash[gi] > 0f)
                {
                    _gongFlash[gi] = MathF.Max(0f, _gongFlash[gi] - (float)dtSec);
                    gongFlash = _gongFlash[gi];
                    var angle = MathF.Sin(gongFlash * 46f) * gongFlash * 0.35f;
                    var baseCenter = prop.BoundsCenter;
                    propWorld =
                        Matrix4x4.CreateTranslation(-baseCenter) *
                        Matrix4x4.CreateRotationX(angle) *
                        Matrix4x4.CreateTranslation(baseCenter) *
                        propWorld;
                }
            }
            if (prop.DynamicPropIndex >= 0 && prop.DynamicPropIndex < dynamicProps.Length)
            {
                ref readonly var dp = ref dynamicProps[prop.DynamicPropIndex];
                if (dp.Knocked)
                {
                    propWorld =
                        Matrix4x4.CreateRotationX(dp.SpinX) *
                        Matrix4x4.CreateRotationZ(dp.SpinZ) *
                        propWorld *
                        Matrix4x4.CreateTranslation(dp.Offset);
                }
            }
            var gongGlow = gongFlash > 0f
                ? new Vector3(2.2f, 1.5f, 0.35f) * (gongFlash / 0.55f)
                : Vector3.Zero;
            worldCbAddrs[i] = AllocDrawCb(new DrawCBData
            {
                World = Matrix4x4.Transpose(propWorld),
                BaseColor = prop.Mesh.BaseColor,
                PbrParams = new Vector4(prop.Mesh.Metallic, prop.Mesh.Roughness, prop.Mesh.Clearcoat, prop.Mesh.MaterialFlags),
                EmissiveColor = new Vector4(prop.Mesh.Emissive + gongGlow, 1f),
            });
        }

        var vehicleCbAddrs = new ulong[_vehicleParts.Count];
        var suspY = Math.Clamp(t.SuspensionMm * 0.0008f, -0.04f, 0.04f);
        for (var i = 0; i < _vehicleParts.Count; i++)
        {
            var part = _vehicleParts[i];
            var emissive = part.Meta.Emissive;
            if (part.Meta.IsTaillight && t.LongitudinalG < -0.15f)
            {
                emissive *= 2.8f;
            }

            var partWorld = carWorld;
            if (part.Meta.WheelCorner != WheelCorner.None)
            {
                var isFront = part.Meta.WheelCorner is WheelCorner.FrontLeft or WheelCorner.FrontRight;
                var steerY = isFront ? t.SteerAngleRad : 0f;
                var pivot = part.Meta.Pivot;
                partWorld =
                    Matrix4x4.CreateTranslation(-pivot) *
                    Matrix4x4.CreateRotationX(t.WheelSpinRad) *
                    Matrix4x4.CreateRotationY(steerY) *
                    Matrix4x4.CreateTranslation(pivot + new Vector3(0f, suspY, 0f)) *
                    carWorld;
            }

            vehicleCbAddrs[i] = AllocDrawCb(new DrawCBData
            {
                World = Matrix4x4.Transpose(partWorld),
                BaseColor = part.Meta.BaseColor,
                PbrParams = new Vector4(part.Meta.Metallic, part.Meta.Roughness, part.Meta.Clearcoat, 0),
                EmissiveColor = new Vector4(emissive, 1f),
            });
        }

        var rangeGunCbAddrs = new ulong[_rangeGunParts.Count];
        var rangeMuzzleWorld = Matrix4x4.Identity;
        if (range)
        {
            var yaw = RangeYaw;
            var pitch = RangePitch;
            var gFwd = new Vector3(
                MathF.Sin(yaw) * MathF.Cos(pitch),
                MathF.Sin(pitch),
                MathF.Cos(yaw) * MathF.Cos(pitch));
            var gRight = Vector3.Normalize(Vector3.Cross(Vector3.UnitY, gFwd));
            var gUp = Vector3.Cross(gFwd, gRight);
            var eye = _camPos + gFwd * 0.45f + gRight * 0.17f - gUp * 0.185f - gFwd * (RangeRecoil * 0.11f);
            var gunWorld =
                Matrix4x4.CreateScale(0.55f) *
                Matrix4x4.CreateFromYawPitchRoll(yaw, pitch, 0f) *
                Matrix4x4.CreateTranslation(eye);
            for (var i = 0; i < _rangeGunParts.Count; i++)
            {
                var part = _rangeGunParts[i];
                rangeGunCbAddrs[i] = AllocDrawCb(new DrawCBData
                {
                    World = Matrix4x4.Transpose(gunWorld),
                    BaseColor = part.Meta.BaseColor,
                    PbrParams = new Vector4(part.Meta.Metallic, part.Meta.Roughness, part.Meta.Clearcoat, 0),
                    EmissiveColor = new Vector4(part.Meta.Emissive, 1f),
                });
            }

            var muzzleLocal = new Vector3(0f, 0.055f, 1.02f);
            rangeMuzzleWorld = Matrix4x4.CreateScale(0.11f) * Matrix4x4.CreateTranslation(Vector3.Transform(muzzleLocal, gunWorld));
            RangeRecoil = MathF.Max(0f, RangeRecoil - (float)dtSec * 7f);
        }

        cmd.SetGraphicsRootSignature(_rootSig);
        cmd.SetDescriptorHeaps(_srvHeap);
        cmd.SetGraphicsRootConstantBufferView(0, baseGpuAddr);
        cmd.IASetPrimitiveTopology(Vortice.Direct3D.PrimitiveTopology.TriangleList);

        cmd.SetGraphicsRootDescriptorTable(3, GpuSrvAt(0));
        cmd.SetGraphicsRootDescriptorTable(4, GpuSrvAt(SrvWhiteSlot));

        // 1) 4-Cascade Shadow Atlas Pass
        cmd.ResourceBarrierTransition(_shadowAtlas, ResourceStates.PixelShaderResource, ResourceStates.DepthWrite);
        cmd.RSSetViewport(new Viewport(0, 0, _shadowSize, _shadowSize));
        cmd.RSSetScissorRect(new RectI(0, 0, _shadowSize, _shadowSize));
        cmd.SetPipelineState(_shadowPso);

        for (var c = 0; c < 4; c++)
        {
            var scOffset = FrameCbSlotBytes + c * ShadowCbSlotBytes;
            WriteStruct(baseCpuPtr + scOffset, new ShadowCascadeCBData { LightViewProj = Matrix4x4.Transpose(cascades[c]) });
            cmd.SetGraphicsRootConstantBufferView(2, baseGpuAddr + (ulong)scOffset);

            var dsv = CpuDsvAt(1 + c);
            cmd.OMSetRenderTargets(Array.Empty<CpuDescriptorHandle>(), dsv);
            cmd.ClearDepthStencilView(dsv, ClearFlags.Depth, 1.0f, 0);

            for (var i = 0; i < _worldProps.Count; i++)
            {
                if (!propShadowVisible[i]) continue;
                var (gpu, _) = _worldProps[i];
                cmd.SetGraphicsRootConstantBufferView(1, worldCbAddrs[i]);
                cmd.IASetVertexBuffers(0, gpu.Vbv);
                cmd.IASetIndexBuffer(gpu.Ibv);
                cmd.DrawIndexedInstanced(gpu.IndexCount, 1, 0, 0, 0);
            }

            for (var i = 0; i < _vehicleParts.Count; i++)
            {
                if (range) break;
                var part = _vehicleParts[i];
                cmd.SetGraphicsRootConstantBufferView(1, vehicleCbAddrs[i]);
                cmd.IASetVertexBuffers(0, part.Gpu.Vbv);
                cmd.IASetIndexBuffer(part.Gpu.Ibv);
                cmd.DrawIndexedInstanced(part.Gpu.IndexCount, 1, 0, 0, 0);
            }
        }
        cmd.ResourceBarrierTransition(_shadowAtlas, ResourceStates.DepthWrite, ResourceStates.PixelShaderResource);

        // 2) HDR Sky + Scene PBR Pass
        cmd.ResourceBarrierTransition(_hdrTarget, ResourceStates.PixelShaderResource, ResourceStates.RenderTarget);
        var hdrRtv = _hdrRtvHeap.GetCPUDescriptorHandleForHeapStart();
        var sceneDsv = _dsvHeap.GetCPUDescriptorHandleForHeapStart();

        cmd.RSSetViewport(new Viewport(0, 0, _width, _height));
        cmd.RSSetScissorRect(new RectI(0, 0, (int)_width, (int)_height));
        cmd.OMSetRenderTargets(hdrRtv, sceneDsv);
        cmd.ClearRenderTargetView(hdrRtv, new Color4(0.02f, 0.03f, 0.06f, 1f));
        cmd.ClearDepthStencilView(sceneDsv, ClearFlags.Depth, 1.0f, 0);

        // Sky fullscreen triangle
        cmd.SetPipelineState(_skyPso);
        cmd.DrawInstanced(3, 1, 0, 0);

        // Bind ShadowAtlas (t0) + EnvCubemap (t1) at slot 3
        cmd.SetPipelineState(_pbrOpaquePso);
        cmd.SetGraphicsRootDescriptorTable(3, GpuSrvAt(0));

        // Draw opaque world props (spatial-culled)
        for (var i = 0; i < _worldProps.Count; i++)
        {
            if (!propVisible[i]) continue;
            var (gpu, prop) = _worldProps[i];
            var texSlot = (prop.Mesh.MaterialFlags & 1) != 0
                ? SrvAsphaltSlot
                : ((prop.Mesh.MaterialFlags & 8) != 0 ? SrvTerrainSlot : SrvWhiteSlot);
            cmd.SetGraphicsRootDescriptorTable(4, GpuSrvAt(texSlot));
            cmd.SetGraphicsRootConstantBufferView(1, worldCbAddrs[i]);
            cmd.IASetVertexBuffers(0, gpu.Vbv);
            cmd.IASetIndexBuffer(gpu.Ibv);
            cmd.DrawIndexedInstanced(gpu.IndexCount, 1, 0, 0, 0);
        }

        // Draw opaque vehicle parts
        for (var i = 0; i < _vehicleParts.Count; i++)
        {
            var part = _vehicleParts[i];
            if (range) break;
            if (part.Meta.IsTransparent) continue;
            cmd.SetGraphicsRootDescriptorTable(4, GpuSrvAt(part.SrvSlot));
            cmd.SetGraphicsRootConstantBufferView(1, vehicleCbAddrs[i]);
            cmd.IASetVertexBuffers(0, part.Gpu.Vbv);
            cmd.IASetIndexBuffer(part.Gpu.Ibv);
            cmd.DrawIndexedInstanced(part.Gpu.IndexCount, 1, 0, 0, 0);
        }

        // First-person range viewmodel + muzzle flash
        if (range)
        {
            for (var i = 0; i < _rangeGunParts.Count; i++)
            {
                var part = _rangeGunParts[i];
                cmd.SetGraphicsRootDescriptorTable(4, GpuSrvAt(part.SrvSlot));
                cmd.SetGraphicsRootConstantBufferView(1, rangeGunCbAddrs[i]);
                cmd.IASetVertexBuffers(0, part.Gpu.Vbv);
                cmd.IASetIndexBuffer(part.Gpu.Ibv);
                cmd.DrawIndexedInstanced(part.Gpu.IndexCount, 1, 0, 0, 0);
            }

            if (_rangeMuzzleFlash > 0f && _sparkBox is not null)
            {
                _rangeMuzzleFlash = MathF.Max(0f, _rangeMuzzleFlash - (float)dtSec);
                var flashCb = AllocDrawCb(new DrawCBData
                {
                    World = Matrix4x4.Transpose(rangeMuzzleWorld),
                    BaseColor = new Vector4(1f, 0.82f, 0.35f, 1f),
                    PbrParams = new Vector4(0f, 0.3f, 0f, 0f),
                    EmissiveColor = new Vector4(18f, 9f, 2f, 1f),
                });
                cmd.SetGraphicsRootConstantBufferView(1, flashCb);
                cmd.IASetVertexBuffers(0, _sparkBox.Vbv);
                cmd.IASetIndexBuffer(_sparkBox.Ibv);
                cmd.DrawIndexedInstanced(_sparkBox.IndexCount, 1, 0, 0, 0);
            }
        }

        // Alpha-blended pass: Contact AO Shadow + Skidmarks + Impact Sparks + Vehicle Glass
        cmd.SetPipelineState(_pbrAlphaPso);
        cmd.SetGraphicsRootDescriptorTable(4, GpuSrvAt(SrvWhiteSlot));

        if (!range && _contactAoQuad is not null)
        {
            var aoWorld = Matrix4x4.CreateRotationY(t.HeadingRad) * Matrix4x4.CreateTranslation(t.X, 0.008f, t.Z);
            var aoCb = AllocDrawCb(new DrawCBData
            {
                World = Matrix4x4.Transpose(aoWorld),
                BaseColor = new Vector4(0f, 0f, 0f, 0.72f),
                PbrParams = new Vector4(0f, 1f, 0f, 0f),
                EmissiveColor = new Vector4(Vector3.Zero, 1f),
            });
            cmd.SetGraphicsRootConstantBufferView(1, aoCb);
            cmd.IASetVertexBuffers(0, _contactAoQuad.Vbv);
            cmd.IASetIndexBuffer(_contactAoQuad.Ibv);
            cmd.DrawIndexedInstanced(_contactAoQuad.IndexCount, 1, 0, 0, 0);
        }

        if (_sparkBox is not null && _sparks.Count > 0)
        {
            cmd.IASetVertexBuffers(0, _sparkBox.Vbv);
            cmd.IASetIndexBuffer(_sparkBox.Ibv);
            var fdt = (float)dtSec;
            for (var s = _sparks.Count - 1; s >= 0; s--)
            {
                var sp = _sparks[s];
                sp.Life -= fdt;
                if (sp.Life <= 0f)
                {
                    _sparks.RemoveAt(s);
                    continue;
                }
                sp.Pos += sp.Vel * fdt;
                sp.Vel.Y -= 18f * fdt;
                _sparks[s] = sp;
                var spWorld = Matrix4x4.CreateTranslation(sp.Pos);
                var spCb = AllocDrawCb(new DrawCBData
                {
                    World = Matrix4x4.Transpose(spWorld),
                    BaseColor = new Vector4(1f, 0.8f, 0.25f, Math.Clamp(sp.Life * 2f, 0f, 1f)),
                    PbrParams = new Vector4(0f, 0.3f, 0f, 0f),
                    EmissiveColor = new Vector4(14f, 7f, 1.5f, 1f),
                });
                cmd.SetGraphicsRootConstantBufferView(1, spCb);
                cmd.DrawIndexedInstanced(_sparkBox.IndexCount, 1, 0, 0, 0);
            }
        }
        if (!range && _skidQuad is not null && _skidMarks.Count > 0)
        {
            cmd.IASetVertexBuffers(0, _skidQuad.Vbv);
            cmd.IASetIndexBuffer(_skidQuad.Ibv);
            foreach (var (skidWorld, alpha) in _skidMarks)
            {
                var cbAddr = AllocDrawCb(new DrawCBData
                {
                    World = Matrix4x4.Transpose(skidWorld),
                    BaseColor = new Vector4(0.02f, 0.02f, 0.025f, alpha),
                    PbrParams = new Vector4(0f, 0.95f, 0f, 0f),
                    EmissiveColor = new Vector4(Vector3.Zero, 1f),
                });
                cmd.SetGraphicsRootConstantBufferView(1, cbAddr);
                cmd.DrawIndexedInstanced(_skidQuad.IndexCount, 1, 0, 0, 0);
            }
        }

        for (var i = 0; i < _vehicleParts.Count; i++)
        {
            var part = _vehicleParts[i];
            if (range) break;
            if (!part.Meta.IsTransparent) continue;
            cmd.SetGraphicsRootDescriptorTable(4, GpuSrvAt(part.SrvSlot));
            cmd.SetGraphicsRootConstantBufferView(1, vehicleCbAddrs[i]);
            cmd.IASetVertexBuffers(0, part.Gpu.Vbv);
            cmd.IASetIndexBuffer(part.Gpu.Ibv);
            cmd.DrawIndexedInstanced(part.Gpu.IndexCount, 1, 0, 0, 0);
        }

        // F3 Collision Debugging Overlay (Wireframe colliders in HDR pass)
        if (ShowCollisionOverlay && _debugBox is not null && _debugCylinder is not null)
        {
            cmd.SetPipelineState(_debugWirePso);
            cmd.SetGraphicsRootDescriptorTable(3, GpuSrvAt(0));
            cmd.SetGraphicsRootDescriptorTable(4, GpuSrvAt(SrvWhiteSlot));

            // Vehicle collision hull (Green, or Yellow when colliding)
            var carColColor = t.VehicleColliding
                ? new Vector4(1f, 0.92f, 0.1f, 1f)
                : new Vector4(0.1f, 1f, 0.25f, 1f);
            var carColEmissive = t.VehicleColliding
                ? new Vector3(2.8f, 2.4f, 0.2f)
                : new Vector3(0.2f, 2.5f, 0.5f);
            var hullWorld = Matrix4x4.CreateScale(1.92f, 1.10f, 4.50f) * Matrix4x4.CreateTranslation(0f, 0.55f, 0f) * carWorld;
            var hullCb = AllocDrawCb(new DrawCBData
            {
                World = Matrix4x4.Transpose(hullWorld),
                BaseColor = carColColor,
                PbrParams = new Vector4(0f, 0.5f, 0f, 0f),
                EmissiveColor = new Vector4(carColEmissive, 1f),
            });
            cmd.SetGraphicsRootConstantBufferView(1, hullCb);
            cmd.IASetVertexBuffers(0, _debugBox.Vbv);
            cmd.IASetIndexBuffer(_debugBox.Ibv);
            cmd.DrawIndexedInstanced(_debugBox.IndexCount, 1, 0, 0, 0);

            if (colliders is not null)
            {
                for (var i = 0; i < colliders.Count; i++)
                {
                    var col = colliders[i];
                    var isHit = collidingIndices is not null && collidingIndices.Contains(i);
                    Vector4 colColor;
                    Vector3 colEmissive;
                    if (isHit)
                    {
                        colColor = new Vector4(1f, 0.92f, 0.1f, 1f);
                        colEmissive = new Vector3(2.8f, 2.4f, 0.2f);
                    }
                    else if (col.IsBreakable)
                    {
                        colColor = new Vector4(1f, 0.55f, 0.1f, 1f);
                        colEmissive = new Vector3(2.4f, 1.1f, 0.1f);
                    }
                    else
                    {
                        colColor = new Vector4(1f, 0.15f, 0.15f, 1f);
                        colEmissive = new Vector3(2.4f, 0.2f, 0.2f);
                    }

                    var extraOffset = Vector3.Zero;
                    if (col.DynamicPropIndex >= 0 && col.DynamicPropIndex < dynamicProps.Length && dynamicProps[col.DynamicPropIndex].Knocked)
                    {
                        extraOffset = dynamicProps[col.DynamicPropIndex].Offset;
                    }

                    if (col.IsCircle)
                    {
                        var r = col.HalfExtents.X;
                        var w = Matrix4x4.CreateScale(r, 1.6f, r) *
                                Matrix4x4.CreateTranslation(col.Center.X + extraOffset.X, extraOffset.Y, col.Center.Y + extraOffset.Z);
                        var cb = AllocDrawCb(new DrawCBData
                        {
                            World = Matrix4x4.Transpose(w),
                            BaseColor = colColor,
                            PbrParams = new Vector4(0f, 0.5f, 0f, 0f),
                            EmissiveColor = new Vector4(colEmissive, 1f),
                        });
                        cmd.SetGraphicsRootConstantBufferView(1, cb);
                        cmd.IASetVertexBuffers(0, _debugCylinder.Vbv);
                        cmd.IASetIndexBuffer(_debugCylinder.Ibv);
                        cmd.DrawIndexedInstanced(_debugCylinder.IndexCount, 1, 0, 0, 0);
                    }
                    else
                    {
                        var w = Matrix4x4.CreateScale(col.HalfExtents.X * 2f, 1.6f, col.HalfExtents.Y * 2f) *
                                Matrix4x4.CreateRotationY(col.RotationY) *
                                Matrix4x4.CreateTranslation(col.Center.X + extraOffset.X, 0.8f + extraOffset.Y, col.Center.Y + extraOffset.Z);
                        var cb = AllocDrawCb(new DrawCBData
                        {
                            World = Matrix4x4.Transpose(w),
                            BaseColor = colColor,
                            PbrParams = new Vector4(0f, 0.5f, 0f, 0f),
                            EmissiveColor = new Vector4(colEmissive, 1f),
                        });
                        cmd.SetGraphicsRootConstantBufferView(1, cb);
                        cmd.IASetVertexBuffers(0, _debugBox.Vbv);
                        cmd.IASetIndexBuffer(_debugBox.Ibv);
                        cmd.DrawIndexedInstanced(_debugBox.IndexCount, 1, 0, 0, 0);
                    }
                }
            }
        }

        // 3) Post-Processing Pass (HDR -> BackBuffer ACES Filmic + Bloom + Vignette/CA)
        cmd.ResourceBarrierTransition(_hdrTarget, ResourceStates.RenderTarget, ResourceStates.PixelShaderResource);
        cmd.ResourceBarrierTransition(backBuffer, ResourceStates.Present, ResourceStates.RenderTarget);

        cmd.OMSetRenderTargets(backBufferRtv);
        cmd.SetPipelineState(_postPso);
        cmd.SetGraphicsRootDescriptorTable(3, GpuSrvAt(2));
        cmd.DrawInstanced(3, 1, 0, 0);

        cmd.ResourceBarrierTransition(backBuffer, ResourceStates.RenderTarget, ResourceStates.Present);
    }

    private (Matrix4x4 View, Matrix4x4 Proj, Vector3 Pos) ComputeCamera(
        NativeTelemetrySnapshot t,
        float aspect,
        float speedNorm,
        float dt)
    {
        if (RangeMode)
        {
            var eye = new Vector3(0f, 1.62f, 0.35f);
            var dir = new Vector3(
                MathF.Sin(RangeYaw) * MathF.Cos(RangePitch),
                MathF.Sin(RangePitch),
                MathF.Cos(RangeYaw) * MathF.Cos(RangePitch));
            _camPos = eye;
            _camLook = eye + dir * 30f;
            var rangeView = Matrix4x4.CreateLookAtLeftHanded(_camPos, _camLook, Vector3.UnitY);
            var rangeProj = Matrix4x4.CreatePerspectiveFieldOfViewLeftHanded(66f * MathF.PI / 180f, aspect, 0.02f, 400f);
            return (rangeView, rangeProj, _camPos);
        }

        var fwd = new Vector3(MathF.Sin(t.HeadingRad), 0f, MathF.Cos(t.HeadingRad));
        var right = new Vector3(MathF.Cos(t.HeadingRad), 0f, -MathF.Sin(t.HeadingRad));
        var carPos = new Vector3(t.X, WorldTerrain.Height(t.X, t.Z), t.Z);

        Vector3 targetPos;
        Vector3 targetLook;
        float fovDeg = 58f + speedNorm * 14f;

        switch (t.CameraMode)
        {
            case "hood":
                targetPos = carPos + fwd * 0.85f + Vector3.UnitY * 1.18f;
                targetLook = carPos + fwd * 22f + Vector3.UnitY * 0.95f;
                _camPos = targetPos;
                _camLook = targetLook;
                fovDeg = 64f + speedNorm * 10f;
                break;

            case "wheel":
                targetPos = carPos - fwd * 1.9f + right * 1.45f + Vector3.UnitY * 0.55f;
                targetLook = carPos + fwd * 12f + Vector3.UnitY * 0.45f;
                _camPos = targetPos;
                _camLook = targetLook;
                break;

            case "orbit":
                _orbitAngle += dt * 0.55f;
                targetPos = carPos + new Vector3(MathF.Sin(_orbitAngle) * 6.5f, 2.2f, MathF.Cos(_orbitAngle) * 6.5f);
                targetLook = carPos + Vector3.UnitY * 0.7f;
                _camPos = Vector3.Lerp(_camPos, targetPos, Math.Clamp(dt * 8f, 0f, 1f));
                _camLook = Vector3.Lerp(_camLook, targetLook, Math.Clamp(dt * 12f, 0f, 1f));
                break;

            default: // "chase"
                var dist = 5.9f + speedNorm * 0.9f;
                targetPos = carPos - fwd * dist + Vector3.UnitY * (2.05f + speedNorm * 0.2f);
                targetLook = carPos + fwd * 6.5f + Vector3.UnitY * 0.85f;
                var damp = Math.Clamp(dt * 9.5f, 0f, 1f);
                _camPos = Vector3.Lerp(_camPos, targetPos, damp);
                _camLook = Vector3.Lerp(_camLook, targetLook, Math.Clamp(dt * 14f, 0f, 1f));
                break;
        }

        var view = Matrix4x4.CreateLookAtLeftHanded(_camPos, _camLook, Vector3.UnitY);
        var proj = Matrix4x4.CreatePerspectiveFieldOfViewLeftHanded(fovDeg * MathF.PI / 180f, aspect, 0.25f, 950f);
        return (view, proj, _camPos);
    }

    private static Matrix4x4 ComputeCascadeMatrix(Vector3 center, Vector3 sunDir, float halfExtent, int shadowSize)
    {
        var lightPos = center + sunDir * 180f;
        var lightView = Matrix4x4.CreateLookAtLeftHanded(lightPos, center, Vector3.UnitY);
        var worldUnitsPerTexel = (halfExtent * 2f) / shadowSize;
        var originInLight = Vector3.Transform(center, lightView);
        originInLight.X = MathF.Floor(originInLight.X / worldUnitsPerTexel) * worldUnitsPerTexel;
        originInLight.Y = MathF.Floor(originInLight.Y / worldUnitsPerTexel) * worldUnitsPerTexel;

        var lightProj = Matrix4x4.CreateOrthographicOffCenterLeftHanded(
            originInLight.X - halfExtent,
            originInLight.X + halfExtent,
            originInLight.Y - halfExtent,
            originInLight.Y + halfExtent,
            10f,
            420f);
        return lightView * lightProj;
    }

    private static (Vector3 SunDir, Vector3 SunCol, Vector3 Zenith, Vector3 Horizon, float SunInt, float Wetness, float Fog, float Exposure)
        EvaluateAtmosphere(string env, string weather, Vector2 carPos = default)
    {
        var effectiveWeather = (env == "night_neon_city" && weather == "clear_noon") ? "midnight" : weather;
        if (effectiveWeather == "clear_noon")
        {
            var biome = RegionGraph.EvaluateBiomeBlend(carPos);
            return (
                Vector3.Normalize(new Vector3(0.48f, 0.72f, 0.44f)),
                biome.SunColor,
                biome.SkyZenith,
                biome.SkyHorizon,
                3.2f, biome.Wetness, biome.FogDensity, 1.15f);
        }

        return effectiveWeather switch
        {
            "golden_sunset" => (
                Vector3.Normalize(new Vector3(-0.75f, 0.22f, 0.63f)),
                new Vector3(1.0f, 0.58f, 0.26f),
                new Vector3(0.08f, 0.14f, 0.34f),
                new Vector3(0.95f, 0.48f, 0.24f),
                3.2f, 0.08f, 0.0018f, 1.15f),

            "midnight" => (
                Vector3.Normalize(new Vector3(0.3f, 0.55f, -0.7f)),
                new Vector3(0.32f, 0.45f, 0.78f),
                new Vector3(0.012f, 0.018f, 0.045f),
                new Vector3(0.045f, 0.065f, 0.12f),
                0.55f, env == "night_neon_city" ? 0.85f : 0.15f, 0.0022f, 1.45f),

            "rainstorm" => (
                Vector3.Normalize(new Vector3(0.25f, 0.62f, 0.74f)),
                new Vector3(0.55f, 0.62f, 0.72f),
                new Vector3(0.09f, 0.11f, 0.15f),
                new Vector3(0.22f, 0.26f, 0.32f),
                1.55f, 0.95f, 0.0030f, 1.25f),

            "alpine_snow" => (
                Vector3.Normalize(new Vector3(0.45f, 0.55f, 0.70f)),
                new Vector3(0.92f, 0.95f, 1.0f),
                new Vector3(0.24f, 0.38f, 0.56f),
                new Vector3(0.62f, 0.72f, 0.84f),
                2.8f, 0.25f, 0.0018f, 1.05f),

            _ => ( // clear_noon
                Vector3.Normalize(new Vector3(0.48f, 0.76f, 0.44f)),
                new Vector3(1.0f, 0.97f, 0.91f),
                new Vector3(0.09f, 0.30f, 0.78f),
                new Vector3(0.52f, 0.72f, 0.94f),
                3.2f, 0.0f, 0.0009f, 1.15f),
        };
    }

    private void BuildStaticTextures()
    {
        // 1x1 White default texture
        _whiteTex = UploadRgbaTexture2D(1, 1, new byte[] { 255, 255, 255, 255 });
        _device.CreateShaderResourceView(_whiteTex, new ShaderResourceViewDescription
        {
            Format = Format.R8G8B8A8_UNorm,
            ViewDimension = ShaderResourceViewDimension.Texture2D,
            Shader4ComponentMapping = ShaderComponentMapping.Default,
            Texture2D = new Texture2DShaderResourceView { MipLevels = 1 },
        }, _srvHeap.GetCPUDescriptorHandleForHeapStart().Offset(SrvWhiteSlot, _srvStride));

        // 2048x2048 Tileable Asphalt Aggregate & Grass/Terrain PBR Textures (Anisotropic 16x)
        const uint size = 2048;
        var asphalt = new byte[size * size * 4];
        var terrain = new byte[size * size * 4];
        var rng = new Random(1337);
        for (var i = 0; i < size * size; i++)
        {
            var g = rng.Next(155, 245);
            var speck = rng.NextDouble() > 0.92 ? 35 : 0;
            var val = (byte)Math.Clamp(g + speck, 0, 255);
            asphalt[i * 4 + 0] = val;
            asphalt[i * 4 + 1] = val;
            asphalt[i * 4 + 2] = (byte)Math.Clamp(val + 4, 0, 255);
            asphalt[i * 4 + 3] = 255;

            var tv = rng.Next(175, 245);
            terrain[i * 4 + 0] = (byte)(tv * 0.85);
            terrain[i * 4 + 1] = (byte)tv;
            terrain[i * 4 + 2] = (byte)(tv * 0.75);
            terrain[i * 4 + 3] = 255;
        }

        _asphaltTex = UploadRgbaTexture2D(size, size, asphalt);
        _device.CreateShaderResourceView(_asphaltTex, new ShaderResourceViewDescription
        {
            Format = Format.R8G8B8A8_UNorm,
            ViewDimension = ShaderResourceViewDimension.Texture2D,
            Shader4ComponentMapping = ShaderComponentMapping.Default,
            Texture2D = new Texture2DShaderResourceView { MipLevels = 1 },
        }, _srvHeap.GetCPUDescriptorHandleForHeapStart().Offset(SrvAsphaltSlot, _srvStride));

        _terrainTex = UploadRgbaTexture2D(size, size, terrain);
        _device.CreateShaderResourceView(_terrainTex, new ShaderResourceViewDescription
        {
            Format = Format.R8G8B8A8_UNorm,
            ViewDimension = ShaderResourceViewDimension.Texture2D,
            Shader4ComponentMapping = ShaderComponentMapping.Default,
            Texture2D = new Texture2DShaderResourceView { MipLevels = 1 },
        }, _srvHeap.GetCPUDescriptorHandleForHeapStart().Offset(SrvTerrainSlot, _srvStride));
    }

    private void BuildSkyCubemap(string env, string weather)
    {
        const uint cubeSize = 64;
        const ushort mipLevels = 6;
        _envCubemap?.Dispose();

        _envCubemap = _device.CreateCommittedResource(
            HeapProperties.DefaultHeapProperties,
            HeapFlags.None,
            ResourceDescription.Texture2D(
                Format.R16G16B16A16_Float,
                cubeSize,
                cubeSize,
                6,
                mipLevels,
                1,
                0,
                ResourceFlags.None),
            ResourceStates.CopyDest);

        var (sunDir, sunCol, zenith, horizon, sunInt, _, _, _) = EvaluateAtmosphere(env, weather);
        var groundCol = horizon * 0.25f;

        // Upload all 6 faces x 6 mip levels via a single staging upload buffer
        var subresources = new List<SubresourceData>(6 * mipLevels);
        var stagingBuffers = new List<byte[]>();

        for (var face = 0; face < 6; face++)
        {
            for (var mip = 0; mip < mipLevels; mip++)
            {
                var dim = (int)(cubeSize >> mip);
                var rowBytes = dim * 8; // 4 x Half (2 bytes each)
                var data = new byte[rowBytes * dim];
                var blurFactor = mip / (float)(mipLevels - 1);

                for (var y = 0; y < dim; y++)
                {
                    for (var x = 0; x < dim; x++)
                    {
                        var u = (x + 0.5f) / dim * 2f - 1f;
                        var v = (y + 0.5f) / dim * 2f - 1f;
                        var dir = CubeFaceDir(face, u, v);

                        Vector3 c;
                        if (dir.Y >= 0f)
                        {
                            var t = MathF.Pow(1f - MathF.Min(dir.Y, 1f), 2.5f);
                            c = Vector3.Lerp(zenith, horizon, t);
                            var cosS = MathF.Max(Vector3.Dot(dir, sunDir), 0f);
                            var sunGlow = MathF.Pow(cosS, MathF.Max(4f, 120f * (1f - blurFactor))) * sunInt * 0.45f;
                            c += sunCol * sunGlow;
                        }
                        else
                        {
                            c = Vector3.Lerp(horizon * 0.5f, groundCol, MathF.Min(-dir.Y * 2.5f, 1f));
                        }

                        var idx = (y * dim + x) * 8;
                        BitConverter.TryWriteBytes(data.AsSpan(idx + 0, 2), (Half)c.X);
                        BitConverter.TryWriteBytes(data.AsSpan(idx + 2, 2), (Half)c.Y);
                        BitConverter.TryWriteBytes(data.AsSpan(idx + 4, 2), (Half)c.Z);
                        BitConverter.TryWriteBytes(data.AsSpan(idx + 6, 2), (Half)1.0f);
                    }
                }
                stagingBuffers.Add(data);
            }
        }

        UploadCubemapResources(_envCubemap, cubeSize, mipLevels, stagingBuffers);

        _device.CreateShaderResourceView(_envCubemap, new ShaderResourceViewDescription
        {
            Format = Format.R16G16B16A16_Float,
            ViewDimension = ShaderResourceViewDimension.TextureCube,
            Shader4ComponentMapping = ShaderComponentMapping.Default,
            TextureCube = new TextureCubeShaderResourceView { MipLevels = mipLevels },
        }, _srvHeap.GetCPUDescriptorHandleForHeapStart().Offset(1, _srvStride));
    }

    private static Vector3 CubeFaceDir(int face, float u, float v) => Vector3.Normalize(face switch
    {
        0 => new Vector3(1f, -v, -u),
        1 => new Vector3(-1f, -v, u),
        2 => new Vector3(u, 1f, v),
        3 => new Vector3(u, -1f, -v),
        4 => new Vector3(u, -v, 1f),
        _ => new Vector3(-u, -v, -1f),
    });

    private ID3D12Resource UploadRgbaTexture2D(uint width, uint height, byte[] rgba)
    {
        var tex = _device.CreateCommittedResource(
            HeapProperties.DefaultHeapProperties,
            HeapFlags.None,
            ResourceDescription.Texture2D(Format.R8G8B8A8_UNorm, width, height, 1, 1),
            ResourceStates.CopyDest);

        var rowPitch = AlignUp((int)(width * 4), 256);
        var uploadSize = (ulong)(rowPitch * (int)height);
        using var upload = _device.CreateCommittedResource(
            HeapProperties.UploadHeapProperties,
            HeapFlags.None,
            ResourceDescription.Buffer(uploadSize),
            ResourceStates.GenericRead);

        unsafe
        {
            void* mapped = null;
            upload.Map(0, null, &mapped).CheckError();
            var dst = (byte*)mapped;
            fixed (byte* src = rgba)
            {
                for (var y = 0; y < (int)height; y++)
                {
                    Buffer.MemoryCopy(src + y * (int)width * 4, dst + y * rowPitch, rowPitch, (int)width * 4);
                }
            }
            upload.Unmap(0);
        }

        using var alloc = _device.CreateCommandAllocator(CommandListType.Direct);
        using var cmd = _device.CreateCommandList<ID3D12GraphicsCommandList4>(CommandListType.Direct, alloc);

        var dstLoc = new TextureCopyLocation(tex, 0);
        var srcLoc = new TextureCopyLocation(upload, new PlacedSubresourceFootPrint
        {
            Offset = 0,
            Footprint = new SubresourceFootPrint(Format.R8G8B8A8_UNorm, width, height, 1, (uint)rowPitch),
        });
        cmd.CopyTextureRegion(dstLoc, 0, 0, 0, srcLoc);
        cmd.ResourceBarrierTransition(tex, ResourceStates.CopyDest, ResourceStates.PixelShaderResource);
        cmd.Close();

        _uploadQueue.ExecuteCommandList(cmd);
        FlushUploadQueue();
        return tex;
    }

    private void UploadCubemapResources(ID3D12Resource cubemap, uint baseSize, ushort mipLevels, List<byte[]> faceMipBytes)
    {
        // Compute total aligned upload buffer size
        var offsets = new List<ulong>(faceMipBytes.Count);
        var pitches = new List<int>(faceMipBytes.Count);
        ulong totalBytes = 0;

        for (var i = 0; i < faceMipBytes.Count; i++)
        {
            var mip = i % mipLevels;
            var dim = (int)(baseSize >> mip);
            var pitch = AlignUp(dim * 8, 256);
            totalBytes = (ulong)AlignUp((int)totalBytes, 512);
            offsets.Add(totalBytes);
            pitches.Add(pitch);
            totalBytes += (ulong)(pitch * dim);
        }

        using var upload = _device.CreateCommittedResource(
            HeapProperties.UploadHeapProperties,
            HeapFlags.None,
            ResourceDescription.Buffer(totalBytes),
            ResourceStates.GenericRead);

        unsafe
        {
            void* mapped = null;
            upload.Map(0, null, &mapped).CheckError();
            var dstBase = (byte*)mapped;
            for (var i = 0; i < faceMipBytes.Count; i++)
            {
                var mip = i % mipLevels;
                var dim = (int)(baseSize >> mip);
                var rowBytes = dim * 8;
                var pitch = pitches[i];
                var dst = dstBase + offsets[i];
                fixed (byte* src = faceMipBytes[i])
                {
                    for (var y = 0; y < dim; y++)
                    {
                        Buffer.MemoryCopy(src + y * rowBytes, dst + y * pitch, pitch, rowBytes);
                    }
                }
            }
            upload.Unmap(0);
        }

        using var alloc = _device.CreateCommandAllocator(CommandListType.Direct);
        using var cmd = _device.CreateCommandList<ID3D12GraphicsCommandList4>(CommandListType.Direct, alloc);

        for (var i = 0; i < faceMipBytes.Count; i++)
        {
            var mip = i % mipLevels;
            var dim = (uint)(baseSize >> mip);
            var dstLoc = new TextureCopyLocation(cubemap, (uint)i);
            var srcLoc = new TextureCopyLocation(upload, new PlacedSubresourceFootPrint
            {
                Offset = offsets[i],
                Footprint = new SubresourceFootPrint(Format.R16G16B16A16_Float, dim, dim, 1, (uint)pitches[i]),
            });
            cmd.CopyTextureRegion(dstLoc, 0, 0, 0, srcLoc);
        }

        cmd.ResourceBarrierTransition(cubemap, ResourceStates.CopyDest, ResourceStates.PixelShaderResource);
        cmd.Close();

        _uploadQueue.ExecuteCommandList(cmd);
        FlushUploadQueue();
    }

    private void FlushUploadQueue()
    {
        using var fence = _device.CreateFence(0);
        using var ev = new AutoResetEvent(false);
        _uploadQueue.Signal(fence, 1).CheckError();
        if (fence.CompletedValue < 1)
        {
            fence.SetEventOnCompletion(1, ev).CheckError();
            ev.WaitOne();
        }
    }

    private static int AlignUp(int value, int alignment) => (value + alignment - 1) & ~(alignment - 1);

    private void RebuildShadowAtlas(int size)
    {
        _shadowSize = size;
        _shadowAtlas?.Dispose();

        _shadowAtlas = _device.CreateCommittedResource(
            HeapProperties.DefaultHeapProperties,
            HeapFlags.None,
            ResourceDescription.Texture2D(
                Format.R32_Typeless,
                (uint)size,
                (uint)size,
                4,
                1,
                1,
                0,
                ResourceFlags.AllowDepthStencil),
            ResourceStates.PixelShaderResource,
            new ClearValue(Format.D32_Float, 1.0f, 0));

        for (var c = 0; c < 4; c++)
        {
            var dsv = _dsvHeap.GetCPUDescriptorHandleForHeapStart().Offset(1 + c, _dsvStride);
            _device.CreateDepthStencilView(_shadowAtlas, new DepthStencilViewDescription
            {
                Format = Format.D32_Float,
                ViewDimension = DepthStencilViewDimension.Texture2DArray,
                Texture2DArray = new Texture2DArrayDepthStencilView
                {
                    FirstArraySlice = (uint)c,
                    ArraySize = 1,
                    MipSlice = 0,
                },
            }, dsv);
        }

        var srv = _srvHeap.GetCPUDescriptorHandleForHeapStart();
        _device.CreateShaderResourceView(_shadowAtlas, new ShaderResourceViewDescription
        {
            Format = Format.R32_Float,
            ViewDimension = ShaderResourceViewDimension.Texture2DArray,
            Shader4ComponentMapping = ShaderComponentMapping.Default,
            Texture2DArray = new Texture2DArrayShaderResourceView
            {
                FirstArraySlice = 0,
                ArraySize = 4,
                MipLevels = 1,
            },
        }, srv);
    }

    private GpuMeshHandle UploadSubMesh(DriveSubMesh sub)
    {
        var vbBytes = (ulong)(sub.Vertices.Length * Marshal.SizeOf<DriveVertex>());
        var ibBytes = (ulong)(sub.Indices.Length * sizeof(uint));

        var vb = _device.CreateCommittedResource(
            HeapProperties.UploadHeapProperties,
            HeapFlags.None,
            ResourceDescription.Buffer(vbBytes),
            ResourceStates.GenericRead);

        var ib = _device.CreateCommittedResource(
            HeapProperties.UploadHeapProperties,
            HeapFlags.None,
            ResourceDescription.Buffer(ibBytes),
            ResourceStates.GenericRead);

        unsafe
        {
            void* vPtr = null;
            vb.Map(0, null, &vPtr).CheckError();
            fixed (DriveVertex* src = sub.Vertices)
            {
                Buffer.MemoryCopy(src, vPtr, vbBytes, vbBytes);
            }
            vb.Unmap(0);

            void* iPtr = null;
            ib.Map(0, null, &iPtr).CheckError();
            fixed (uint* src = sub.Indices)
            {
                Buffer.MemoryCopy(src, iPtr, ibBytes, ibBytes);
            }
            ib.Unmap(0);
        }

        return new GpuMeshHandle
        {
            VertexBuffer = vb,
            IndexBuffer = ib,
            Vbv = new VertexBufferView(vb.GPUVirtualAddress, (uint)vbBytes, (uint)Marshal.SizeOf<DriveVertex>()),
            Ibv = new IndexBufferView(ib.GPUVirtualAddress, (uint)ibBytes, Format.R32_UInt),
            IndexCount = (uint)sub.Indices.Length,
        };
    }

    private ID3D12RootSignature CreateRootSignature()
    {
        var srvRange0 = new DescriptorRange1(DescriptorRangeType.ShaderResourceView, 2, 0); // t0, t1
        var srvRange1 = new DescriptorRange1(DescriptorRangeType.ShaderResourceView, 1, 2); // t2
        var rootParams = new[]
        {
            new RootParameter1(RootParameterType.ConstantBufferView, new RootDescriptor1(0, 0), ShaderVisibility.All),
            new RootParameter1(RootParameterType.ConstantBufferView, new RootDescriptor1(1, 0), ShaderVisibility.All),
            new RootParameter1(RootParameterType.ConstantBufferView, new RootDescriptor1(2, 0), ShaderVisibility.Vertex),
            new RootParameter1(new RootDescriptorTable1(srvRange0), ShaderVisibility.Pixel),
            new RootParameter1(new RootDescriptorTable1(srvRange1), ShaderVisibility.Pixel),
        };

        var samplers = new[]
        {
            new StaticSamplerDescription
            {
                Filter = Filter.ComparisonMinMagLinearMipPoint,
                AddressU = TextureAddressMode.Border,
                AddressV = TextureAddressMode.Border,
                AddressW = TextureAddressMode.Border,
                MipLODBias = 0f,
                MaxAnisotropy = 1,
                ComparisonFunction = ComparisonFunction.LessEqual,
                BorderColor = StaticBorderColor.OpaqueWhite,
                MinLOD = 0f,
                MaxLOD = float.MaxValue,
                ShaderRegister = 0,
                RegisterSpace = 0,
                ShaderVisibility = ShaderVisibility.Pixel,
            },
            new StaticSamplerDescription
            {
                Filter = Filter.MinMagMipLinear,
                AddressU = TextureAddressMode.Clamp,
                AddressV = TextureAddressMode.Clamp,
                AddressW = TextureAddressMode.Clamp,
                MipLODBias = 0f,
                MaxAnisotropy = 1,
                ComparisonFunction = ComparisonFunction.Never,
                BorderColor = StaticBorderColor.OpaqueBlack,
                MinLOD = 0f,
                MaxLOD = float.MaxValue,
                ShaderRegister = 1,
                RegisterSpace = 0,
                ShaderVisibility = ShaderVisibility.Pixel,
            },
            new StaticSamplerDescription
            {
                Filter = Filter.Anisotropic,
                AddressU = TextureAddressMode.Wrap,
                AddressV = TextureAddressMode.Wrap,
                AddressW = TextureAddressMode.Wrap,
                MipLODBias = 0f,
                MaxAnisotropy = 16,
                ComparisonFunction = ComparisonFunction.Never,
                BorderColor = StaticBorderColor.OpaqueBlack,
                MinLOD = 0f,
                MaxLOD = float.MaxValue,
                ShaderRegister = 2,
                RegisterSpace = 0,
                ShaderVisibility = ShaderVisibility.Pixel,
            },
        };

        var desc = new VersionedRootSignatureDescription(
            new RootSignatureDescription1(
                RootSignatureFlags.AllowInputAssemblerInputLayout,
                rootParams,
                samplers));

        return _device.CreateRootSignature(desc);
    }

    private (ID3D12PipelineState Sky, ID3D12PipelineState Shadow, ID3D12PipelineState Opaque, ID3D12PipelineState Alpha, ID3D12PipelineState DebugWire, ID3D12PipelineState Post) CreatePipelines()
    {
        var inputLayout = new InputLayoutDescription(
            new InputElementDescription("POSITION", 0, Format.R32G32B32_Float, 0, 0),
            new InputElementDescription("NORMAL", 0, Format.R32G32B32_Float, 12, 0),
            new InputElementDescription("TEXCOORD", 0, Format.R32G32_Float, 24, 0));

        var skyVs = ShaderCompiler.Compile(DriveShaders.SkyHlsl, "SkyVS", "vs_5_0", "Sky.hlsl");
        var skyPs = ShaderCompiler.Compile(DriveShaders.SkyHlsl, "SkyPS", "ps_5_0", "Sky.hlsl");
        var shadowVs = ShaderCompiler.Compile(DriveShaders.ShadowHlsl, "ShadowVS", "vs_5_0", "Shadow.hlsl");
        var shadowPs = ShaderCompiler.Compile(DriveShaders.ShadowHlsl, "ShadowPS", "ps_5_0", "Shadow.hlsl");
        var pbrVs = ShaderCompiler.Compile(DriveShaders.PbrHlsl, "PbrVS", "vs_5_0", "Pbr.hlsl");
        var pbrPs = ShaderCompiler.Compile(DriveShaders.PbrHlsl, "PbrPS", "ps_5_0", "Pbr.hlsl");
        var postVs = ShaderCompiler.Compile(DriveShaders.PostHlsl, "PostVS", "vs_5_0", "Post.hlsl");
        var postPs = ShaderCompiler.Compile(DriveShaders.PostHlsl, "PostPS", "ps_5_0", "Post.hlsl");

        var skyPso = _device.CreateGraphicsPipelineState(new GraphicsPipelineStateDescription
        {
            RootSignature = _rootSig,
            VertexShader = skyVs,
            PixelShader = skyPs,
            BlendState = BlendDescription.Opaque,
            RasterizerState = RasterizerDescription.CullNone,
            DepthStencilState = DepthStencilDescription.None,
            PrimitiveTopologyType = PrimitiveTopologyType.Triangle,
            RenderTargetFormats = new[] { Format.R16G16B16A16_Float },
        });

        var shadowRaster = RasterizerDescription.CullNone;
        shadowRaster.DepthBias = 2500;
        shadowRaster.SlopeScaledDepthBias = 1.6f;
        var shadowPso = _device.CreateGraphicsPipelineState(new GraphicsPipelineStateDescription
        {
            RootSignature = _rootSig,
            VertexShader = shadowVs,
            PixelShader = shadowPs,
            InputLayout = inputLayout,
            BlendState = BlendDescription.Opaque,
            RasterizerState = shadowRaster,
            DepthStencilState = DepthStencilDescription.Default,
            DepthStencilFormat = Format.D32_Float,
            PrimitiveTopologyType = PrimitiveTopologyType.Triangle,
        });

        var pbrOpaquePso = _device.CreateGraphicsPipelineState(new GraphicsPipelineStateDescription
        {
            RootSignature = _rootSig,
            VertexShader = pbrVs,
            PixelShader = pbrPs,
            InputLayout = inputLayout,
            BlendState = BlendDescription.Opaque,
            RasterizerState = RasterizerDescription.CullNone,
            DepthStencilState = DepthStencilDescription.Default,
            DepthStencilFormat = Format.D32_Float,
            PrimitiveTopologyType = PrimitiveTopologyType.Triangle,
            RenderTargetFormats = new[] { Format.R16G16B16A16_Float },
        });

        var alphaDepth = DepthStencilDescription.Default;
        alphaDepth.DepthWriteMask = DepthWriteMask.Zero;
        var pbrAlphaPso = _device.CreateGraphicsPipelineState(new GraphicsPipelineStateDescription
        {
            RootSignature = _rootSig,
            VertexShader = pbrVs,
            PixelShader = pbrPs,
            InputLayout = inputLayout,
            BlendState = BlendDescription.NonPremultiplied,
            RasterizerState = RasterizerDescription.CullNone,
            DepthStencilState = alphaDepth,
            DepthStencilFormat = Format.D32_Float,
            PrimitiveTopologyType = PrimitiveTopologyType.Triangle,
            RenderTargetFormats = new[] { Format.R16G16B16A16_Float },
        });

        var wireRaster = RasterizerDescription.CullNone;
        wireRaster.FillMode = FillMode.Wireframe;
        var debugWirePso = _device.CreateGraphicsPipelineState(new GraphicsPipelineStateDescription
        {
            RootSignature = _rootSig,
            VertexShader = pbrVs,
            PixelShader = pbrPs,
            InputLayout = inputLayout,
            BlendState = BlendDescription.Opaque,
            RasterizerState = wireRaster,
            DepthStencilState = DepthStencilDescription.Default,
            DepthStencilFormat = Format.D32_Float,
            PrimitiveTopologyType = PrimitiveTopologyType.Triangle,
            RenderTargetFormats = new[] { Format.R16G16B16A16_Float },
        });

        var postPso = _device.CreateGraphicsPipelineState(new GraphicsPipelineStateDescription
        {
            RootSignature = _rootSig,
            VertexShader = postVs,
            PixelShader = postPs,
            BlendState = BlendDescription.Opaque,
            RasterizerState = RasterizerDescription.CullNone,
            DepthStencilState = DepthStencilDescription.None,
            PrimitiveTopologyType = PrimitiveTopologyType.Triangle,
            RenderTargetFormats = new[] { Format.B8G8R8A8_UNorm },
        });

        return (skyPso, shadowPso, pbrOpaquePso, pbrAlphaPso, debugWirePso, postPso);
    }

    private static DriveSubMesh CreateUnitCylinder(int segments)
    {
        var verts = new List<DriveVertex>();
        var indices = new List<uint>();
        for (var i = 0; i <= segments; i++)
        {
            var a = i / (float)segments * MathF.PI * 2f;
            var cos = MathF.Cos(a);
            var sin = MathF.Sin(a);
            var n = new Vector3(cos, 0f, sin);
            verts.Add(new DriveVertex { Position = new Vector3(cos, 0f, sin), Normal = n });
            verts.Add(new DriveVertex { Position = new Vector3(cos, 1f, sin), Normal = n });
        }
        for (var i = 0; i < segments; i++)
        {
            var b = (uint)(i * 2);
            indices.Add(b); indices.Add(b + 2); indices.Add(b + 3);
            indices.Add(b); indices.Add(b + 3); indices.Add(b + 1);
        }
        return new DriveSubMesh { Vertices = verts.ToArray(), Indices = indices.ToArray() };
    }

    private static unsafe void WriteStruct<T>(nint dst, in T value) where T : unmanaged
    {
        Unsafe.Copy((void*)dst, ref Unsafe.AsRef(in value));
    }

    public void Dispose()
    {
        foreach (var part in _vehicleParts) part.Gpu.Dispose();
        foreach (var tex in _vehicleTextures) tex.Dispose();
        foreach (var gpu in _meshCache.Values) gpu.Dispose();
        _skidQuad?.Dispose();
        _contactAoQuad?.Dispose();
        _sparkBox?.Dispose();
        _debugBox?.Dispose();
        _debugCylinder?.Dispose();
        _hdrTarget?.Dispose();
        _sceneDepth?.Dispose();
        _shadowAtlas?.Dispose();
        _envCubemap?.Dispose();
        _whiteTex?.Dispose();
        _asphaltTex?.Dispose();
        _terrainTex?.Dispose();

        for (var i = 0; i < FrameCount; i++)
        {
            _cbUpload[i].Unmap(0);
            _cbUpload[i].Dispose();
        }

        _skyPso.Dispose();
        _shadowPso.Dispose();
        _pbrOpaquePso.Dispose();
        _pbrAlphaPso.Dispose();
        _debugWirePso.Dispose();
        _postPso.Dispose();
        _rootSig.Dispose();
        _srvHeap.Dispose();
        _dsvHeap.Dispose();
        _hdrRtvHeap.Dispose();
    }
}
