using System.Numerics;

namespace Auto3DWorld.Drive;

internal enum RegionId
{
    NwCircuit = 0, // Northwest: FIA Grand Prix Circuit & Horizon Outpost (X < 0, Z >= 0)
    NeCoastal = 1, // Northeast: Pacific Coastal Highway & Suspension Bridge (X >= 0, Z >= 0)
    SeAlpine = 2,  // Southeast: Alpine Snow Peaks & Frozen Lake (X >= 0, Z < 0)
    SwDesert = 3,  // Southwest: Red-Rock Desert Dunes & Canyon Expressway (X < 0, Z < 0)
}

internal readonly record struct RegionDef(
    RegionId Id,
    string Name,
    string ShortLabel,
    Vector2 FastTravelPos,
    float FastTravelHeading,
    Vector3 GroundColor,
    Vector3 SkyZenith,
    Vector3 SkyHorizon,
    Vector3 SunColor,
    float OffroadGrip,
    float Wetness,
    float FogDensity
);

internal readonly record struct BiomeBlendState(
    RegionId PrimaryRegion,
    string RegionName,
    Vector3 GroundColor,
    Vector3 SkyZenith,
    Vector3 SkyHorizon,
    Vector3 SunColor,
    float OffroadGrip,
    float Wetness,
    float FogDensity
);

/// <summary>
/// Defines the 16 km x 16 km (-8000m..+8000m) connected open world as 4
/// 8 km x 8 km quadrants linked by shared highway borders, bridges, and tunnels.
/// Continuously blends biome atmosphere, terrain albedo, and surface grip
/// across a 400m border seam with zero loading screens.
/// </summary>
internal sealed class RegionGraph
{
    public const float WorldHalfSize = 8000f;
    public const float BorderBlendWidth = 400f;
    public const float ChunkSize = 512f;

    public static readonly RegionDef[] Regions =
    {
        new(
            RegionId.NwCircuit,
            "FIA GRAND PRIX CIRCUIT",
            "NW · GP CIRCUIT",
            new Vector2(-280f, 240f),
            0f,
            new Vector3(0.14f, 0.27f, 0.10f),
            new Vector3(0.09f, 0.30f, 0.78f),
            new Vector3(0.52f, 0.72f, 0.94f),
            new Vector3(1.0f, 0.97f, 0.91f),
            0.78f,
            0.0f,
            0.00075f),
        new(
            RegionId.NeCoastal,
            "PACIFIC COASTAL HIGHWAY",
            "NE · COASTAL",
            new Vector2(600f, 600f),
            MathF.PI * 0.25f,
            new Vector3(0.18f, 0.28f, 0.14f),
            new Vector3(0.08f, 0.22f, 0.56f),
            new Vector3(0.88f, 0.58f, 0.36f),
            new Vector3(1.0f, 0.74f, 0.44f),
            0.76f,
            0.18f,
            0.00095f),
        new(
            RegionId.SeAlpine,
            "ALPINE SNOW PEAKS",
            "SE · ALPINE SNOW",
            new Vector2(650f, -650f),
            MathF.PI * 0.75f,
            new Vector3(0.82f, 0.87f, 0.94f),
            new Vector3(0.20f, 0.34f, 0.58f),
            new Vector3(0.62f, 0.74f, 0.86f),
            new Vector3(0.92f, 0.96f, 1.0f),
            0.65f,
            0.35f,
            0.00110f),
        new(
            RegionId.SwDesert,
            "RED-ROCK DESERT CANYON",
            "SW · DESERT DUNES",
            new Vector2(-650f, -650f),
            -MathF.PI * 0.75f,
            new Vector3(0.66f, 0.42f, 0.22f),
            new Vector3(0.14f, 0.34f, 0.76f),
            new Vector3(0.86f, 0.68f, 0.46f),
            new Vector3(1.0f, 0.90f, 0.72f),
            0.58f,
            0.0f,
            0.00080f),
    };

    public static RegionId GetPrimaryRegion(Vector2 pos)
    {
        return (pos.X < 0f, pos.Y >= 0f) switch
        {
            (true, true) => RegionId.NwCircuit,
            (false, true) => RegionId.NeCoastal,
            (false, false) => RegionId.SeAlpine,
            (true, false) => RegionId.SwDesert,
        };
    }

    public static BiomeBlendState EvaluateBiomeBlend(Vector2 pos)
    {
        // Smooth bilinear blend across X=0 and Z=0 borders over +/- BorderBlendWidth
        var tx = Math.Clamp((pos.X + BorderBlendWidth * 0.5f) / BorderBlendWidth, 0f, 1f);
        var tz = Math.Clamp((pos.Y + BorderBlendWidth * 0.5f) / BorderBlendWidth, 0f, 1f);
        tx = tx * tx * (3f - 2f * tx);
        tz = tz * tz * (3f - 2f * tz);

        var nw = Regions[(int)RegionId.NwCircuit];
        var ne = Regions[(int)RegionId.NeCoastal];
        var se = Regions[(int)RegionId.SeAlpine];
        var sw = Regions[(int)RegionId.SwDesert];

        Vector3 LerpBilinear(Vector3 a00, Vector3 a10, Vector3 a01, Vector3 a11) =>
            Vector3.Lerp(Vector3.Lerp(a00, a10, tx), Vector3.Lerp(a01, a11, tx), tz);

        float LerpBilinearF(float a00, float a10, float a01, float a11)
        {
            var b0 = a00 + (a10 - a00) * tx;
            var b1 = a01 + (a11 - a01) * tx;
            return b0 + (b1 - b0) * tz;
        }

        var primary = GetPrimaryRegion(pos);
        return new BiomeBlendState(
            PrimaryRegion: primary,
            RegionName: Regions[(int)primary].ShortLabel,
            GroundColor: LerpBilinear(sw.GroundColor, se.GroundColor, nw.GroundColor, ne.GroundColor),
            SkyZenith: LerpBilinear(sw.SkyZenith, se.SkyZenith, nw.SkyZenith, ne.SkyZenith),
            SkyHorizon: LerpBilinear(sw.SkyHorizon, se.SkyHorizon, nw.SkyHorizon, ne.SkyHorizon),
            SunColor: LerpBilinear(sw.SunColor, se.SunColor, nw.SunColor, ne.SunColor),
            OffroadGrip: LerpBilinearF(sw.OffroadGrip, se.OffroadGrip, nw.OffroadGrip, ne.OffroadGrip),
            Wetness: LerpBilinearF(sw.Wetness, se.Wetness, nw.Wetness, ne.Wetness),
            FogDensity: LerpBilinearF(sw.FogDensity, se.FogDensity, nw.FogDensity, ne.FogDensity));
    }
}
