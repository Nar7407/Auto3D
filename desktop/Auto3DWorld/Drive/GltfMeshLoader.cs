using System.Numerics;
using System.Runtime.InteropServices;
using SharpGLTF.Schema2;
using Windows.Graphics.Imaging;
using Windows.Storage.Streams;

namespace Auto3DWorld.Drive;

[StructLayout(LayoutKind.Sequential, Pack = 4)]
internal struct DriveVertex
{
    public Vector3 Position;
    public Vector3 Normal;
    public Vector2 UV;
}

internal sealed class DecodedTextureData
{
    public required uint Width { get; init; }
    public required uint Height { get; init; }
    public required byte[] RgbaPixels { get; init; }
}

internal enum WheelCorner
{
    None = 0,
    FrontLeft = 1,
    FrontRight = 2,
    RearLeft = 3,
    RearRight = 4,
}

internal sealed class DriveSubMesh
{
    public required DriveVertex[] Vertices { get; init; }
    public required uint[] Indices { get; init; }
    public Vector4 BaseColor { get; set; } = new(0.8f, 0.8f, 0.8f, 1f);
    public float Metallic { get; set; } = 0.2f;
    public float Roughness { get; set; } = 0.4f;
    public float Clearcoat { get; set; } = 0f;
    public Vector3 Emissive { get; set; } = Vector3.Zero;
    public int MaterialFlags { get; set; } = 0;
    public bool IsPaintBody { get; set; }
    public bool IsWheel { get; set; }
    public WheelCorner WheelCorner { get; set; } = WheelCorner.None;
    public Vector3 Pivot { get; set; } = Vector3.Zero;
    public bool IsHeadlight { get; set; }
    public bool IsTaillight { get; set; }
    public bool IsTransparent { get; set; }
    public DecodedTextureData? BaseColorTexture { get; set; }
    public int TextureSlot { get; set; } = -1;
}

internal sealed class VehicleMeshAsset
{
    public required List<DriveSubMesh> Parts { get; init; }
    public float LengthMeters { get; init; }
    public float WidthMeters { get; init; }
    public float HeightMeters { get; init; }
    public string SourceName { get; init; } = "Procedural GT";
}

/// <summary>
/// Loads a .glb vehicle asset via SharpGLTF.Core, batches all primitives by
/// material (collapsing 1,700+ Sketchfab nodes into ~15 draw calls), decodes
/// embedded BaseColor textures, normalizes scale/grounding (minY = 0), and
/// applies OEM paint + clearcoat to body panels.
/// </summary>
internal static class GltfMeshLoader
{
    private sealed class MaterialBatch
    {
        public readonly List<DriveVertex> Vertices = new();
        public readonly List<uint> Indices = new();
        public Vector4 BaseColor = new(0.75f, 0.75f, 0.78f, 1f);
        public float Metallic = 0.25f;
        public float Roughness = 0.42f;
        public float Clearcoat;
        public Vector3 Emissive;
        public bool IsPaintBody;
        public bool IsWheel;
        public bool IsHeadlight;
        public bool IsTaillight;
        public bool IsTransparent;
        public DecodedTextureData? Texture;
    }

    public static VehicleMeshAsset LoadOrFallback(string? glbPath, Vector4 oemPaintLinear)
    {
        if (!string.IsNullOrWhiteSpace(glbPath) && File.Exists(glbPath))
        {
            try
            {
                var loaded = LoadFromGlb(glbPath, oemPaintLinear);
                if (loaded.Parts.Count > 0)
                {
                    return loaded;
                }
            }
            catch
            {
                // Degrade gracefully to procedural GT if the glb is malformed.
            }
        }

        return BuildProceduralSupercar(oemPaintLinear);
    }

    private static VehicleMeshAsset LoadFromGlb(string path, Vector4 oemPaintLinear)
    {
        var model = ModelRoot.Load(path);
        var batches = new Dictionary<int, MaterialBatch>();
        var decodedImages = new Dictionary<int, DecodedTextureData?>();
        var min = new Vector3(float.MaxValue);
        var max = new Vector3(float.MinValue);

        var scene = model.DefaultScene ?? model.LogicalScenes.FirstOrDefault();
        if (scene is not null)
        {
            foreach (var child in scene.VisualChildren)
            {
                VisitNode(child, batches, decodedImages, ref min, ref max);
            }
        }

        if (batches.Count == 0)
        {
            return BuildProceduralSupercar(oemPaintLinear);
        }

        var size = max - min;
        var maxHorizontal = MathF.Max(size.X, size.Z);
        if (maxHorizontal < 1e-4f) maxHorizontal = 1f;

        // Normalize target vehicle length to ~4.55m and center on X=0, Z=0, Y_min=0.
        var scale = 4.55f / maxHorizontal;
        var center = new Vector3((min.X + max.X) * 0.5f, min.Y, (min.Z + max.Z) * 0.5f);
        var rotateXtoZ = size.X > size.Z * 1.15f;

        var parts = new List<DriveSubMesh>(batches.Count);
        foreach (var batch in batches.Values)
        {
            if (batch.Indices.Count == 0) continue;

            var verts = batch.Vertices.ToArray();
            for (var i = 0; i < verts.Length; i++)
            {
                var p = (verts[i].Position - center) * scale;
                var n = verts[i].Normal;
                if (rotateXtoZ)
                {
                    p = new Vector3(-p.Z, p.Y, p.X);
                    n = new Vector3(-n.Z, n.Y, n.X);
                }
                verts[i].Position = p;
                var nLen = n.Length();
                verts[i].Normal = nLen > 1e-5f ? n / nLen : Vector3.UnitY;
            }

            var baseCol = batch.BaseColor;
            var metallic = batch.Metallic;
            var roughness = batch.Roughness;
            var clearcoat = batch.Clearcoat;

            if (batch.IsPaintBody)
            {
                baseCol = batch.Texture is not null
                    ? new Vector4(baseCol.X * oemPaintLinear.X, baseCol.Y * oemPaintLinear.Y, baseCol.Z * oemPaintLinear.Z, 1f)
                    : oemPaintLinear;
                metallic = MathF.Max(metallic, 0.62f);
                roughness = MathF.Min(roughness, 0.20f);
                clearcoat = 1.0f;
            }

            parts.Add(new DriveSubMesh
            {
                Vertices = verts,
                Indices = batch.Indices.ToArray(),
                BaseColor = baseCol,
                Metallic = metallic,
                Roughness = roughness,
                Clearcoat = clearcoat,
                Emissive = batch.Emissive,
                IsPaintBody = batch.IsPaintBody,
                IsWheel = batch.IsWheel,
                IsHeadlight = batch.IsHeadlight,
                IsTaillight = batch.IsTaillight,
                IsTransparent = batch.IsTransparent,
                BaseColorTexture = batch.Texture,
            });
        }

        if (parts.Count == 0)
        {
            return BuildProceduralSupercar(oemPaintLinear);
        }

        var normWidth = (rotateXtoZ ? size.Z : size.X) * scale;
        var normHeight = size.Y * scale;
        var normLength = (rotateXtoZ ? size.X : size.Z) * scale;

        // Partition merged wheel meshes (or single-mesh wheel arches) into 4 pivoted wheel sub-meshes
        parts = PartitionWheels(parts, normWidth, normHeight, normLength);

        return new VehicleMeshAsset
        {
            Parts = parts,
            LengthMeters = normLength,
            WidthMeters = normWidth,
            HeightMeters = normHeight,
            SourceName = Path.GetFileName(path),
        };
    }

    private static List<DriveSubMesh> PartitionWheels(
        List<DriveSubMesh> inputParts,
        float width,
        float height,
        float length)
    {
        var hasNamedWheels = inputParts.Any(p => p.IsWheel);
        var output = new List<DriveSubMesh>(inputParts.Count + 4);

        foreach (var part in inputParts)
        {
            if (part.IsWheel)
            {
                SplitPartByQuadrant(part, output);
                continue;
            }

            if (!hasNamedWheels && !part.IsTransparent && inputParts.Count <= 3)
            {
                // Single-mesh fallback (e.g. TRELLIS.2): slice wheel-arch bounding regions
                SliceWheelArches(part, width, height, length, output);
                continue;
            }

            output.Add(part);
        }

        return output;
    }

    private static void SplitPartByQuadrant(DriveSubMesh part, List<DriveSubMesh> output)
    {
        var buckets = new Dictionary<WheelCorner, (List<DriveVertex> Verts, List<uint> Indices, Dictionary<uint, uint> Map)>();
        for (var i = 0; i + 2 < part.Indices.Length; i += 3)
        {
            var i0 = part.Indices[i];
            var i1 = part.Indices[i + 1];
            var i2 = part.Indices[i + 2];
            var c = (part.Vertices[i0].Position + part.Vertices[i1].Position + part.Vertices[i2].Position) / 3f;
            var corner = (c.X < 0f, c.Z >= 0f) switch
            {
                (true, true) => WheelCorner.FrontLeft,
                (false, true) => WheelCorner.FrontRight,
                (true, false) => WheelCorner.RearLeft,
                (false, false) => WheelCorner.RearRight,
            };
            AddTriToBucket(buckets, corner, part.Vertices, i0, i1, i2);
        }

        EmitBuckets(buckets, part, output);
    }

    private static void SliceWheelArches(
        DriveSubMesh part,
        float width,
        float height,
        float length,
        List<DriveSubMesh> output)
    {
        var buckets = new Dictionary<WheelCorner, (List<DriveVertex> Verts, List<uint> Indices, Dictionary<uint, uint> Map)>();
        var minXAbs = width * 0.28f;
        var maxY = height * 0.44f;
        var minZAbs = length * 0.17f;

        for (var i = 0; i + 2 < part.Indices.Length; i += 3)
        {
            var i0 = part.Indices[i];
            var i1 = part.Indices[i + 1];
            var i2 = part.Indices[i + 2];
            var c = (part.Vertices[i0].Position + part.Vertices[i1].Position + part.Vertices[i2].Position) / 3f;
            var corner = WheelCorner.None;
            if (MathF.Abs(c.X) > minXAbs && c.Y < maxY && MathF.Abs(c.Z) > minZAbs)
            {
                corner = (c.X < 0f, c.Z >= 0f) switch
                {
                    (true, true) => WheelCorner.FrontLeft,
                    (false, true) => WheelCorner.FrontRight,
                    (true, false) => WheelCorner.RearLeft,
                    (false, false) => WheelCorner.RearRight,
                };
            }
            AddTriToBucket(buckets, corner, part.Vertices, i0, i1, i2);
        }

        EmitBuckets(buckets, part, output);
    }

    private static void AddTriToBucket(
        Dictionary<WheelCorner, (List<DriveVertex> Verts, List<uint> Indices, Dictionary<uint, uint> Map)> buckets,
        WheelCorner corner,
        DriveVertex[] srcVerts,
        uint i0,
        uint i1,
        uint i2)
    {
        if (!buckets.TryGetValue(corner, out var b))
        {
            b = (new List<DriveVertex>(), new List<uint>(), new Dictionary<uint, uint>());
            buckets[corner] = b;
        }

        uint MapVert(uint oldIdx)
        {
            if (b.Map.TryGetValue(oldIdx, out var newIdx)) return newIdx;
            newIdx = (uint)b.Verts.Count;
            b.Verts.Add(srcVerts[oldIdx]);
            b.Map[oldIdx] = newIdx;
            return newIdx;
        }

        b.Indices.Add(MapVert(i0));
        b.Indices.Add(MapVert(i1));
        b.Indices.Add(MapVert(i2));
    }

    private static void EmitBuckets(
        Dictionary<WheelCorner, (List<DriveVertex> Verts, List<uint> Indices, Dictionary<uint, uint> Map)> buckets,
        DriveSubMesh template,
        List<DriveSubMesh> output)
    {
        foreach (var (corner, b) in buckets)
        {
            if (b.Indices.Count == 0) continue;
            var min = new Vector3(float.MaxValue);
            var max = new Vector3(float.MinValue);
            foreach (var v in b.Verts)
            {
                min = Vector3.Min(min, v.Position);
                max = Vector3.Max(max, v.Position);
            }
            var pivot = corner == WheelCorner.None ? Vector3.Zero : (min + max) * 0.5f;

            output.Add(new DriveSubMesh
            {
                Vertices = b.Verts.ToArray(),
                Indices = b.Indices.ToArray(),
                BaseColor = template.BaseColor,
                Metallic = template.Metallic,
                Roughness = template.Roughness,
                Clearcoat = template.Clearcoat,
                Emissive = template.Emissive,
                MaterialFlags = template.MaterialFlags,
                IsPaintBody = template.IsPaintBody,
                IsWheel = corner != WheelCorner.None,
                WheelCorner = corner,
                Pivot = pivot,
                IsHeadlight = template.IsHeadlight,
                IsTaillight = template.IsTaillight,
                IsTransparent = template.IsTransparent,
                BaseColorTexture = template.BaseColorTexture,
            });
        }
    }

    private static void VisitNode(
        Node node,
        Dictionary<int, MaterialBatch> batches,
        Dictionary<int, DecodedTextureData?> decodedImages,
        ref Vector3 min,
        ref Vector3 max)
    {
        if (node.Mesh is not null)
        {
            var world = node.WorldMatrix;
            var nodeName = (node.Name ?? string.Empty).ToLowerInvariant();
            foreach (var prim in node.Mesh.Primitives)
            {
                AppendPrimitive(prim, world, nodeName, batches, decodedImages, ref min, ref max);
            }
        }

        foreach (var child in node.VisualChildren)
        {
            VisitNode(child, batches, decodedImages, ref min, ref max);
        }
    }

    private static void AppendPrimitive(
        MeshPrimitive prim,
        Matrix4x4 world,
        string nodeName,
        Dictionary<int, MaterialBatch> batches,
        Dictionary<int, DecodedTextureData?> decodedImages,
        ref Vector3 min,
        ref Vector3 max)
    {
        var posAccessor = prim.GetVertexAccessor("POSITION");
        if (posAccessor is null) return;

        var positions = posAccessor.AsVector3Array();
        if (positions.Count == 0) return;

        var indicesList = prim.GetTriangleIndices().ToList();
        if (indicesList.Count == 0) return;

        var mat = prim.Material;
        var matKey = mat?.LogicalIndex ?? -1;

        if (!batches.TryGetValue(matKey, out var batch))
        {
            var matName = (mat?.Name ?? string.Empty).ToLowerInvariant();
            var combinedName = $"{nodeName} {matName}";

            var baseColor = new Vector4(0.75f, 0.75f, 0.78f, 1f);
            var metallic = 0.25f;
            var roughness = 0.42f;
            var emissive = Vector3.Zero;
            DecodedTextureData? texData = null;

            var bc = mat?.FindChannel("BaseColor");
            if (bc.HasValue)
            {
                var c = bc.Value.Color;
                baseColor = new Vector4(c.X, c.Y, c.Z, c.W);
                var img = bc.Value.Texture?.PrimaryImage;
                if (img is not null)
                {
                    if (!decodedImages.TryGetValue(img.LogicalIndex, out texData))
                    {
                        texData = DecodeImage(img.Content.Content.ToArray());
                        decodedImages[img.LogicalIndex] = texData;
                    }
                }
            }

            var mrParam = mat?.FindChannel("MetallicRoughness");
            if (mrParam.HasValue)
            {
                metallic = mrParam.Value.GetFactor("MetallicFactor");
                roughness = mrParam.Value.GetFactor("RoughnessFactor");
            }

            var emParam = mat?.FindChannel("Emissive");
            if (emParam.HasValue)
            {
                var ec = emParam.Value.Color;
                emissive = new Vector3(ec.X, ec.Y, ec.Z);
            }

            var isWheel = matName.Contains("wheel") || matName.Contains("tire") ||
                          matName.Contains("tyre") || matName.Contains("rim");
            var isGlass = matName.Contains("glass") || matName.Contains("window") ||
                          matName.Contains("windshield") || baseColor.W < 0.85f;
            var isHeadlight = matName.Contains("headlight") || matName.Contains("head_light");
            var isTaillight = matName.Contains("taillight") || matName.Contains("tail_light") ||
                              matName.Contains("red_glass");
            var isChrome = matName.Contains("chrome") || matName.Contains("exhaust") ||
                           matName.Contains("caliper") || matName.Contains("calliper");
            var isInterior = matName.Contains("interior") || matName.Contains("seat") ||
                             matName.Contains("dash") || matName.Contains("grille") ||
                             matName.Contains("carbon") || matName.Contains("cuero") ||
                             matName.Contains("base") || matName.Contains("badge") ||
                             matName.Contains("plate");

            var isPaintBody = !isWheel && !isGlass && !isHeadlight && !isTaillight && !isChrome && !isInterior &&
                              (matName.Contains("paint") || matName.Contains("body") ||
                               matName.Contains("coloured") || matName.Contains("chassis") ||
                               combinedName.Contains("paint") ||
                               (texData is null && metallic > 0.1f && roughness < 0.6f && baseColor.W > 0.95f));

            batch = new MaterialBatch
            {
                BaseColor = baseColor,
                Metallic = metallic,
                Roughness = roughness,
                Clearcoat = isPaintBody ? 1.0f : 0f,
                Emissive = emissive,
                IsPaintBody = isPaintBody,
                IsWheel = isWheel,
                IsHeadlight = isHeadlight,
                IsTaillight = isTaillight,
                IsTransparent = isGlass,
                Texture = texData,
            };
            batches[matKey] = batch;
        }

        var normAccessor = prim.GetVertexAccessor("NORMAL");
        var normals = normAccessor?.AsVector3Array();
        var uvAccessor = prim.GetVertexAccessor("TEXCOORD_0");
        var uvs = uvAccessor?.AsVector2Array();

        if (!Matrix4x4.Invert(world, out var invWorld))
        {
            invWorld = Matrix4x4.Identity;
        }
        var normalMat = Matrix4x4.Transpose(invWorld);

        var baseVertexOffset = (uint)batch.Vertices.Count;
        for (var i = 0; i < positions.Count; i++)
        {
            var wp = Vector3.Transform(positions[i], world);
            var wn = normals is not null && i < normals.Count
                ? Vector3.TransformNormal(normals[i], normalMat)
                : Vector3.UnitY;
            var wnLen = wn.Length();
            wn = wnLen > 1e-6f && !float.IsNaN(wn.X) ? wn / wnLen : Vector3.UnitY;

            var uv = uvs is not null && i < uvs.Count ? uvs[i] : Vector2.Zero;
            batch.Vertices.Add(new DriveVertex { Position = wp, Normal = wn, UV = uv });

            min = Vector3.Min(min, wp);
            max = Vector3.Max(max, wp);
        }

        foreach (var (a, b, c) in indicesList)
        {
            batch.Indices.Add(baseVertexOffset + (uint)a);
            batch.Indices.Add(baseVertexOffset + (uint)b);
            batch.Indices.Add(baseVertexOffset + (uint)c);
        }
    }

    private static DecodedTextureData? DecodeImage(byte[] imageBytes)
    {
        if (imageBytes.Length == 0) return null;
        try
        {
            using var ms = new MemoryStream(imageBytes);
            using var ras = ms.AsRandomAccessStream();
            var decoder = BitmapDecoder.CreateAsync(ras).AsTask().GetAwaiter().GetResult();

            var w = decoder.PixelWidth;
            var h = decoder.PixelHeight;
            if (w == 0 || h == 0) return null;

            // Cap oversized textures at 1024px to keep VRAM and startup fast.
            var maxDim = Math.Max(w, h);
            var targetW = w;
            var targetH = h;
            if (maxDim > 1024)
            {
                var scale = 1024.0 / maxDim;
                targetW = Math.Max(1u, (uint)Math.Round(w * scale));
                targetH = Math.Max(1u, (uint)Math.Round(h * scale));
            }

            var transform = new BitmapTransform
            {
                ScaledWidth = targetW,
                ScaledHeight = targetH,
                InterpolationMode = BitmapInterpolationMode.Linear,
            };

            var pixelProvider = decoder.GetPixelDataAsync(
                BitmapPixelFormat.Rgba8,
                BitmapAlphaMode.Straight,
                transform,
                ExifOrientationMode.IgnoreExifOrientation,
                ColorManagementMode.DoNotColorManage).AsTask().GetAwaiter().GetResult();

            var pixels = pixelProvider.DetachPixelData();
            return new DecodedTextureData
            {
                Width = targetW,
                Height = targetH,
                RgbaPixels = pixels,
            };
        }
        catch
        {
            return null;
        }
    }

    /// <summary>
    /// First-person procedural rifle for the range viewmodel. Built along +Z
    /// with the muzzle at ~1.05 m so the camera can place it forward and low.
    /// </summary>
    public static VehicleMeshAsset BuildProceduralRifle(Vector4 paintLinear)
    {
        var parts = new List<DriveSubMesh>();
        var steel = new Vector4(0.05f, 0.055f, 0.06f, 1f);
        var polymer = new Vector4(0.035f, 0.038f, 0.042f, 1f);

        parts.Add(CreateBoxMesh(new Vector3(0, 0.06f, 0.52f), new Vector3(0.085f, 0.11f, 0.42f), paintLinear, metallic: 0.6f, roughness: 0.34f, clearcoat: 0.5f));
        parts.Add(CreateBoxMesh(new Vector3(0, -0.005f, 0.40f), new Vector3(0.08f, 0.13f, 0.24f), paintLinear, metallic: 0.6f, roughness: 0.36f));
        parts.Add(CreateBoxMesh(new Vector3(0, 0.055f, 0.79f), new Vector3(0.07f, 0.075f, 0.30f), steel, metallic: 0.9f, roughness: 0.28f));
        parts.Add(CreateBoxMesh(new Vector3(0, 0.055f, 0.94f), new Vector3(0.045f, 0.045f, 0.13f), steel, metallic: 0.95f, roughness: 0.25f));
        parts.Add(CreateBoxMesh(new Vector3(0, 0.055f, 0.63f), new Vector3(0.078f, 0.085f, 0.24f), steel, metallic: 0.85f, roughness: 0.32f));
        parts.Add(CreateBoxMesh(new Vector3(0, 0.145f, 0.45f), new Vector3(0.055f, 0.055f, 0.16f), steel, metallic: 0.8f, roughness: 0.3f));
        parts.Add(CreateBoxMesh(new Vector3(0, -0.105f, 0.33f), new Vector3(0.06f, 0.13f, 0.08f), polymer, metallic: 0.05f, roughness: 0.8f));
        parts.Add(CreateBoxMesh(new Vector3(0, -0.12f, 0.19f), new Vector3(0.065f, 0.26f, 0.12f), polymer, metallic: 0.05f, roughness: 0.82f));
        parts.Add(CreateBoxMesh(new Vector3(0, 0.04f, 0.17f), new Vector3(0.075f, 0.1f, 0.22f), paintLinear, metallic: 0.55f, roughness: 0.4f));

        return new VehicleMeshAsset
        {
            Parts = parts,
            LengthMeters = 1.1f,
            WidthMeters = 0.09f,
            HeightMeters = 0.28f,
            SourceName = "Procedural Tactical Rifle",
        };
    }

    public static VehicleMeshAsset BuildProceduralSupercar(Vector4 oemPaintLinear)
    {
        var parts = new List<DriveSubMesh>();
        parts.Add(CreateBoxMesh(
            new Vector3(0, 0.42f, 0),
            new Vector3(1.94f, 0.46f, 4.45f),
            oemPaintLinear, metallic: 0.65f, roughness: 0.16f, clearcoat: 1.0f, isPaintBody: true));

        parts.Add(CreateBoxMesh(
            new Vector3(0, 0.18f, 2.18f),
            new Vector3(1.96f, 0.08f, 0.42f),
            new Vector4(0.05f, 0.05f, 0.06f, 1f), metallic: 0.2f, roughness: 0.45f));

        parts.Add(CreateBoxMesh(
            new Vector3(0, 0.20f, -2.18f),
            new Vector3(1.88f, 0.14f, 0.35f),
            new Vector4(0.05f, 0.05f, 0.06f, 1f), metallic: 0.25f, roughness: 0.4f));

        parts.Add(CreateBoxMesh(
            new Vector3(0, 0.86f, -0.15f),
            new Vector3(1.42f, 0.44f, 2.05f),
            new Vector4(0.04f, 0.06f, 0.09f, 0.72f), metallic: 0.1f, roughness: 0.05f, clearcoat: 1.0f, isTransparent: true));

        parts.Add(CreateBoxMesh(
            new Vector3(0, 1.09f, -0.22f),
            new Vector3(1.30f, 0.05f, 1.35f),
            oemPaintLinear, metallic: 0.65f, roughness: 0.16f, clearcoat: 1.0f, isPaintBody: true));

        parts.Add(CreateBoxMesh(
            new Vector3(0, 0.96f, -2.05f),
            new Vector3(1.82f, 0.05f, 0.28f),
            new Vector4(0.06f, 0.06f, 0.07f, 1f), metallic: 0.4f, roughness: 0.25f, clearcoat: 0.6f));

        parts.Add(CreateBoxMesh(
            new Vector3(-0.68f, 0.50f, 2.22f),
            new Vector3(0.36f, 0.08f, 0.08f),
            new Vector4(1f, 0.98f, 0.92f, 1f), metallic: 0.1f, roughness: 0.1f,
            emissive: new Vector3(4.5f, 4.3f, 3.8f), isHeadlight: true));
        parts.Add(CreateBoxMesh(
            new Vector3(0.68f, 0.50f, 2.22f),
            new Vector3(0.36f, 0.08f, 0.08f),
            new Vector4(1f, 0.98f, 0.92f, 1f), metallic: 0.1f, roughness: 0.1f,
            emissive: new Vector3(4.5f, 4.3f, 3.8f), isHeadlight: true));

        parts.Add(CreateBoxMesh(
            new Vector3(0, 0.54f, -2.23f),
            new Vector3(1.66f, 0.07f, 0.06f),
            new Vector4(0.95f, 0.04f, 0.04f, 1f), metallic: 0.1f, roughness: 0.1f,
            emissive: new Vector3(3.8f, 0.12f, 0.12f), isTaillight: true));

        var wheelOffsets = new[]
        {
            (new Vector3(-0.92f, 0.34f, 1.38f), WheelCorner.FrontLeft),
            (new Vector3(0.92f, 0.34f, 1.38f), WheelCorner.FrontRight),
            (new Vector3(-0.94f, 0.35f, -1.36f), WheelCorner.RearLeft),
            (new Vector3(0.94f, 0.35f, -1.36f), WheelCorner.RearRight),
        };
        foreach (var (wo, corner) in wheelOffsets)
        {
            var w = CreateWheelCylinder(wo, 0.34f, 0.28f);
            w.WheelCorner = corner;
            w.Pivot = wo;
            parts.Add(w);
        }

        return new VehicleMeshAsset
        {
            Parts = parts,
            LengthMeters = 4.55f,
            WidthMeters = 1.98f,
            HeightMeters = 1.14f,
            SourceName = "Procedural GT Supercar",
        };
    }

    internal static DriveSubMesh CreateBoxMesh(
        Vector3 center,
        Vector3 size,
        Vector4 baseColor,
        float metallic = 0.2f,
        float roughness = 0.5f,
        float clearcoat = 0f,
        Vector3 emissive = default,
        int materialFlags = 0,
        bool isPaintBody = false,
        bool isHeadlight = false,
        bool isTaillight = false,
        bool isTransparent = false)
    {
        var hx = size.X * 0.5f;
        var hy = size.Y * 0.5f;
        var hz = size.Z * 0.5f;

        var faceNormals = new[]
        {
            Vector3.UnitZ, -Vector3.UnitZ,
            Vector3.UnitX, -Vector3.UnitX,
            Vector3.UnitY, -Vector3.UnitY,
        };

        var faceVerts = new Vector3[][]
        {
            new[] { new Vector3(-hx, -hy, hz), new Vector3(hx, -hy, hz), new Vector3(hx, hy, hz), new Vector3(-hx, hy, hz) },
            new[] { new Vector3(hx, -hy, -hz), new Vector3(-hx, -hy, -hz), new Vector3(-hx, hy, -hz), new Vector3(hx, hy, -hz) },
            new[] { new Vector3(hx, -hy, hz), new Vector3(hx, -hy, -hz), new Vector3(hx, hy, -hz), new Vector3(hx, hy, hz) },
            new[] { new Vector3(-hx, -hy, -hz), new Vector3(-hx, -hy, hz), new Vector3(-hx, hy, hz), new Vector3(-hx, hy, -hz) },
            new[] { new Vector3(-hx, hy, hz), new Vector3(hx, hy, hz), new Vector3(hx, hy, -hz), new Vector3(-hx, hy, -hz) },
            new[] { new Vector3(-hx, -hy, -hz), new Vector3(hx, -hy, -hz), new Vector3(hx, -hy, hz), new Vector3(-hx, -hy, hz) },
        };

        var verts = new DriveVertex[24];
        var indices = new uint[36];
        var uvs = new[] { new Vector2(0, 1), new Vector2(1, 1), new Vector2(1, 0), new Vector2(0, 0) };

        for (var f = 0; f < 6; f++)
        {
            for (var c = 0; c < 4; c++)
            {
                verts[f * 4 + c] = new DriveVertex
                {
                    Position = center + faceVerts[f][c],
                    Normal = faceNormals[f],
                    UV = uvs[c],
                };
            }

            var b = (uint)(f * 4);
            indices[f * 6 + 0] = b + 0;
            indices[f * 6 + 1] = b + 1;
            indices[f * 6 + 2] = b + 2;
            indices[f * 6 + 3] = b + 0;
            indices[f * 6 + 4] = b + 2;
            indices[f * 6 + 5] = b + 3;
        }

        return new DriveSubMesh
        {
            Vertices = verts,
            Indices = indices,
            BaseColor = baseColor,
            Metallic = metallic,
            Roughness = roughness,
            Clearcoat = clearcoat,
            Emissive = emissive,
            MaterialFlags = materialFlags,
            IsPaintBody = isPaintBody,
            IsHeadlight = isHeadlight,
            IsTaillight = isTaillight,
            IsTransparent = isTransparent,
        };
    }

    private static DriveSubMesh CreateWheelCylinder(Vector3 center, float radius, float width)
    {
        const int segs = 20;
        var verts = new List<DriveVertex>();
        var indices = new List<uint>();
        var hw = width * 0.5f;

        for (var i = 0; i <= segs; i++)
        {
            var a = i / (float)segs * MathF.PI * 2f;
            var ny = MathF.Cos(a);
            var nz = MathF.Sin(a);
            var y = ny * radius;
            var z = nz * radius;

            verts.Add(new DriveVertex
            {
                Position = center + new Vector3(-hw, y, z),
                Normal = new Vector3(0, ny, nz),
                UV = new Vector2(0, i / (float)segs),
            });
            verts.Add(new DriveVertex
            {
                Position = center + new Vector3(hw, y, z),
                Normal = new Vector3(0, ny, nz),
                UV = new Vector2(1, i / (float)segs),
            });
        }

        for (var i = 0; i < segs; i++)
        {
            var b = (uint)(i * 2);
            indices.Add(b);
            indices.Add(b + 2);
            indices.Add(b + 3);
            indices.Add(b);
            indices.Add(b + 3);
            indices.Add(b + 1);
        }

        return new DriveSubMesh
        {
            Vertices = verts.ToArray(),
            Indices = indices.ToArray(),
            BaseColor = new Vector4(0.03f, 0.03f, 0.035f, 1f),
            Metallic = 0.15f,
            Roughness = 0.72f,
            IsWheel = true,
        };
    }
}
