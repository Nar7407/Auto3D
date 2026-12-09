using System.Numerics;

namespace Auto3DWorld.Drive;

internal sealed class WorldCollider
{
    public Vector2 Center { get; init; }
    public Vector2 HalfExtents { get; init; }
    public float RotationY { get; init; }
    public bool IsCircle { get; init; }
    public bool IsBreakable { get; init; }
    public int DynamicPropIndex { get; init; } = -1;
}

internal sealed class WorldPropDraw
{
    public required DriveSubMesh Mesh { get; init; }
    public Matrix4x4 World { get; set; } = Matrix4x4.Identity;
    public Vector3 BoundsCenter { get; init; }
    public bool AlwaysDraw { get; init; }
    public bool CastShadow { get; init; } = true;
    public int DynamicPropIndex { get; init; } = -1;
    /// <summary>Steel-gong index for firing range hit feedback, or -1.</summary>
    public int RangeGongIndex { get; set; } = -1;
}

internal sealed class DriveWorldData
{
    public required List<WorldPropDraw> Props { get; init; }
    public required List<WorldCollider> Colliders { get; init; }
    public required int DynamicPropCount { get; init; }
}

/// <summary>
/// Builds the seamless 16 km x 16 km connected open world (4 quadrants linked
/// by 4-lane highways, a golden-hour suspension bridge, a lit coastal rock
/// tunnel, a frozen alpine lake, and a red-rock desert canyon expressway).
/// </summary>
internal static class DriveWorldBuilder
{
    public static DriveWorldData Build(string environment, string weather)
    {
        var draws = new List<WorldPropDraw>(2048);
        var colliders = new List<WorldCollider>(512);

        // 1. Continuous 4-Quadrant Heightfield Terrain (8km x 8km each = 16km x 16km total)
        AddTerrainQuadrant(draws, -8000f, 0f, 0);    // NW: FIA GP Circuit / green hills
        AddTerrainQuadrant(draws, 0f, 0f, 1);        // NE: Pacific coastal / cliffs
        AddTerrainQuadrant(draws, 0f, -8000f, 2);    // SE: Alpine snow peaks
        AddTerrainQuadrant(draws, -8000f, -8000f, 3); // SW: Red-rock desert

        // 2. Seamless Highway Arteries linking all 4 quadrants (N-S X=0 and E-W Z=0)
        BuildConnectingHighways(draws, colliders);

        // 2b. Continuous 2400 m ring highway joining the four quadrant hubs
        BuildRingHighway(draws, colliders);

        // 2c. Coastal cliff highway, alpine switchbacks and desert expressway
        BuildScenicHighways(draws);

        // 3. NW Quadrant: FIA Grand Prix Circuit & Horizon Outpost (centered at (-280, 280))
        BuildNwGrandPrixCircuit(draws, colliders, new Vector2(-280f, 280f));

        // 4. NE Quadrant: Pacific Coastal Highway, Suspension Bridge, Lit Tunnel & Ocean
        BuildNeCoastalRegion(draws, colliders);

        // 5. SE Quadrant: Alpine Snow Peaks, Frozen Drift Lake & Snow Pines
        BuildSeAlpineRegion(draws, colliders);

        // 6. SW Quadrant: Red-Rock Desert Mesas, Natural Rock Arch & Canyon Expressway
        BuildSwDesertRegion(draws, colliders);

        // 7. Knockable dynamic props (traffic cones & tire stacks)
        var dynamicCount = BuildDynamicProps(draws, colliders);

        return new DriveWorldData
        {
            Props = draws,
            Colliders = colliders,
            DynamicPropCount = dynamicCount,
        };
    }

    private static void BuildScenicHighways(List<WorldPropDraw> draws)
    {
        for (var r = 4; r < WorldTerrain.Routes.Length; r++)
        {
            var route = WorldTerrain.Routes[r];
            for (var i = 0; i < route.Length - 1; i++)
            {
                var a = route[i];
                var b = route[i + 1];
                var dx = b.X - a.X;
                var dz = b.Y - a.Y;
                var len = MathF.Sqrt(dx * dx + dz * dz);
                if (len < 1f) continue;
                var angle = MathF.Atan2(dx, dz);
                var steps = Math.Max(1, (int)MathF.Ceiling(len / 24f));
                var segLen = len / steps;

                for (var s = 0; s < steps; s++)
                {
                    var t = (s + 0.5f) / steps;
                    var mx = a.X + dx * t;
                    var mz = a.Y + dz * t;
                    var y = WorldTerrain.Height(mx, mz) + 0.02f;
                    var world = Matrix4x4.CreateRotationY(angle) * Matrix4x4.CreateTranslation(mx, y, mz);
                    draws.Add(new WorldPropDraw
                    {
                        Mesh = GltfMeshLoader.CreateBoxMesh(Vector3.Zero, new Vector3(15f, 0.03f, segLen * 1.03f), new Vector4(0.05f, 0.052f, 0.058f, 1f), metallic: 0.02f, roughness: 0.6f, materialFlags: 1),
                        World = world,
                        BoundsCenter = new Vector3(mx, y, mz),
                        CastShadow = false,
                    });

                    if (s % 2 == 0)
                    {
                        draws.Add(new WorldPropDraw
                        {
                            Mesh = GltfMeshLoader.CreateBoxMesh(Vector3.Zero, new Vector3(0.28f, 0.01f, segLen * 0.55f), new Vector4(0.92f, 0.88f, 0.72f, 1f), roughness: 0.4f),
                            World = Matrix4x4.CreateRotationY(angle) * Matrix4x4.CreateTranslation(mx, y + 0.02f, mz),
                            BoundsCenter = new Vector3(mx, y, mz),
                            CastShadow = false,
                        });
                    }
                }
            }
        }
    }

    private static void AddTerrainQuadrant(List<WorldPropDraw> draws, float minX, float minZ, int regionIndex)
    {
        const int segments = 160;
        const float size = 8000f;
        var step = size / segments;
        var baseColor = RegionGraph.Regions[regionIndex].GroundColor * 1.18f;
        var verts = new DriveVertex[(segments + 1) * (segments + 1)];
        var indices = new uint[segments * segments * 6];

        for (var j = 0; j <= segments; j++)
        {
            var z = minZ + j * step;
            for (var i = 0; i <= segments; i++)
            {
                var x = minX + i * step;
                verts[j * (segments + 1) + i] = new DriveVertex
                {
                    Position = new Vector3(x, WorldTerrain.Height(x, z), z),
                    Normal = WorldTerrain.Normal(x, z),
                    UV = new Vector2(i / (float)segments * 24f, j / (float)segments * 24f),
                };
            }
        }

        var k = 0;
        for (var j = 0; j < segments; j++)
        {
            for (var i = 0; i < segments; i++)
            {
                var a = (uint)(j * (segments + 1) + i);
                var b = a + 1;
                var c = a + (uint)(segments + 2);
                var d = a + (uint)(segments + 1);
                indices[k++] = a; indices[k++] = c; indices[k++] = b;
                indices[k++] = a; indices[k++] = d; indices[k++] = c;
            }
        }

        draws.Add(new WorldPropDraw
        {
            Mesh = new DriveSubMesh
            {
                Vertices = verts,
                Indices = indices,
                BaseColor = new Vector4(baseColor, 1f),
                Metallic = 0f,
                Roughness = 0.94f,
                MaterialFlags = 8,
            },
            BoundsCenter = new Vector3(minX + size * 0.5f, 0f, minZ + size * 0.5f),
            AlwaysDraw = true,
            CastShadow = false,
        });
    }

    private static void BuildRingHighway(List<WorldPropDraw> draws, List<WorldCollider> colliders)
    {
        const int segments = 144;
        const float radius = 2400f;
        var road = GltfMeshLoader.CreateBoxMesh(Vector3.Zero, new Vector3(20f, 0.03f, 5.4f), new Vector4(0.045f, 0.048f, 0.055f, 1f), metallic: 0.02f, roughness: 0.62f, materialFlags: 1);
        var dash = GltfMeshLoader.CreateBoxMesh(Vector3.Zero, new Vector3(0.30f, 0.01f, 3.6f), new Vector4(0.92f, 0.90f, 0.82f, 1f), roughness: 0.4f);
        var rail = GltfMeshLoader.CreateBoxMesh(new Vector3(0, 0.42f, 0), new Vector3(0.42f, 0.84f, 13f), new Vector4(0.64f, 0.67f, 0.72f, 1f), metallic: 0.75f, roughness: 0.3f);

        for (var i = 0; i < segments; i++)
        {
            var a = i / (float)segments * MathF.PI * 2f;
            var x = MathF.Cos(a) * radius;
            var z = MathF.Sin(a) * radius;
            var tangent = a + MathF.PI * 0.5f;
            var world = Matrix4x4.CreateRotationY(tangent) * Matrix4x4.CreateTranslation(x, 0.02f, z);
            draws.Add(new WorldPropDraw { Mesh = road, World = world, BoundsCenter = new Vector3(x, 0, z), CastShadow = false });

            if (i % 2 == 0)
            {
                draws.Add(new WorldPropDraw
                {
                    Mesh = dash,
                    World = Matrix4x4.CreateRotationY(tangent) * Matrix4x4.CreateTranslation(x, 0.035f, z),
                    BoundsCenter = new Vector3(x, 0, z),
                    CastShadow = false,
                });
            }

            if (i % 3 == 0)
            {
                var nx = MathF.Cos(a);
                var nz = MathF.Sin(a);
                foreach (var side in new[] { 11f, -11f })
                {
                    var p = new Vector3(x + nx * side, 0f, z + nz * side);
                    draws.Add(new WorldPropDraw
                    {
                        Mesh = rail,
                        World = Matrix4x4.CreateRotationY(tangent) * Matrix4x4.CreateTranslation(p),
                        BoundsCenter = p,
                    });
                    colliders.Add(new WorldCollider
                    {
                        Center = new Vector2(p.X, p.Z),
                        HalfExtents = new Vector2(0.3f, 6.5f),
                        RotationY = tangent,
                    });
                }
            }
        }
    }

    private static void BuildConnectingHighways(List<WorldPropDraw> draws, List<WorldCollider> colliders)
    {
        // North-South 4-lane Expressway (X = 0, Z = -2800..+2800)
        draws.Add(new WorldPropDraw
        {
            Mesh = GltfMeshLoader.CreateBoxMesh(
                new Vector3(0f, 0.015f, 0f),
                new Vector3(18f, 0.03f, 5600f),
                new Vector4(0.045f, 0.048f, 0.055f, 1f),
                metallic: 0.02f,
                roughness: 0.65f,
                materialFlags: 1),
            AlwaysDraw = true,
            CastShadow = false,
        });

        // East-West 4-lane Expressway (Z = 0, X = -2800..+2800)
        draws.Add(new WorldPropDraw
        {
            Mesh = GltfMeshLoader.CreateBoxMesh(
                new Vector3(0f, 0.016f, 0f),
                new Vector3(5600f, 0.03f, 18f),
                new Vector4(0.045f, 0.048f, 0.055f, 1f),
                metallic: 0.02f,
                roughness: 0.65f,
                materialFlags: 1),
            AlwaysDraw = true,
            CastShadow = false,
        });

        // Dashed highway lane markings & W-beam steel guardrails along arteries
        var dashNs = GltfMeshLoader.CreateBoxMesh(Vector3.Zero, new Vector3(0.32f, 0.01f, 5.5f), new Vector4(0.90f, 0.90f, 0.92f, 1f), roughness: 0.45f);
        var dashEw = GltfMeshLoader.CreateBoxMesh(Vector3.Zero, new Vector3(5.5f, 0.01f, 0.32f), new Vector4(0.90f, 0.90f, 0.92f, 1f), roughness: 0.45f);
        var guardrail = GltfMeshLoader.CreateBoxMesh(new Vector3(0, 0.42f, 0), new Vector3(0.45f, 0.84f, 18f), new Vector4(0.62f, 0.65f, 0.70f, 1f), metallic: 0.75f, roughness: 0.32f);

        for (var d = -1600f; d <= 1600f; d += 22f)
        {
            if (MathF.Abs(d) < 20f) continue;
            draws.Add(new WorldPropDraw { Mesh = dashNs, World = Matrix4x4.CreateTranslation(0f, 0.034f, d), BoundsCenter = new Vector3(0, 0, d), CastShadow = false });
            draws.Add(new WorldPropDraw { Mesh = dashEw, World = Matrix4x4.CreateTranslation(d, 0.034f, 0f), BoundsCenter = new Vector3(d, 0, 0), CastShadow = false });
        }

        for (var d = -1200f; d <= 1200f; d += 44f)
        {
            if (MathF.Abs(d) < 40f || (d > 380f && d < 760f)) continue; // Leave bridge/interchange gaps
            foreach (var side in new[] { -10.5f, 10.5f })
            {
                var pNs = new Vector3(side, 0f, d);
                draws.Add(new WorldPropDraw { Mesh = guardrail, World = Matrix4x4.CreateTranslation(pNs), BoundsCenter = pNs });
                colliders.Add(new WorldCollider { Center = new Vector2(pNs.X, pNs.Z), HalfExtents = new Vector2(0.3f, 9f) });

                var pEw = new Vector3(d, 0f, side);
                draws.Add(new WorldPropDraw { Mesh = guardrail, World = Matrix4x4.CreateRotationY(MathF.PI * 0.5f) * Matrix4x4.CreateTranslation(pEw), BoundsCenter = pEw });
                colliders.Add(new WorldCollider { Center = new Vector2(pEw.X, pEw.Z), HalfExtents = new Vector2(0.3f, 9f), RotationY = MathF.PI * 0.5f });
            }
        }
    }

    private static void BuildNwGrandPrixCircuit(List<WorldPropDraw> draws, List<WorldCollider> colliders, Vector2 center)
    {
        const int segments = 72;
        const float radiusX = 145f;
        const float radiusZ = 145f;
        const float roadWidth = 18f;

        var segMesh = GltfMeshLoader.CreateBoxMesh(Vector3.Zero, new Vector3(roadWidth, 0.03f, 14.5f), new Vector4(0.045f, 0.048f, 0.055f, 1f), metallic: 0.02f, roughness: 0.65f, materialFlags: 1);
        var curbRed = CreateBeveledCurbMesh(1.65f, 0.10f, 7.0f, new Vector4(0.78f, 0.07f, 0.07f, 1f));
        var curbWhite = CreateBeveledCurbMesh(1.65f, 0.10f, 7.0f, new Vector4(0.90f, 0.90f, 0.92f, 1f));
        var barrierMesh = GltfMeshLoader.CreateBoxMesh(new Vector3(0, 0.48f, 0), new Vector3(0.75f, 0.96f, 13.0f), new Vector4(0.56f, 0.58f, 0.62f, 1f), metallic: 0.1f, roughness: 0.78f);

        for (var i = 0; i < segments; i++)
        {
            var a = i / (float)segments * MathF.PI * 2f;
            var x = center.X + MathF.Sin(a) * radiusX;
            var z = center.Y + MathF.Cos(a) * radiusZ;
            var tangentAngle = a + MathF.PI * 0.5f;

            draws.Add(new WorldPropDraw
            {
                Mesh = segMesh,
                World = Matrix4x4.CreateRotationY(tangentAngle) * Matrix4x4.CreateTranslation(x, 0.02f, z),
                BoundsCenter = new Vector3(x, 0, z),
                CastShadow = false,
            });

            var nx = MathF.Sin(a);
            var nz = MathF.Cos(a);
            var curbMesh = (i % 2 == 0) ? curbRed : curbWhite;
            draws.Add(new WorldPropDraw
            {
                Mesh = curbMesh,
                World = Matrix4x4.CreateRotationY(tangentAngle) * Matrix4x4.CreateTranslation(x + nx * (roadWidth * 0.5f + 0.8f), 0.025f, z + nz * (roadWidth * 0.5f + 0.8f)),
                BoundsCenter = new Vector3(x, 0, z),
                CastShadow = false,
            });
            draws.Add(new WorldPropDraw
            {
                Mesh = curbMesh,
                World = Matrix4x4.CreateRotationY(tangentAngle + MathF.PI) * Matrix4x4.CreateTranslation(x - nx * (roadWidth * 0.5f + 0.8f), 0.025f, z - nz * (roadWidth * 0.5f + 0.8f)),
                BoundsCenter = new Vector3(x, 0, z),
                CastShadow = false,
            });

            // Outer concrete Jersey barriers (leave entry gap toward X=0 / Z=0 highways)
            if (i % 2 == 0 && MathF.Abs(x) > 22f && MathF.Abs(z) > 22f)
            {
                var bx = x + nx * (roadWidth * 0.5f + 3.4f);
                var bz = z + nz * (roadWidth * 0.5f + 3.4f);
                var bWorld = Matrix4x4.CreateRotationY(tangentAngle) * Matrix4x4.CreateTranslation(bx, 0f, bz);
                draws.Add(new WorldPropDraw { Mesh = barrierMesh, World = bWorld, BoundsCenter = new Vector3(bx, 0, bz) });
                colliders.Add(new WorldCollider { Center = new Vector2(bx, bz), HalfExtents = new Vector2(0.45f, 6.5f), RotationY = tangentAngle });
            }
        }

        // Start/Finish Gantry & Speed Trap Arches
        BuildStartGantry(draws, colliders, new Vector3(0f, 0f, 80f));
        BuildSpeedTrapArch(draws, colliders, new Vector3(0f, 0f, 240f), 0f, new Vector3(0.1f, 0.85f, 1.0f));
        BuildSpeedTrapArch(draws, colliders, new Vector3(center.X + radiusX, 0f, center.Y), 0f, new Vector3(1.0f, 0.55f, 0.1f));

        // Glass-walled Pit Garages & Grandstand
        var pitPos = new Vector3(center.X + 26f, 0f, center.Y + 15f);
        var pitWorld = Matrix4x4.CreateTranslation(pitPos);
        draws.Add(new WorldPropDraw { Mesh = GltfMeshLoader.CreateBoxMesh(new Vector3(0, 3.0f, 0), new Vector3(10f, 6.0f, 48f), new Vector4(0.18f, 0.20f, 0.24f, 1f), metallic: 0.45f, roughness: 0.35f), World = pitWorld, BoundsCenter = pitPos });
        draws.Add(new WorldPropDraw { Mesh = GltfMeshLoader.CreateBoxMesh(new Vector3(-5.05f, 2.5f, 0), new Vector3(0.2f, 3.2f, 42f), new Vector4(0.08f, 0.18f, 0.26f, 0.78f), metallic: 0.2f, roughness: 0.08f, clearcoat: 1f, isTransparent: true), World = pitWorld, BoundsCenter = pitPos, CastShadow = false });
        draws.Add(new WorldPropDraw { Mesh = GltfMeshLoader.CreateBoxMesh(new Vector3(-1.5f, 6.2f, 0), new Vector3(13f, 0.45f, 50f), new Vector4(0.88f, 0.12f, 0.10f, 1f), metallic: 0.3f, roughness: 0.35f), World = pitWorld, BoundsCenter = pitPos });
        colliders.Add(new WorldCollider { Center = new Vector2(pitPos.X, pitPos.Z), HalfExtents = new Vector2(5.2f, 24.2f) });

        // Conifer trees & swaying grass around NW circuit
        BuildConiferCluster(draws, colliders, center, 185f, 290f, 140, snow: false);
    }

    private static void BuildNeCoastalRegion(List<WorldPropDraw> draws, List<WorldCollider> colliders)
    {
        // Pacific Gerstner Ocean on the far Northeast coast
        draws.Add(new WorldPropDraw
        {
            Mesh = GltfMeshLoader.CreateBoxMesh(
                new Vector3(1450f, -0.6f, 1150f),
                new Vector3(2000f, 0.4f, 2700f),
                new Vector4(0.02f, 0.22f, 0.36f, 1f),
                metallic: 0.15f,
                roughness: 0.08f,
                materialFlags: 4),
            BoundsCenter = new Vector3(1450f, 0f, 1150f),
            AlwaysDraw = true,
            CastShadow = false,
        });

        // Golden-Hour Suspension Bridge spanning X = 420..720 along Z = 0
        var towerMat = new Vector4(0.76f, 0.24f, 0.12f, 1f);
        foreach (var tx in new[] { 490f, 650f })
        {
            foreach (var tz in new[] { -10.5f, 10.5f })
            {
                var p = new Vector3(tx, 0f, tz);
                draws.Add(new WorldPropDraw { Mesh = CreateTaperedCylinderMesh(p, 1.4f, 0.9f, 36f, 8, towerMat, metallic: 0.65f, roughness: 0.3f), BoundsCenter = p });
                colliders.Add(new WorldCollider { Center = new Vector2(tx, tz), HalfExtents = new Vector2(1.5f, 1.5f), IsCircle = true });
            }
            var cross = new Vector3(tx, 26f, 0f);
            draws.Add(new WorldPropDraw { Mesh = GltfMeshLoader.CreateBoxMesh(cross, new Vector3(1.6f, 2.2f, 22f), towerMat, metallic: 0.65f, roughness: 0.3f), BoundsCenter = cross });
        }

        // Main suspension cables (parabolic sag) and vertical hangers
        var cableMat = new Vector4(0.72f, 0.34f, 0.16f, 1f);
        foreach (var side in new[] { -10.5f, 10.5f })
        {
            AddCableSpan(draws, new Vector3(430f, 3f, side), new Vector3(490f, 34f, side), 5, 1.2f, cableMat);
            AddCableSpan(draws, new Vector3(490f, 34f, side), new Vector3(650f, 34f, side), 10, 12f, cableMat);
            AddCableSpan(draws, new Vector3(650f, 34f, side), new Vector3(710f, 3f, side), 5, 1.2f, cableMat);

            for (var x = 505f; x <= 635f; x += 13f)
            {
                var t = (x - 490f) / 160f;
                var top = 34f - 48f * t * (1f - t);
                var len = MathF.Max(top - 0.3f, 1f);
                var p = new Vector3(x, len * 0.5f, side);
                draws.Add(new WorldPropDraw
                {
                    Mesh = GltfMeshLoader.CreateBoxMesh(Vector3.Zero, new Vector3(0.10f, len, 0.10f), cableMat, metallic: 0.6f, roughness: 0.35f),
                    World = Matrix4x4.CreateTranslation(p),
                    BoundsCenter = p,
                    CastShadow = false,
                });
            }
        }

        // Bridge deck fascia rails
        draws.Add(new WorldPropDraw { Mesh = GltfMeshLoader.CreateBoxMesh(new Vector3(570f, 0.55f, -11.2f), new Vector3(300f, 1.1f, 0.5f), new Vector4(0.70f, 0.32f, 0.15f, 1f), metallic: 0.6f, roughness: 0.32f), BoundsCenter = new Vector3(570f, 0f, 0f) });
        draws.Add(new WorldPropDraw { Mesh = GltfMeshLoader.CreateBoxMesh(new Vector3(570f, 0.55f, 11.2f), new Vector3(300f, 1.1f, 0.5f), new Vector4(0.70f, 0.32f, 0.15f, 1f), metallic: 0.6f, roughness: 0.32f), BoundsCenter = new Vector3(570f, 0f, 0f) });

        // Lit Coastal Rock Tunnel at (0, 0, 520..640)
        var tunnelWall = new Vector4(0.18f, 0.19f, 0.22f, 1f);
        var tunPos = new Vector3(0f, 0f, 580f);
        draws.Add(new WorldPropDraw { Mesh = GltfMeshLoader.CreateBoxMesh(new Vector3(-11f, 4f, 580f), new Vector3(2f, 8f, 120f), tunnelWall, roughness: 0.85f), BoundsCenter = tunPos });
        draws.Add(new WorldPropDraw { Mesh = GltfMeshLoader.CreateBoxMesh(new Vector3(11f, 4f, 580f), new Vector3(2f, 8f, 120f), tunnelWall, roughness: 0.85f), BoundsCenter = tunPos });
        draws.Add(new WorldPropDraw { Mesh = GltfMeshLoader.CreateBoxMesh(new Vector3(0f, 8.2f, 580f), new Vector3(24f, 1.4f, 120f), tunnelWall, roughness: 0.85f), BoundsCenter = tunPos });
        colliders.Add(new WorldCollider { Center = new Vector2(-11f, 580f), HalfExtents = new Vector2(1f, 60f) });
        colliders.Add(new WorldCollider { Center = new Vector2(11f, 580f), HalfExtents = new Vector2(1f, 60f) });

        // Tunnel ceiling LED lights
        for (var z = 530f; z <= 630f; z += 20f)
        {
            draws.Add(new WorldPropDraw
            {
                Mesh = GltfMeshLoader.CreateBoxMesh(new Vector3(0f, 7.4f, z), new Vector3(5f, 0.25f, 1.2f), new Vector4(1f, 0.85f, 0.6f, 1f), emissive: new Vector3(5.5f, 3.8f, 1.8f)),
                BoundsCenter = new Vector3(0, 7f, z),
                CastShadow = false,
            });
        }

        // Lit portal faces at both tunnel mouths
        foreach (var portalZ in new[] { 516f, 644f })
        {
            draws.Add(new WorldPropDraw { Mesh = GltfMeshLoader.CreateBoxMesh(new Vector3(-12.6f, 4.6f, portalZ), new Vector3(3.2f, 9.2f, 1.6f), new Vector4(0.24f, 0.25f, 0.28f, 1f), roughness: 0.8f), BoundsCenter = new Vector3(0, 0, portalZ) });
            draws.Add(new WorldPropDraw { Mesh = GltfMeshLoader.CreateBoxMesh(new Vector3(12.6f, 4.6f, portalZ), new Vector3(3.2f, 9.2f, 1.6f), new Vector4(0.24f, 0.25f, 0.28f, 1f), roughness: 0.8f), BoundsCenter = new Vector3(0, 0, portalZ) });
            draws.Add(new WorldPropDraw { Mesh = GltfMeshLoader.CreateBoxMesh(new Vector3(0f, 9.8f, portalZ), new Vector3(29f, 2.2f, 1.7f), new Vector4(0.20f, 0.21f, 0.24f, 1f), roughness: 0.8f), BoundsCenter = new Vector3(0, 0, portalZ) });
            draws.Add(new WorldPropDraw { Mesh = GltfMeshLoader.CreateBoxMesh(new Vector3(0f, 9.0f, portalZ + (portalZ < 580f ? 0.9f : -0.9f)), new Vector3(16f, 0.30f, 0.10f), new Vector4(1f, 0.78f, 0.35f, 1f), emissive: new Vector3(4.2f, 2.8f, 1.1f)), BoundsCenter = new Vector3(0, 8, portalZ), CastShadow = false });
        }

        BuildPalmCluster(draws, colliders, new Vector2(1050f, 1150f), 120f, 720f, 70);
        BuildSpeedTrapArch(draws, colliders, new Vector3(570f, 0f, 0f), MathF.PI * 0.5f, new Vector3(1f, 0.7f, 0.2f));
    }

    private static void BuildSeAlpineRegion(List<WorldPropDraw> draws, List<WorldCollider> colliders)
    {
        // Wide Frozen Drift Lake at (620, -620)
        var lakePos = new Vector3(620f, 0.02f, -620f);
        draws.Add(new WorldPropDraw
        {
            Mesh = GltfMeshLoader.CreateBoxMesh(
                lakePos,
                new Vector3(520f, 0.03f, 520f),
                new Vector4(0.72f, 0.86f, 0.96f, 1f),
                metallic: 0.25f,
                roughness: 0.08f,
                clearcoat: 1.0f),
            BoundsCenter = lakePos,
            AlwaysDraw = true,
            CastShadow = false,
        });

        // Snow-capped Alpine Peaks
        var rng = new Random(202);
        var rockColor = new Vector4(0.78f, 0.84f, 0.92f, 1f);
        for (var i = 0; i < 24; i++)
        {
            var x = 220f + (float)rng.NextDouble() * 900f;
            var z = -220f - (float)rng.NextDouble() * 900f;
            if (Vector2.Distance(new Vector2(x, z), new Vector2(620f, -620f)) < 290f) continue;
            var h = 35f + (float)rng.NextDouble() * 55f;
            var p = new Vector3(x, 0f, z);
            draws.Add(new WorldPropDraw { Mesh = CreateTaperedCylinderMesh(p, 36f, 3f, h, 7, rockColor, roughness: 0.88f), BoundsCenter = p });
            colliders.Add(new WorldCollider { Center = new Vector2(x, z), HalfExtents = new Vector2(30f, 30f), IsCircle = true });
        }

        BuildConiferCluster(draws, colliders, new Vector2(620f, -620f), 280f, 450f, 120, snow: true);
    }

    private static void BuildSwDesertRegion(List<WorldPropDraw> draws, List<WorldCollider> colliders)
    {
        // Natural Sandstone Rock Arch spanning X = -580, Z = 0 highway
        var mesaColor = new Vector4(0.64f, 0.34f, 0.18f, 1f);
        draws.Add(new WorldPropDraw { Mesh = CreateTaperedCylinderMesh(new Vector3(-580f, 0f, -22f), 9f, 5f, 24f, 7, mesaColor, roughness: 0.94f), BoundsCenter = new Vector3(-580f, 0f, -22f) });
        draws.Add(new WorldPropDraw { Mesh = CreateTaperedCylinderMesh(new Vector3(-580f, 0f, 22f), 9f, 5f, 24f, 7, mesaColor, roughness: 0.94f), BoundsCenter = new Vector3(-580f, 0f, 22f) });
        draws.Add(new WorldPropDraw { Mesh = GltfMeshLoader.CreateBoxMesh(new Vector3(-580f, 24f, 0f), new Vector3(11f, 6f, 52f), mesaColor, roughness: 0.94f), BoundsCenter = new Vector3(-580f, 24f, 0f) });
        colliders.Add(new WorldCollider { Center = new Vector2(-580f, -22f), HalfExtents = new Vector2(8f, 8f), IsCircle = true });
        colliders.Add(new WorldCollider { Center = new Vector2(-580f, 22f), HalfExtents = new Vector2(8f, 8f), IsCircle = true });

        // Stratified Red-Rock Mesas
        var rng = new Random(303);
        for (var i = 0; i < 24; i++)
        {
            var x = -220f - (float)rng.NextDouble() * 900f;
            var z = -220f - (float)rng.NextDouble() * 900f;
            var h = 18f + (float)rng.NextDouble() * 34f;
            var p = new Vector3(x, 0f, z);
            draws.Add(new WorldPropDraw { Mesh = CreateTaperedCylinderMesh(p, 26f, 16f, h, 8, mesaColor, roughness: 0.94f), BoundsCenter = p });
            colliders.Add(new WorldCollider { Center = new Vector2(x, z), HalfExtents = new Vector2(22f, 22f), IsCircle = true });
        }

        BuildSpeedTrapArch(draws, colliders, new Vector3(-420f, 0f, 0f), MathF.PI * 0.5f, new Vector3(1f, 0.45f, 0.1f));

        BuildPalmCluster(draws, colliders, new Vector2(-700f, -700f), 140f, 720f, 60);
    }

    private static void BuildConiferCluster(List<WorldPropDraw> draws, List<WorldCollider> colliders, Vector2 center, float minR, float maxR, int count, bool snow)
    {
        var rng = new Random(snow ? 99 : 42);
        var trunkMesh = CreateTaperedCylinderMesh(Vector3.Zero, 0.36f, 0.16f, 3.2f, 8, new Vector4(0.19f, 0.12f, 0.07f, 1f), roughness: 0.92f);
        var c1 = snow ? new Vector4(0.65f, 0.76f, 0.78f, 1f) : new Vector4(0.06f, 0.19f, 0.06f, 1f);
        var c2 = snow ? new Vector4(0.75f, 0.85f, 0.88f, 1f) : new Vector4(0.075f, 0.22f, 0.07f, 1f);
        var c3 = snow ? new Vector4(0.85f, 0.92f, 0.96f, 1f) : new Vector4(0.09f, 0.25f, 0.08f, 1f);

        var tier1 = CreateTaperedCylinderMesh(new Vector3(0, 2.2f, 0), 2.35f, 0.35f, 3.2f, 10, c1, roughness: 0.86f, materialFlags: 2);
        var tier2 = CreateTaperedCylinderMesh(new Vector3(0, 4.1f, 0), 1.75f, 0.25f, 2.8f, 10, c2, roughness: 0.85f, materialFlags: 2);
        var tier3 = CreateTaperedCylinderMesh(new Vector3(0, 5.7f, 0), 1.15f, 0.02f, 2.3f, 10, c3, roughness: 0.84f, materialFlags: 2);
        var grassMesh = CreateGrassClusterMesh(snow ? new Vector4(0.68f, 0.78f, 0.82f, 1f) : new Vector4(0.12f, 0.30f, 0.08f, 1f));

        for (var i = 0; i < count; i++)
        {
            var angle = (float)(rng.NextDouble() * Math.PI * 2.0);
            var dist = minR + (float)rng.NextDouble() * (maxR - minR);
            var x = center.X + MathF.Sin(angle) * dist;
            var z = center.Y + MathF.Cos(angle) * dist;
            if (MathF.Abs(x) < 16f || MathF.Abs(z) < 16f) continue;
            var s = 0.85f + (float)rng.NextDouble() * 0.85f;
            var world = Matrix4x4.CreateScale(s) * Matrix4x4.CreateRotationY((float)rng.NextDouble() * 6.28f) * Matrix4x4.CreateTranslation(x, 0, z);
            var bc = new Vector3(x, 0, z);
            draws.Add(new WorldPropDraw { Mesh = trunkMesh, World = world, BoundsCenter = bc });
            draws.Add(new WorldPropDraw { Mesh = tier1, World = world, BoundsCenter = bc });
            draws.Add(new WorldPropDraw { Mesh = tier2, World = world, BoundsCenter = bc });
            draws.Add(new WorldPropDraw { Mesh = tier3, World = world, BoundsCenter = bc });
            colliders.Add(new WorldCollider { Center = new Vector2(x, z), HalfExtents = new Vector2(0.55f * s, 0.55f * s), IsCircle = true });
        }

        for (var i = 0; i < 260; i++)
        {
            var angle = (float)(rng.NextDouble() * Math.PI * 2.0);
            var dist = 24f + (float)rng.NextDouble() * 140f;
            var x = center.X + MathF.Sin(angle) * dist;
            var z = center.Y + MathF.Cos(angle) * dist;
            if (MathF.Abs(x) < 14f || MathF.Abs(z) < 14f) continue;
            var bc = new Vector3(x, 0, z);
            draws.Add(new WorldPropDraw
            {
                Mesh = grassMesh,
                World = Matrix4x4.CreateRotationY((float)rng.NextDouble() * 6.28f) * Matrix4x4.CreateTranslation(x, 0, z),
                BoundsCenter = bc,
                CastShadow = false,
            });
        }
    }

    private static void AddCableSpan(List<WorldPropDraw> draws, Vector3 a, Vector3 b, int segments, float sag, Vector4 color)
    {
        Vector3 Point(float t) => Vector3.Lerp(a, b, t) - new Vector3(0f, 4f * sag * t * (1f - t), 0f);
        for (var i = 0; i < segments; i++)
        {
            var p0 = Point(i / (float)segments);
            var p1 = Point((i + 1) / (float)segments);
            draws.Add(new WorldPropDraw
            {
                Mesh = CreateCableMesh(p0, p1, 0.13f, color),
                BoundsCenter = (p0 + p1) * 0.5f,
                CastShadow = false,
            });
        }
    }

    private static DriveSubMesh CreateCableMesh(Vector3 a, Vector3 b, float radius, Vector4 color)
    {
        var axis = b - a;
        var len = axis.Length();
        if (len < 1e-3f) axis = Vector3.UnitY;
        else axis /= len;
        var reference = MathF.Abs(axis.Y) > 0.9f ? Vector3.UnitX : Vector3.UnitY;
        var side = Vector3.Normalize(Vector3.Cross(reference, axis));
        var up = Vector3.Normalize(Vector3.Cross(axis, side));

        const int seg = 6;
        var verts = new DriveVertex[(seg + 1) * 2];
        for (var i = 0; i <= seg; i++)
        {
            var ang = i / (float)seg * MathF.PI * 2f;
            var n = side * MathF.Cos(ang) + up * MathF.Sin(ang);
            verts[i * 2] = new DriveVertex { Position = a + n * radius, Normal = n, UV = new Vector2(i / (float)seg, 1f) };
            verts[i * 2 + 1] = new DriveVertex { Position = b + n * radius, Normal = n, UV = new Vector2(i / (float)seg, 0f) };
        }

        var indices = new uint[seg * 6];
        for (var i = 0; i < seg; i++)
        {
            var v = (uint)(i * 2);
            var o = i * 6;
            indices[o + 0] = v; indices[o + 1] = v + 2; indices[o + 2] = v + 3;
            indices[o + 3] = v; indices[o + 4] = v + 3; indices[o + 5] = v + 1;
        }

        return new DriveSubMesh { Vertices = verts, Indices = indices, BaseColor = color, Metallic = 0.6f, Roughness = 0.35f };
    }

    private static void BuildPalmCluster(List<WorldPropDraw> draws, List<WorldCollider> colliders, Vector2 center, float minR, float maxR, int count)
    {
        var rng = new Random(707);
        var trunk = CreatePalmTrunkMesh();
        var crown = CreatePalmCrownMesh();

        for (var i = 0; i < count; i++)
        {
            var angle = (float)(rng.NextDouble() * Math.PI * 2.0);
            var dist = minR + (float)rng.NextDouble() * (maxR - minR);
            var x = center.X + MathF.Sin(angle) * dist;
            var z = center.Y + MathF.Cos(angle) * dist;
            if (MathF.Abs(x) < 18f || MathF.Abs(z) < 18f) continue;

            var s = 0.85f + (float)rng.NextDouble() * 0.75f;
            var world = Matrix4x4.CreateScale(s) * Matrix4x4.CreateRotationY((float)rng.NextDouble() * 6.28f) * Matrix4x4.CreateTranslation(x, WorldTerrain.Height(x, z), z);
            var bounds = new Vector3(x, 0, z);
            draws.Add(new WorldPropDraw { Mesh = trunk, World = world, BoundsCenter = bounds });
            draws.Add(new WorldPropDraw { Mesh = crown, World = world, BoundsCenter = bounds });
            colliders.Add(new WorldCollider { Center = new Vector2(x, z), HalfExtents = new Vector2(0.45f * s, 0.45f * s), IsCircle = true });
        }
    }

    private static DriveSubMesh CreatePalmTrunkMesh()
    {
        const int seg = 7;
        const float height = 7f;
        var verts = new List<DriveVertex>();
        var indices = new List<uint>();

        for (var i = 0; i <= seg; i++)
        {
            var ang = i / (float)seg * MathF.PI * 2f;
            var cos = MathF.Cos(ang);
            var sin = MathF.Sin(ang);
            var n = Vector3.Normalize(new Vector3(cos, 0.12f, sin));
            verts.Add(new DriveVertex { Position = new Vector3(cos * 0.34f, 0f, sin * 0.34f), Normal = n, UV = new Vector2(i / (float)seg, 1f) });
            verts.Add(new DriveVertex { Position = new Vector3(cos * 0.17f, height, sin * 0.17f), Normal = n, UV = new Vector2(i / (float)seg, 0f) });
        }

        for (var i = 0; i < seg; i++)
        {
            var b = (uint)(i * 2);
            indices.Add(b); indices.Add(b + 2); indices.Add(b + 3);
            indices.Add(b); indices.Add(b + 3); indices.Add(b + 1);
        }

        return new DriveSubMesh
        {
            Vertices = verts.ToArray(),
            Indices = indices.ToArray(),
            BaseColor = new Vector4(0.32f, 0.22f, 0.12f, 1f),
            Roughness = 0.92f,
        };
    }

    private static DriveSubMesh CreatePalmCrownMesh()
    {
        const int blades = 7;
        var verts = new List<DriveVertex>();
        var indices = new List<uint>();
        var normal = new Vector3(0f, 1f, 0f);

        for (var b = 0; b < blades; b++)
        {
            var ang = b / (float)blades * MathF.PI * 2f + 0.35f;
            var cos = MathF.Cos(ang);
            var sin = MathF.Sin(ang);
            var root = new Vector3(0f, 6.7f, 0f);
            var mid = new Vector3(cos * 1.9f, 6.95f, sin * 1.9f);
            var tip = new Vector3(cos * 3.6f, 5.5f, sin * 3.6f);
            var side = new Vector3(-sin * 0.55f, 0f, cos * 0.55f);

            var v = (uint)verts.Count;
            verts.Add(new DriveVertex { Position = root + side, Normal = normal, UV = new Vector2(0f, 1f) });
            verts.Add(new DriveVertex { Position = mid + side * 0.6f, Normal = normal, UV = new Vector2(0.5f, 0.5f) });
            verts.Add(new DriveVertex { Position = tip, Normal = normal, UV = new Vector2(1f, 0f) });
            verts.Add(new DriveVertex { Position = root - side, Normal = normal, UV = new Vector2(0f, 1f) });
            verts.Add(new DriveVertex { Position = mid - side * 0.6f, Normal = normal, UV = new Vector2(0.5f, 0.5f) });

            indices.Add(v); indices.Add(v + 1); indices.Add(v + 2);
            indices.Add(v + 3); indices.Add(v + 2); indices.Add(v + 4);
            // Double-sided so fronds read from low chase cameras too
            indices.Add(v + 2); indices.Add(v + 1); indices.Add(v);
            indices.Add(v + 4); indices.Add(v + 2); indices.Add(v + 3);
        }

        return new DriveSubMesh
        {
            Vertices = verts.ToArray(),
            Indices = indices.ToArray(),
            BaseColor = new Vector4(0.10f, 0.30f, 0.09f, 1f),
            Roughness = 0.84f,
            MaterialFlags = 2,
        };
    }

    private static void BuildStartGantry(List<WorldPropDraw> draws, List<WorldCollider> colliders, Vector3 pos)
    {
        var pillarColor = new Vector4(0.14f, 0.16f, 0.20f, 1f);
        var leftP = pos + new Vector3(-10.5f, 0f, 0);
        var rightP = pos + new Vector3(10.5f, 0f, 0);

        draws.Add(new WorldPropDraw { Mesh = CreateTaperedCylinderMesh(leftP, 0.45f, 0.35f, 7.0f, 10, pillarColor, metallic: 0.75f, roughness: 0.28f), BoundsCenter = leftP });
        draws.Add(new WorldPropDraw { Mesh = CreateTaperedCylinderMesh(rightP, 0.45f, 0.35f, 7.0f, 10, pillarColor, metallic: 0.75f, roughness: 0.28f), BoundsCenter = rightP });
        colliders.Add(new WorldCollider { Center = new Vector2(leftP.X, leftP.Z), HalfExtents = new Vector2(0.55f, 0.55f), IsCircle = true });
        colliders.Add(new WorldCollider { Center = new Vector2(rightP.X, rightP.Z), HalfExtents = new Vector2(0.55f, 0.55f), IsCircle = true });

        draws.Add(new WorldPropDraw { Mesh = GltfMeshLoader.CreateBoxMesh(pos + new Vector3(0, 6.8f, 0), new Vector3(22.0f, 1.25f, 1.1f), new Vector4(0.07f, 0.08f, 0.11f, 1f), metallic: 0.6f, roughness: 0.35f), BoundsCenter = pos });
        draws.Add(new WorldPropDraw { Mesh = GltfMeshLoader.CreateBoxMesh(pos + new Vector3(0, 6.8f, 0.58f), new Vector3(18f, 0.25f, 0.08f), new Vector4(1f, 0.15f, 0.1f, 1f), emissive: new Vector3(3.2f, 0.25f, 0.15f)), BoundsCenter = pos, CastShadow = false });
    }

    private static void BuildSpeedTrapArch(List<WorldPropDraw> draws, List<WorldCollider> colliders, Vector3 pos, float rotY, Vector3 glow)
    {
        var m = Matrix4x4.CreateRotationY(rotY) * Matrix4x4.CreateTranslation(pos);
        draws.Add(new WorldPropDraw { Mesh = CreateTaperedCylinderMesh(new Vector3(-10.5f, 0f, 0), 0.28f, 0.22f, 6.4f, 8, new Vector4(0.18f, 0.2f, 0.24f, 1f), metallic: 0.8f, roughness: 0.25f), World = m, BoundsCenter = pos });
        draws.Add(new WorldPropDraw { Mesh = CreateTaperedCylinderMesh(new Vector3(10.5f, 0f, 0), 0.28f, 0.22f, 6.4f, 8, new Vector4(0.18f, 0.2f, 0.24f, 1f), metallic: 0.8f, roughness: 0.25f), World = m, BoundsCenter = pos });
        draws.Add(new WorldPropDraw { Mesh = GltfMeshLoader.CreateBoxMesh(new Vector3(0, 6.2f, 0), new Vector3(21.6f, 0.55f, 0.55f), new Vector4(0.1f, 0.12f, 0.15f, 1f), emissive: glow * 2.4f), World = m, BoundsCenter = pos, CastShadow = false });

        var lp = Vector3.Transform(new Vector3(-10.5f, 0f, 0), m);
        var rp = Vector3.Transform(new Vector3(10.5f, 0f, 0), m);
        colliders.Add(new WorldCollider { Center = new Vector2(lp.X, lp.Z), HalfExtents = new Vector2(0.4f, 0.4f), IsCircle = true });
        colliders.Add(new WorldCollider { Center = new Vector2(rp.X, rp.Z), HalfExtents = new Vector2(0.4f, 0.4f), IsCircle = true });
    }

    private static int BuildDynamicProps(List<WorldPropDraw> draws, List<WorldCollider> colliders)
    {
        var coneMesh = CreateTaperedCylinderMesh(Vector3.Zero, 0.24f, 0.06f, 0.68f, 10, new Vector4(0.95f, 0.34f, 0.04f, 1f), roughness: 0.45f);
        var tireStackMesh = CreateTaperedCylinderMesh(Vector3.Zero, 0.48f, 0.46f, 0.92f, 12, new Vector4(0.05f, 0.05f, 0.06f, 1f), roughness: 0.85f);

        var idx = 0;
        for (var z = 25f; z <= 145f; z += 25f)
        {
            foreach (var x in new[] { -7.5f, 7.5f })
            {
                var p = new Vector3(x, 0f, z);
                draws.Add(new WorldPropDraw { Mesh = coneMesh, World = Matrix4x4.CreateTranslation(p), BoundsCenter = p, DynamicPropIndex = idx });
                colliders.Add(new WorldCollider { Center = new Vector2(x, z), HalfExtents = new Vector2(0.35f, 0.35f), IsCircle = true, IsBreakable = true, DynamicPropIndex = idx });
                idx++;
            }
        }

        foreach (var p in new[] { new Vector2(11.5f, 55f), new Vector2(-11.5f, 55f), new Vector2(11.5f, -55f), new Vector2(-11.5f, -55f) })
        {
            draws.Add(new WorldPropDraw { Mesh = tireStackMesh, World = Matrix4x4.CreateTranslation(p.X, 0f, p.Y), BoundsCenter = new Vector3(p.X, 0, p.Y), DynamicPropIndex = idx });
            colliders.Add(new WorldCollider { Center = p, HalfExtents = new Vector2(0.55f, 0.55f), IsCircle = true, IsBreakable = true, DynamicPropIndex = idx });
            idx++;
        }

        return idx;
    }

    private static DriveSubMesh CreateTaperedCylinderMesh(
        Vector3 baseCenter,
        float radiusBottom,
        float radiusTop,
        float height,
        int segments,
        Vector4 color,
        float metallic = 0f,
        float roughness = 0.85f,
        int materialFlags = 0)
    {
        var verts = new List<DriveVertex>();
        var indices = new List<uint>();
        var slope = (radiusBottom - radiusTop) / MathF.Max(height, 0.001f);

        for (var i = 0; i <= segments; i++)
        {
            var a = i / (float)segments * MathF.PI * 2f;
            var cos = MathF.Cos(a);
            var sin = MathF.Sin(a);
            var n = Vector3.Normalize(new Vector3(cos, slope, sin));

            verts.Add(new DriveVertex { Position = baseCenter + new Vector3(cos * radiusBottom, 0f, sin * radiusBottom), Normal = n, UV = new Vector2(i / (float)segments, 1f) });
            verts.Add(new DriveVertex { Position = baseCenter + new Vector3(cos * radiusTop, height, sin * radiusTop), Normal = n, UV = new Vector2(i / (float)segments, 0f) });
        }

        for (var i = 0; i < segments; i++)
        {
            var b = (uint)(i * 2);
            indices.Add(b); indices.Add(b + 2); indices.Add(b + 3);
            indices.Add(b); indices.Add(b + 3); indices.Add(b + 1);
        }

        return new DriveSubMesh { Vertices = verts.ToArray(), Indices = indices.ToArray(), BaseColor = color, Metallic = metallic, Roughness = roughness, MaterialFlags = materialFlags };
    }

    private static DriveSubMesh CreateBeveledCurbMesh(float width, float height, float length, Vector4 color)
    {
        var hw = width * 0.5f;
        var hl = length * 0.5f;
        var verts = new[]
        {
            new DriveVertex { Position = new Vector3(-hw, 0f, -hl), Normal = Vector3.Normalize(new Vector3(-0.3f, 0.95f, 0f)), UV = new Vector2(0, 0) },
            new DriveVertex { Position = new Vector3(hw, height, -hl), Normal = Vector3.Normalize(new Vector3(-0.3f, 0.95f, 0f)), UV = new Vector2(1, 0) },
            new DriveVertex { Position = new Vector3(hw, height, hl), Normal = Vector3.Normalize(new Vector3(-0.3f, 0.95f, 0f)), UV = new Vector2(1, 1) },
            new DriveVertex { Position = new Vector3(-hw, 0f, hl), Normal = Vector3.Normalize(new Vector3(-0.3f, 0.95f, 0f)), UV = new Vector2(0, 1) },
        };
        var indices = new uint[] { 0, 1, 2, 0, 2, 3 };
        return new DriveSubMesh { Vertices = verts, Indices = indices, BaseColor = color, Roughness = 0.55f };
    }

    private static DriveSubMesh CreateGrassClusterMesh(Vector4 color)
    {
        var verts = new List<DriveVertex>();
        var indices = new List<uint>();
        for (var b = 0; b < 3; b++)
        {
            var angle = b * (MathF.PI / 3f);
            var dx = MathF.Cos(angle) * 0.28f;
            var dz = MathF.Sin(angle) * 0.28f;
            var n = Vector3.Normalize(new Vector3(-MathF.Sin(angle), 0.35f, MathF.Cos(angle)));
            var vBase = (uint)verts.Count;
            verts.Add(new DriveVertex { Position = new Vector3(-dx, 0f, -dz), Normal = n, UV = new Vector2(0, 1) });
            verts.Add(new DriveVertex { Position = new Vector3(dx, 0f, dz), Normal = n, UV = new Vector2(1, 1) });
            verts.Add(new DriveVertex { Position = new Vector3(dx * 0.15f, 0.58f, dz * 0.15f), Normal = n, UV = new Vector2(0.5f, 0) });
            indices.Add(vBase); indices.Add(vBase + 1); indices.Add(vBase + 2);
        }

        return new DriveSubMesh { Vertices = verts.ToArray(), Indices = indices.ToArray(), BaseColor = color, Roughness = 0.82f, MaterialFlags = 2 };
    }
}
