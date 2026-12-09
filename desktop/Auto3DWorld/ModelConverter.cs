using System.Globalization;
using System.IO;
using System.IO.Compression;
using System.Numerics;
using System.Runtime.InteropServices;
using SharpGLTF.Schema2;

namespace Auto3DWorld;

/// <summary>
/// Converts downloaded 3D model files (.glb, .gltf, .stl, .obj, .zip) into
/// self-contained .glb binaries ready for GlbVault, Three.js Showroom, and DirectX 12.
/// </summary>
public static class ModelConverter
{
    private static readonly string[] SupportedExtensions = [".glb", ".gltf", ".obj", ".stl", ".zip"];

    public static bool IsSupportedDownload(string? fileNameOrPath)
    {
        if (string.IsNullOrWhiteSpace(fileNameOrPath))
        {
            return false;
        }

        var ext = Path.GetExtension(fileNameOrPath).ToLowerInvariant();
        return SupportedExtensions.Contains(ext, StringComparer.Ordinal);
    }

    /// <summary>
    /// Ensures <paramref name="inputPath"/> becomes a valid .glb file at <paramref name="outputGlbPath"/>.
    /// Returns the original label-friendly stem if extracted from a zip.
    /// </summary>
    public static string ConvertToGlb(string inputPath, string outputGlbPath)
    {
        var ext = Path.GetExtension(inputPath).ToLowerInvariant();
        Directory.CreateDirectory(Path.GetDirectoryName(outputGlbPath)!);

        switch (ext)
        {
            case ".glb":
                File.Copy(inputPath, outputGlbPath, overwrite: true);
                return Path.GetFileNameWithoutExtension(inputPath);

            case ".gltf":
                ConvertGltfToGlb(inputPath, outputGlbPath);
                return Path.GetFileNameWithoutExtension(inputPath);

            case ".stl":
                ConvertStlToGlb(inputPath, outputGlbPath);
                return Path.GetFileNameWithoutExtension(inputPath);

            case ".obj":
                ConvertObjToGlb(inputPath, outputGlbPath);
                return Path.GetFileNameWithoutExtension(inputPath);

            case ".zip":
                return ConvertZipToGlb(inputPath, outputGlbPath);

            default:
                throw new NotSupportedException($"Unsupported 3D format: {ext}");
        }
    }

    public static void ConvertGltfToGlb(string gltfPath, string outputGlbPath)
    {
        var model = ModelRoot.Load(gltfPath);
        model.SaveGLB(outputGlbPath);
    }

    private static string ConvertZipToGlb(string zipPath, string outputGlbPath)
    {
        var tempDir = Path.Combine(Path.GetTempPath(), "Auto3DWorld_Zip_" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(tempDir);
        try
        {
            ZipFile.ExtractToDirectory(zipPath, tempDir, overwriteFiles: true);
            var files = Directory.GetFiles(tempDir, "*.*", SearchOption.AllDirectories)
                .Where(f => !f.Contains("__MACOSX", StringComparison.OrdinalIgnoreCase))
                .ToList();

            var candidate =
                files.FirstOrDefault(f => f.EndsWith(".glb", StringComparison.OrdinalIgnoreCase)) ??
                files.FirstOrDefault(f => f.EndsWith(".gltf", StringComparison.OrdinalIgnoreCase)) ??
                files.FirstOrDefault(f => f.EndsWith(".obj", StringComparison.OrdinalIgnoreCase)) ??
                files.FirstOrDefault(f => f.EndsWith(".stl", StringComparison.OrdinalIgnoreCase));

            if (candidate is null)
            {
                throw new InvalidOperationException("Archive did not contain a .glb, .gltf, .obj, or .stl model.");
            }

            return ConvertToGlb(candidate, outputGlbPath);
        }
        finally
        {
            try { Directory.Delete(tempDir, recursive: true); } catch { }
        }
    }

    public static void ConvertStlToGlb(string stlPath, string outputGlbPath)
    {
        var bytes = File.ReadAllBytes(stlPath);
        if (bytes.Length < 84)
        {
            throw new InvalidDataException("STL file is too small.");
        }

        var triangles = IsBinaryStl(bytes) ? ParseBinaryStl(bytes) : ParseAsciiStl(stlPath);
        if (triangles.Count == 0)
        {
            throw new InvalidDataException("STL file contained no triangles.");
        }

        var vertCount = triangles.Count * 3;
        var pos = new List<Vector3>(vertCount);
        var norm = new List<Vector3>(vertCount);
        var uv = new List<Vector2>(vertCount);
        var idx = new List<uint>(vertCount);

        for (var i = 0; i < triangles.Count; i++)
        {
            var (a, b, c, n) = triangles[i];
            var normal = n.LengthSquared() > 1e-8f ? Vector3.Normalize(n) : ComputeFaceNormal(a, b, c);
            var baseIdx = (uint)pos.Count;
            pos.Add(a); pos.Add(b); pos.Add(c);
            norm.Add(normal); norm.Add(normal); norm.Add(normal);
            uv.Add(Vector2.Zero); uv.Add(Vector2.UnitX); uv.Add(Vector2.UnitY);
            idx.Add(baseIdx); idx.Add(baseIdx + 1); idx.Add(baseIdx + 2);
        }

        SaveMeshAsGlb(pos, norm, uv, idx, outputGlbPath);
    }

    public static void ConvertObjToGlb(string objPath, string outputGlbPath)
    {
        var rawPositions = new List<Vector3>();
        var rawNormals = new List<Vector3>();
        var rawUvs = new List<Vector2>();

        var pos = new List<Vector3>();
        var norm = new List<Vector3>();
        var uv = new List<Vector2>();
        var idx = new List<uint>();

        foreach (var rawLine in File.ReadLines(objPath))
        {
            var line = rawLine.Trim();
            if (line.Length == 0 || line.StartsWith('#'))
            {
                continue;
            }

            var parts = line.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries);
            if (parts.Length == 0)
            {
                continue;
            }

            switch (parts[0])
            {
                case "v" when parts.Length >= 4:
                    rawPositions.Add(new Vector3(ParseFloat(parts[1]), ParseFloat(parts[2]), ParseFloat(parts[3])));
                    break;

                case "vn" when parts.Length >= 4:
                    rawNormals.Add(Vector3.Normalize(new Vector3(ParseFloat(parts[1]), ParseFloat(parts[2]), ParseFloat(parts[3]))));
                    break;

                case "vt" when parts.Length >= 3:
                    rawUvs.Add(new Vector2(ParseFloat(parts[1]), 1f - ParseFloat(parts[2])));
                    break;

                case "f" when parts.Length >= 4:
                {
                    var faceVerts = new List<(int p, int t, int n)>(parts.Length - 1);
                    for (var i = 1; i < parts.Length; i++)
                    {
                        faceVerts.Add(ParseObjFaceVertex(parts[i], rawPositions.Count, rawUvs.Count, rawNormals.Count));
                    }

                    for (var i = 1; i + 1 < faceVerts.Count; i++)
                    {
                        var v0 = faceVerts[0];
                        var v1 = faceVerts[i];
                        var v2 = faceVerts[i + 1];

                        if (v0.p < 0 || v1.p < 0 || v2.p < 0 ||
                            v0.p >= rawPositions.Count || v1.p >= rawPositions.Count || v2.p >= rawPositions.Count)
                        {
                            continue;
                        }

                        var p0 = rawPositions[v0.p];
                        var p1 = rawPositions[v1.p];
                        var p2 = rawPositions[v2.p];
                        var fallbackN = ComputeFaceNormal(p0, p1, p2);

                        var n0 = v0.n >= 0 && v0.n < rawNormals.Count ? rawNormals[v0.n] : fallbackN;
                        var n1 = v1.n >= 0 && v1.n < rawNormals.Count ? rawNormals[v1.n] : fallbackN;
                        var n2 = v2.n >= 0 && v2.n < rawNormals.Count ? rawNormals[v2.n] : fallbackN;

                        var t0 = v0.t >= 0 && v0.t < rawUvs.Count ? rawUvs[v0.t] : Vector2.Zero;
                        var t1 = v1.t >= 0 && v1.t < rawUvs.Count ? rawUvs[v1.t] : Vector2.Zero;
                        var t2 = v2.t >= 0 && v2.t < rawUvs.Count ? rawUvs[v2.t] : Vector2.Zero;

                        var baseIdx = (uint)pos.Count;
                        pos.Add(p0); pos.Add(p1); pos.Add(p2);
                        norm.Add(n0); norm.Add(n1); norm.Add(n2);
                        uv.Add(t0); uv.Add(t1); uv.Add(t2);
                        idx.Add(baseIdx); idx.Add(baseIdx + 1); idx.Add(baseIdx + 2);
                    }

                    break;
                }
            }
        }

        if (idx.Count == 0)
        {
            throw new InvalidDataException("OBJ file contained no valid faces.");
        }

        SaveMeshAsGlb(pos, norm, uv, idx, outputGlbPath);
    }

    private static void SaveMeshAsGlb(
        List<Vector3> positions,
        List<Vector3> normals,
        List<Vector2> uvs,
        List<uint> indices,
        string outputGlbPath)
    {
        var model = ModelRoot.CreateModel();

        var material = model.CreateMaterial("ConvertedMaterial");
        material.DoubleSided = true;
        material.InitializePBRMetallicRoughness();

        var posBytes = MemoryMarshal.AsBytes(CollectionsMarshal.AsSpan(positions)).ToArray();
        var normBytes = MemoryMarshal.AsBytes(CollectionsMarshal.AsSpan(normals)).ToArray();
        var uvBytes = MemoryMarshal.AsBytes(CollectionsMarshal.AsSpan(uvs)).ToArray();
        var idxBytes = MemoryMarshal.AsBytes(CollectionsMarshal.AsSpan(indices)).ToArray();

        var posAcc = model.CreateAccessor("POSITION");
        posAcc.SetVertexData(model.UseBufferView(posBytes), 0, positions.Count, DimensionType.VEC3);
        posAcc.UpdateBounds();

        var normAcc = model.CreateAccessor("NORMAL");
        normAcc.SetVertexData(model.UseBufferView(normBytes), 0, normals.Count, DimensionType.VEC3);

        var uvAcc = model.CreateAccessor("TEXCOORD_0");
        uvAcc.SetVertexData(model.UseBufferView(uvBytes), 0, uvs.Count, DimensionType.VEC2);

        var idxAcc = model.CreateAccessor("INDICES");
        idxAcc.SetIndexData(model.UseBufferView(idxBytes), 0, indices.Count, IndexEncodingType.UNSIGNED_INT);

        var mesh = model.CreateMesh("ConvertedMesh");
        var prim = mesh.CreatePrimitive();
        prim.DrawPrimitiveType = PrimitiveType.TRIANGLES;
        prim.SetVertexAccessor("POSITION", posAcc);
        prim.SetVertexAccessor("NORMAL", normAcc);
        prim.SetVertexAccessor("TEXCOORD_0", uvAcc);
        prim.SetIndexAccessor(idxAcc);
        prim.Material = material;

        var scene = model.UseScene("Scene");
        var node = scene.CreateNode("Model");
        node.Mesh = mesh;

        model.SaveGLB(outputGlbPath);
    }

    private static bool IsBinaryStl(byte[] bytes)
    {
        var triCount = BitConverter.ToUInt32(bytes, 80);
        var expectedLen = 84L + triCount * 50L;
        if (expectedLen == bytes.Length)
        {
            return true;
        }

        var header = System.Text.Encoding.ASCII.GetString(bytes, 0, Math.Min(80, bytes.Length));
        return !header.TrimStart().StartsWith("solid", StringComparison.OrdinalIgnoreCase);
    }

    private static List<(Vector3 A, Vector3 B, Vector3 C, Vector3 N)> ParseBinaryStl(byte[] bytes)
    {
        var count = (int)Math.Min(BitConverter.ToUInt32(bytes, 80), (uint)((bytes.Length - 84) / 50));
        var list = new List<(Vector3, Vector3, Vector3, Vector3)>(count);
        using var ms = new MemoryStream(bytes);
        using var br = new BinaryReader(ms);
        ms.Position = 84;
        for (var i = 0; i < count; i++)
        {
            var n = new Vector3(br.ReadSingle(), br.ReadSingle(), br.ReadSingle());
            var a = new Vector3(br.ReadSingle(), br.ReadSingle(), br.ReadSingle());
            var b = new Vector3(br.ReadSingle(), br.ReadSingle(), br.ReadSingle());
            var c = new Vector3(br.ReadSingle(), br.ReadSingle(), br.ReadSingle());
            br.ReadUInt16();
            list.Add((a, b, c, n));
        }

        return list;
    }

    private static List<(Vector3 A, Vector3 B, Vector3 C, Vector3 N)> ParseAsciiStl(string stlPath)
    {
        var list = new List<(Vector3, Vector3, Vector3, Vector3)>();
        var currentNormal = Vector3.UnitY;
        var verts = new List<Vector3>(3);

        foreach (var rawLine in File.ReadLines(stlPath))
        {
            var line = rawLine.Trim();
            if (line.StartsWith("facet normal", StringComparison.OrdinalIgnoreCase))
            {
                var parts = line.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries);
                if (parts.Length >= 5)
                {
                    currentNormal = new Vector3(ParseFloat(parts[2]), ParseFloat(parts[3]), ParseFloat(parts[4]));
                }
                verts.Clear();
            }
            else if (line.StartsWith("vertex", StringComparison.OrdinalIgnoreCase))
            {
                var parts = line.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries);
                if (parts.Length >= 4)
                {
                    verts.Add(new Vector3(ParseFloat(parts[1]), ParseFloat(parts[2]), ParseFloat(parts[3])));
                    if (verts.Count == 3)
                    {
                        list.Add((verts[0], verts[1], verts[2], currentNormal));
                        verts.Clear();
                    }
                }
            }
        }

        return list;
    }

    private static (int p, int t, int n) ParseObjFaceVertex(string token, int posCount, int uvCount, int normCount)
    {
        var segs = token.Split('/');
        var p = segs.Length > 0 && int.TryParse(segs[0], NumberStyles.Integer, CultureInfo.InvariantCulture, out var pi)
            ? ResolveObjIndex(pi, posCount)
            : -1;
        var t = segs.Length > 1 && int.TryParse(segs[1], NumberStyles.Integer, CultureInfo.InvariantCulture, out var ti)
            ? ResolveObjIndex(ti, uvCount)
            : -1;
        var n = segs.Length > 2 && int.TryParse(segs[2], NumberStyles.Integer, CultureInfo.InvariantCulture, out var ni)
            ? ResolveObjIndex(ni, normCount)
            : -1;
        return (p, t, n);
    }

    private static int ResolveObjIndex(int raw, int count) => raw > 0 ? raw - 1 : raw < 0 ? count + raw : -1;

    private static float ParseFloat(string s) =>
        float.TryParse(s, NumberStyles.Float, CultureInfo.InvariantCulture, out var v) ? v : 0f;

    private static Vector3 ComputeFaceNormal(Vector3 a, Vector3 b, Vector3 c)
    {
        var cross = Vector3.Cross(b - a, c - a);
        return cross.LengthSquared() > 1e-10f ? Vector3.Normalize(cross) : Vector3.UnitY;
    }
}
