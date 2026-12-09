using System.Numerics;

namespace Auto3DWorld.Drive;

/// <summary>
/// Deterministic 16 km x 16 km heightfield shared by the DX12 terrain meshes and
/// the cartographic map renderer. The festival core and every road corridor are
/// flattened to y = 0 so the 2D Pacejka physics keeps working unchanged.
/// </summary>
internal static class WorldTerrain
{
    public const float HalfSize = RegionGraph.WorldHalfSize;

    public static readonly Vector2[][] Routes = BuildRoutes();
    private static readonly (Vector2 Min, Vector2 Max)[] RouteBounds = BuildRouteBounds();

    private static readonly Vector2 LakeCenter = new(620f, -620f);
    private static readonly Vector2 GpCenter = new(-280f, 280f);

    public static float CoastlineX(float z) =>
        820f + 110f * MathF.Sin(z * 0.0016f) + 60f * MathF.Sin(z * 0.0037f + 1.2f);

    // Domain warp so biome borders read as organic shapes instead of 4 squares.
    // Sine sum (not Fbm) so the HLSL terrain shader can reproduce it exactly.
    public static float BiomeWarpX(float x, float z) =>
        1100f * MathF.Sin(x * 0.00021f + 1.3f) * MathF.Cos(z * 0.00017f - 0.7f)
        + 420f * MathF.Sin(z * 0.00053f + 2.1f);

    public static float BiomeWarpZ(float x, float z) =>
        1100f * MathF.Cos(x * 0.00018f - 0.9f) * MathF.Sin(z * 0.00023f + 1.7f)
        + 420f * MathF.Cos(x * 0.00061f - 2.3f);

    public static bool IsOcean(float x, float z) => z > -180f && x > CoastlineX(z);

    public static float DistanceToRoute(float x, float z)
    {
        var p = new Vector2(x, z);
        var best = float.MaxValue;
        for (var r = 0; r < Routes.Length; r++)
        {
            var b = RouteBounds[r];
            var dx = MathF.Max(b.Min.X - x, MathF.Max(0f, x - b.Max.X));
            var dz = MathF.Max(b.Min.Y - z, MathF.Max(0f, z - b.Max.Y));
            if (dx * dx + dz * dz >= best * best) continue;

            var route = Routes[r];
            for (var i = 0; i < route.Length - 1; i++)
            {
                var d = DistancePointSegment(p, route[i], route[i + 1]);
                if (d < best) best = d;
            }
        }
        return best;
    }

    /// <summary>Walkable/render height with the core and road corridors flattened.</summary>
    public static float Height(float x, float z)
    {
        var h = RawHeight(x, z);
        var dCore = MathF.Sqrt(x * x + z * z);
        h *= SmoothStep(720f, 1500f, dCore);
        h *= SmoothStep(16f, 95f, DistanceToRoute(x, z));
        h *= SmoothStep(190f, 340f, Vector2.Distance(new Vector2(x, z), GpCenter));

        var lake = Vector2.Distance(new Vector2(x, z), LakeCenter);
        var lakeMask = 1f - SmoothStep(230f, 370f, lake);
        if (lakeMask > 0f) h = h * (1f - lakeMask) - 5f * lakeMask;
        return h;
    }

    public static float RawHeight(float x, float z)
    {
        if (IsOcean(x, z))
            return -14f - 5f * Fbm(x * 0.002f, z * 0.002f, 3);

        var tx = SmoothStep(-700f, 700f, x + BiomeWarpX(x, z));
        var tz = SmoothStep(700f, -700f, z + BiomeWarpZ(x, z));
        var ne = tx * (1f - tz);
        var se = tx * tz;
        var nw = (1f - tx) * (1f - tz);
        var sw = (1f - tx) * tz;

        var n = Fbm(x * 0.0006f, z * 0.0006f, 4);
        var detail = Fbm(x * 0.002f + 11.7f, z * 0.002f - 5.3f, 3);
        var ridge = 1f - MathF.Abs(2f * Fbm(x * 0.00055f + 7.3f, z * 0.00055f - 3.1f, 4) - 1f);
        ridge *= ridge;

        var lake = Vector2.Distance(new Vector2(x, z), LakeCenter);
        var lakeMask = 1f - SmoothStep(220f, 360f, lake);

        var h = nw * (10f + n * 55f + ridge * 12f + detail * 8f)
              + ne * (6f + n * 24f + ridge * 20f + detail * 7f)
              + se * (20f + n * 80f + ridge * 300f + detail * 10f - lakeMask * 60f)
              + sw * (8f + n * 40f + ridge * 22f + detail * 6f);

        if (ne > 0.01f)
        {
            var cliff = 1f - SmoothStep(0f, 220f, MathF.Abs(x - CoastlineX(z)));
            h += ne * cliff * 70f;
        }

        if (sw > 0.01f)
        {
            var terraced = MathF.Floor(h / 18f) * 18f;
            h += (terraced - h) * 0.55f * sw;
            h += sw * MathF.Sin(x * 0.012f + z * 0.008f) * 0.9f;
        }

        return h;
    }

    public static Vector3 Normal(float x, float z)
    {
        const float e = 8f;
        var dx = Height(x - e, z) - Height(x + e, z);
        var dz = Height(x, z - e) - Height(x, z + e);
        return Vector3.Normalize(new Vector3(dx, 2f * e, dz));
    }

    public static float SmoothStep(float a, float b, float x)
    {
        var t = Math.Clamp((x - a) / (b - a), 0f, 1f);
        return t * t * (3f - 2f * t);
    }

    public static float DistancePointSegment(Vector2 p, Vector2 a, Vector2 b)
    {
        var ab = b - a;
        var len2 = ab.LengthSquared();
        if (len2 < 1e-6f) return Vector2.Distance(p, a);
        var t = Math.Clamp(Vector2.Dot(p - a, ab) / len2, 0f, 1f);
        return Vector2.Distance(p, a + ab * t);
    }

    private static Vector2[][] BuildRoutes()
    {
        var routes = new List<Vector2[]>
        {
            // Central cross-expressway
            new[] { new Vector2(0f, -3200f), new Vector2(0f, 3200f) },
            new[] { new Vector2(-3200f, 0f), new Vector2(3200f, 0f) },
        };

        var ring = new Vector2[97];
        for (var i = 0; i <= 96; i++)
        {
            var a = i / 96f * MathF.PI * 2f;
            ring[i] = new Vector2(MathF.Cos(a) * 2400f, MathF.Sin(a) * 2400f);
        }
        routes.Add(ring);

        var gp = new Vector2[49];
        for (var i = 0; i <= 48; i++)
        {
            var a = i / 48f * MathF.PI * 2f;
            gp[i] = GpCenter + new Vector2(MathF.Sin(a) * 145f, MathF.Cos(a) * 145f);
        }
        routes.Add(gp);

        routes.Add(new[]
        {
            new Vector2(300f, 300f), new Vector2(650f, 420f), new Vector2(950f, 620f),
            new Vector2(1250f, 900f), new Vector2(1480f, 1300f), new Vector2(1560f, 1800f),
            new Vector2(1500f, 2400f), new Vector2(1250f, 2900f), new Vector2(900f, 3300f),
        });

        routes.Add(new[]
        {
            new Vector2(300f, -300f), new Vector2(620f, -480f), new Vector2(950f, -760f),
            new Vector2(1280f, -1080f), new Vector2(1010f, -1420f), new Vector2(1320f, -1780f),
            new Vector2(1080f, -2160f), new Vector2(1420f, -2600f), new Vector2(1250f, -3100f),
        });

        routes.Add(new[]
        {
            new Vector2(-300f, -300f), new Vector2(-700f, -620f), new Vector2(-1100f, -1000f),
            new Vector2(-1520f, -1480f), new Vector2(-1900f, -2060f), new Vector2(-2200f, -2700f),
        });

        return routes.ToArray();
    }

    private static (Vector2 Min, Vector2 Max)[] BuildRouteBounds()
    {
        var bounds = new (Vector2 Min, Vector2 Max)[Routes.Length];
        for (var r = 0; r < Routes.Length; r++)
        {
            var min = new Vector2(float.MaxValue);
            var max = new Vector2(float.MinValue);
            foreach (var p in Routes[r])
            {
                min = Vector2.Min(min, p);
                max = Vector2.Max(max, p);
            }
            bounds[r] = (min, max);
        }
        return bounds;
    }

    private static float Hash(int x, int y)
    {
        unchecked
        {
            var h = (uint)(x * 374761393 + y * 668265263);
            h = (h ^ (h >> 13)) * 1274126177u;
            return ((h ^ (h >> 16)) & 0xFFFFFF) / 16777215f;
        }
    }

    private static float Noise(float x, float y)
    {
        var xi = (int)MathF.Floor(x);
        var yi = (int)MathF.Floor(y);
        var fx = x - xi;
        var fy = y - yi;
        fx = fx * fx * (3f - 2f * fx);
        fy = fy * fy * (3f - 2f * fy);

        var a = Hash(xi, yi);
        var b = Hash(xi + 1, yi);
        var c = Hash(xi, yi + 1);
        var d = Hash(xi + 1, yi + 1);
        return (a + (b - a) * fx) + ((c + (d - c) * fx) - (a + (b - a) * fx)) * fy;
    }

    private static float Fbm(float x, float y, int octaves)
    {
        var sum = 0f;
        var amp = 0.5f;
        var norm = 0f;
        for (var i = 0; i < octaves; i++)
        {
            sum += Noise(x, y) * amp;
            norm += amp;
            x = x * 2.03f + 17.1f;
            y = y * 2.01f - 9.4f;
            amp *= 0.5f;
        }
        return sum / MathF.Max(norm, 1e-5f);
    }
}
