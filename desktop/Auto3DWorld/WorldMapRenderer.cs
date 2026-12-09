using System.Numerics;
using Auto3DWorld.Drive;

namespace Auto3DWorld;

/// <summary>
/// CPU cartography pass: samples <see cref="WorldTerrain"/> into a 1024x1024
/// shaded-relief topographic map with 50 m contours, bathymetry, biome fills,
/// the full road network and landmark pins. Output is BGRA8 for a SoftwareBitmap.
/// </summary>
internal static class WorldMapRenderer
{
    public const int Size = 1024;

    public readonly record struct Landmark(string Name, float X, float Z, Vector3 Color);

    public static readonly Landmark[] Landmarks =
    {
        new("HORIZON HUB", -420f, 470f, new Vector3(1.00f, 0.78f, 0.20f)),
        new("GP CIRCUIT", -280f, 280f, new Vector3(0.95f, 0.30f, 0.24f)),
        new("SUSPENSION BRIDGE", 570f, 0f, new Vector3(0.25f, 0.82f, 0.95f)),
        new("ROCK TUNNEL", 0f, 580f, new Vector3(0.98f, 0.62f, 0.20f)),
        new("FROZEN DRIFT LAKE", 620f, -620f, new Vector3(0.72f, 0.90f, 1.00f)),
        new("DESERT ARCH", -580f, 0f, new Vector3(0.94f, 0.48f, 0.18f)),
        new("SPEED TRAP", 0f, 240f, new Vector3(1.00f, 0.25f, 0.55f)),
        new("DRIFT ZONE", -650f, -650f, new Vector3(0.55f, 1.00f, 0.45f)),
    };

    private static readonly Vector2[][] Trails =
    {
        new[] { new Vector2(-760f, 180f), new Vector2(-420f, -60f), new Vector2(0f, -260f), new Vector2(360f, -520f) },
        new[] { new Vector2(260f, 360f), new Vector2(520f, 760f), new Vector2(760f, 1250f) },
        new[] { new Vector2(-260f, -360f), new Vector2(-620f, -820f), new Vector2(-1080f, -1250f) },
    };

    public static int PixelX(float worldX) => (int)MathF.Round((worldX + WorldTerrain.HalfSize) / (WorldTerrain.HalfSize * 2f) * Size);
    public static int PixelY(float worldZ) => (int)MathF.Round((WorldTerrain.HalfSize - worldZ) / (WorldTerrain.HalfSize * 2f) * Size);

    public static float MapX(float worldX) => (worldX + WorldTerrain.HalfSize) / (WorldTerrain.HalfSize * 2f) * Size;
    public static float MapY(float worldZ) => (WorldTerrain.HalfSize - worldZ) / (WorldTerrain.HalfSize * 2f) * Size;
    public static (float X, float Z) WorldAt(float px, float py) => (
        px / Size * WorldTerrain.HalfSize * 2f - WorldTerrain.HalfSize,
        WorldTerrain.HalfSize - py / Size * WorldTerrain.HalfSize * 2f);

    public static byte[] Render()
    {
        const int n = Size;
        const float cell = WorldTerrain.HalfSize * 2f / n;
        var height = new float[n + 1, n + 1];
        for (var j = 0; j <= n; j++)
        {
            var z = WorldTerrain.HalfSize - j * cell;
            for (var i = 0; i <= n; i++)
                height[i, j] = WorldTerrain.Height(-WorldTerrain.HalfSize + i * cell, z);
        }

        var pixels = new byte[n * n * 4];
        var sun = Vector3.Normalize(new Vector3(-0.55f, 0.72f, 0.42f));

        for (var y = 0; y < n; y++)
        {
            var wz = WorldTerrain.HalfSize - (y + 0.5f) * cell;
            for (var x = 0; x < n; x++)
            {
                var wx = -WorldTerrain.HalfSize + (x + 0.5f) * cell;
                var h = height[x, y];

                var hL = height[Math.Max(0, x - 1), y];
                var hR = height[Math.Min(n, x + 1), y];
                var hU = height[x, Math.Max(0, y - 1)];
                var hD = height[x, Math.Min(n, y + 1)];
                var normal = Vector3.Normalize(new Vector3(hL - hR, 2f * cell, hD - hU));
                var shade = Math.Clamp(Vector3.Dot(normal, sun), 0f, 1f);
                var light = 0.40f + 0.78f * shade;

                Vector3 color;
                var ocean = WorldTerrain.IsOcean(wx, wz);
                if (ocean)
                {
                    var depth = WorldTerrain.SmoothStep(0f, 1800f, wx - WorldTerrain.CoastlineX(wz));
                    color = Vector3.Lerp(new Vector3(0.16f, 0.58f, 0.66f), new Vector3(0.03f, 0.19f, 0.38f), depth);
                    var ring = MathF.Abs(depth * 5f % 1f - 0.5f);
                    if (ring < 0.035f) color *= 0.90f;
                    color *= 0.96f + 0.04f * MathF.Sin(wx * 0.010f + MathF.Sin(wz * 0.007f) * 2f);
                }
                else
                {
                    var tx = WorldTerrain.SmoothStep(-700f, 700f, wx + WorldTerrain.BiomeWarpX(wx, wz));
                    var tz = WorldTerrain.SmoothStep(700f, -700f, wz + WorldTerrain.BiomeWarpZ(wx, wz));
                    var ne = tx * (1f - tz);
                    var se = tx * tz;
                    var nw = (1f - tx) * (1f - tz);
                    var sw = (1f - tx) * tz;

                    var nwC = Vector3.Lerp(new Vector3(0.09f, 0.20f, 0.08f), new Vector3(0.22f, 0.40f, 0.14f), Math.Clamp(h / 160f, 0f, 1f));
                    var neC = Vector3.Lerp(new Vector3(0.12f, 0.28f, 0.12f), new Vector3(0.28f, 0.44f, 0.18f), Math.Clamp(h / 130f, 0f, 1f));
                    var seC = Vector3.Lerp(new Vector3(0.22f, 0.26f, 0.24f), new Vector3(0.42f, 0.45f, 0.48f), Math.Clamp(h / 120f, 0f, 1f));
                    seC = Vector3.Lerp(seC, new Vector3(0.94f, 0.96f, 0.99f), WorldTerrain.SmoothStep(235f, 345f, h));
                    var swC = Vector3.Lerp(new Vector3(0.46f, 0.22f, 0.10f), new Vector3(0.76f, 0.42f, 0.20f), Math.Clamp(h / 80f, 0f, 1f));
                    swC *= 0.95f + 0.05f * MathF.Sin(wx * 0.006f + MathF.Sin(wz * 0.004f) * 1.5f);
                    swC *= 0.94f + 0.04f * (MathF.Floor(h / 20f) % 3f);

                    var beach = 1f - WorldTerrain.SmoothStep(0f, 150f, MathF.Abs(wx - WorldTerrain.CoastlineX(wz)));
                    neC = Vector3.Lerp(neC, new Vector3(0.79f, 0.71f, 0.51f), beach * 0.85f);

                    var lake = Vector2.Distance(new Vector2(wx, wz), new Vector2(620f, -620f));
                    var ice = 1f - WorldTerrain.SmoothStep(300f, 380f, lake);
                    seC = Vector3.Lerp(seC, new Vector3(0.52f, 0.76f, 0.92f), ice * 0.95f);

                    color = nwC * nw + neC * ne + seC * se + swC * sw;

                    // 50 m topographic contour isolines on land
                    var c0 = MathF.Floor(h / 50f);
                    var cx = MathF.Floor(height[Math.Min(n, x + 1), y] / 50f);
                    var cz = MathF.Floor(height[x, Math.Min(n, y + 1)] / 50f);
                    if ((c0 != cx || c0 != cz) && h > 15f) color *= 0.78f;
                }

                color *= light;
                color = Vector3.Clamp(color, Vector3.Zero, Vector3.One);
                var o = (y * n + x) * 4;
                pixels[o + 0] = (byte)(color.Z * 255f);
                pixels[o + 1] = (byte)(color.Y * 255f);
                pixels[o + 2] = (byte)(color.X * 255f);
                pixels[o + 3] = 255;
            }
        }

        // Double-stroke asphalt network: dark casing first, bright fill second.
        for (var r = 0; r < WorldTerrain.Routes.Length; r++)
            DrawRoute(pixels, WorldTerrain.Routes[r], 5.5f, new Vector3(0.09f, 0.10f, 0.12f), 1f, r, casing: true);
        for (var r = 0; r < WorldTerrain.Routes.Length; r++)
            DrawRoute(pixels, WorldTerrain.Routes[r], 2.4f, InnerRoadColor(r), 1f, r, casing: false);

        foreach (var trail in Trails)
            DrawTrail(pixels, trail);

        foreach (var lm in Landmarks)
            DrawLandmark(pixels, lm);

        return pixels;
    }

    private static Vector3 InnerRoadColor(int route)
    {
        return route switch
        {
            0 or 1 => new Vector3(0.98f, 0.78f, 0.34f),
            3 => new Vector3(0.93f, 0.93f, 0.92f),
            6 => new Vector3(0.94f, 0.66f, 0.30f),
            _ => new Vector3(0.80f, 0.83f, 0.86f),
        };
    }

    private static void DrawRoute(byte[] pixels, Vector2[] route, float width, Vector3 color, float alpha, int routeIndex, bool casing)
    {
        for (var i = 0; i < route.Length - 1; i++)
        {
            var a = route[i];
            var b = route[i + 1];
            var midX = (a.X + b.X) * 0.5f;
            var midZ = (a.Y + b.Y) * 0.5f;

            var stroke = color;
            if (!casing)
            {
                if (routeIndex == 1 && midX > 420f && midX < 720f)
                    stroke = new Vector3(0.30f, 0.86f, 0.96f); // suspension bridge deck
                else if (routeIndex == 0 && midZ > 520f && midZ < 640f)
                    stroke = new Vector3(0.96f, 0.74f, 0.30f); // lit rock tunnel
            }

            var dashed = routeIndex == 0 && midZ > 520f && midZ < 640f && !casing;
            if (dashed)
            {
                DrawDashed(pixels, a, b, 4f, 7f, width, stroke);
            }
            else
            {
                DrawSegment(pixels, MapX(a.X), MapY(a.Y), MapX(b.X), MapY(b.Y), width, stroke, alpha);
            }
        }
    }

    private static void DrawTrail(byte[] pixels, Vector2[] trail)
    {
        for (var i = 0; i < trail.Length - 1; i++)
            DrawDashed(pixels, trail[i], trail[i + 1], 3.5f, 9f, 1.7f, new Vector3(0.86f, 0.72f, 0.42f));
    }

    private static void DrawDashed(byte[] pixels, Vector2 a, Vector2 b, float dash, float gap, float width, Vector3 color)
    {
        var x0 = MapX(a.X);
        var y0 = MapY(a.Y);
        var x1 = MapX(b.X);
        var y1 = MapY(b.Y);
        var len = MathF.Sqrt((x1 - x0) * (x1 - x0) + (y1 - y0) * (y1 - y0));
        if (len < 0.01f) return;
        var dirX = (x1 - x0) / len;
        var dirY = (y1 - y0) / len;
        for (var d = 0f; d < len; d += dash + gap)
        {
            var e = MathF.Min(d + dash, len);
            DrawSegment(pixels, x0 + dirX * d, y0 + dirY * d, x0 + dirX * e, y0 + dirY * e, width, color, 1f);
        }
    }

    private static void DrawSegment(byte[] pixels, float x0, float y0, float x1, float y1, float width, Vector3 color, float alpha)
    {
        const int n = Size;
        var half = width * 0.5f;
        var minX = Math.Max(0, (int)MathF.Floor(MathF.Min(x0, x1) - half - 1f));
        var maxX = Math.Min(n - 1, (int)MathF.Ceiling(MathF.Max(x0, x1) + half + 1f));
        var minY = Math.Max(0, (int)MathF.Floor(MathF.Min(y0, y1) - half - 1f));
        var maxY = Math.Min(n - 1, (int)MathF.Ceiling(MathF.Max(y0, y1) + half + 1f));
        var ab = new Vector2(x1 - x0, y1 - y0);
        var len2 = ab.LengthSquared();

        for (var y = minY; y <= maxY; y++)
        {
            for (var x = minX; x <= maxX; x++)
            {
                var p = new Vector2(x + 0.5f, y + 0.5f);
                float d;
                if (len2 < 1e-5f)
                {
                    d = Vector2.Distance(p, new Vector2(x0, y0));
                }
                else
                {
                    var t = Math.Clamp(Vector2.Dot(p - new Vector2(x0, y0), ab) / len2, 0f, 1f);
                    d = Vector2.Distance(p, new Vector2(x0, y0) + ab * t);
                }

                if (d > half) continue;
                var a = alpha * (1f - WorldTerrain.SmoothStep(half * 0.55f, half, d));
                Blend(pixels, x, y, color, a);
            }
        }
    }

    private static void DrawLandmark(byte[] pixels, Landmark lm)
    {
        var cx = MapX(lm.X);
        var cy = MapY(lm.Z);
        var r = 6.5f;
        for (var y = (int)(cy - r - 3f); y <= (int)(cy + r + 3f); y++)
        {
            if (y < 0 || y >= Size) continue;
            for (var x = (int)(cx - r - 3f); x <= (int)(cx + r + 3f); x++)
            {
                if (x < 0 || x >= Size) continue;
                var d = MathF.Sqrt((x + 0.5f - cx) * (x + 0.5f - cx) + (y + 0.5f - cy) * (y + 0.5f - cy));
                if (d <= r) Blend(pixels, x, y, lm.Color, 1f);
                else if (d <= r + 2f) Blend(pixels, x, y, new Vector3(0.97f, 0.98f, 1f), 0.9f);
            }
        }
    }

    private static void Blend(byte[] pixels, int x, int y, Vector3 color, float alpha)
    {
        var o = (y * Size + x) * 4;
        var inv = 1f - alpha;
        pixels[o + 0] = (byte)Math.Clamp(pixels[o + 0] * inv + color.Z * alpha * 255f, 0f, 255f);
        pixels[o + 1] = (byte)Math.Clamp(pixels[o + 1] * inv + color.Y * alpha * 255f, 0f, 255f);
        pixels[o + 2] = (byte)Math.Clamp(pixels[o + 2] * inv + color.X * alpha * 255f, 0f, 255f);
        pixels[o + 3] = 255;
    }
}
