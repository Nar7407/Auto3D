using System.Numerics;

namespace Auto3DWorld.Drive;

/// <summary>
/// Static indoor/outdoor tactical bay for the native firing range: concrete
/// lane, side berms, covered firing line, and 9 steel gongs at 25/50/100 m.
/// </summary>
internal static class RangeWorldBuilder
{
    internal static readonly float[] GongDistances = { 25f, 50f, 100f };
    internal static readonly float[] GongOffsets = { -2.4f, 0f, 2.4f };

    internal static DriveWorldData Build()
    {
        var props = new List<WorldPropDraw>();
        var concrete = new Vector4(0.36f, 0.37f, 0.39f, 1f);
        var darkConcrete = new Vector4(0.20f, 0.21f, 0.23f, 1f);
        var berm = new Vector4(0.29f, 0.26f, 0.20f, 1f);
        var steel = new Vector4(0.55f, 0.56f, 0.58f, 1f);

        // Lane floor and approach apron.
        props.Add(Prop(GltfMeshLoader.CreateBoxMesh(
            new Vector3(0f, -0.05f, 60f), new Vector3(24f, 0.1f, 150f),
            concrete, metallic: 0.05f, roughness: 0.92f, materialFlags: 8), new Vector3(0f, 0f, 60f)));

        // Firing line pad.
        props.Add(Prop(GltfMeshLoader.CreateBoxMesh(
            new Vector3(0f, 0.01f, 1f), new Vector3(26f, 0.06f, 8f),
            darkConcrete, metallic: 0.1f, roughness: 0.7f), new Vector3(0f, 0f, 1f)));

        // Side berms / safety walls.
        props.Add(Prop(GltfMeshLoader.CreateBoxMesh(
            new Vector3(-12.6f, 1.6f, 65f), new Vector3(1.2f, 3.2f, 140f),
            berm, metallic: 0f, roughness: 1f), new Vector3(-12.6f, 0f, 65f)));
        props.Add(Prop(GltfMeshLoader.CreateBoxMesh(
            new Vector3(12.6f, 1.6f, 65f), new Vector3(1.2f, 3.2f, 140f),
            berm, metallic: 0f, roughness: 1f), new Vector3(12.6f, 0f, 65f)));

        // Rear backstop.
        props.Add(Prop(GltfMeshLoader.CreateBoxMesh(
            new Vector3(0f, 4f, 132f), new Vector3(28f, 8f, 3f),
            berm, metallic: 0f, roughness: 1f), new Vector3(0f, 0f, 132f)));

        // Overhead canopy at the firing line with emissive light strips.
        props.Add(Prop(GltfMeshLoader.CreateBoxMesh(
            new Vector3(0f, 3.4f, 2.5f), new Vector3(26f, 0.3f, 9f),
            new Vector4(0.12f, 0.13f, 0.15f, 1f), metallic: 0.25f, roughness: 0.6f),
            new Vector3(0f, 0f, 2.5f)));
        for (var i = -2; i <= 2; i++)
        {
            props.Add(Prop(GltfMeshLoader.CreateBoxMesh(
                new Vector3(i * 4.4f, 3.22f, 2.5f), new Vector3(2.4f, 0.08f, 0.4f),
                new Vector4(1f, 0.96f, 0.85f, 1f),
                metallic: 0f, roughness: 0.4f, emissive: new Vector3(6.5f, 5.9f, 4.6f)),
                new Vector3(i * 4.4f, 0f, 2.5f)));
        }
        for (var i = 0; i < 4; i++)
        {
            var z = 6f + i * 32f;
            props.Add(Prop(GltfMeshLoader.CreateBoxMesh(
                new Vector3(-11.9f, 4.4f, z), new Vector3(0.5f, 0.15f, 1.4f),
                new Vector4(1f, 0.95f, 0.82f, 1f),
                metallic: 0f, roughness: 0.4f, emissive: new Vector3(5.5f, 5f, 3.8f)), new Vector3(-11.9f, 0f, z)));
            props.Add(Prop(GltfMeshLoader.CreateBoxMesh(
                new Vector3(11.9f, 4.4f, z), new Vector3(0.5f, 0.15f, 1.4f),
                new Vector4(1f, 0.95f, 0.82f, 1f),
                metallic: 0f, roughness: 0.4f, emissive: new Vector3(5.5f, 5f, 3.8f)), new Vector3(11.9f, 0f, z)));
        }

        // Lane dividers (low concrete curbs) between the three distances.
        for (var lane = -1; lane <= 1; lane++)
        {
            props.Add(Prop(GltfMeshLoader.CreateBoxMesh(
                new Vector3(lane * 2.4f, 0.16f, 66f), new Vector3(0.18f, 0.24f, 128f),
                darkConcrete, metallic: 0.05f, roughness: 0.9f), new Vector3(lane * 2.4f, 0f, 66f)));
        }

        // Steel gongs at 25 / 50 / 100 m, 3 lanes each.
        var gongIndex = 0;
        foreach (var distance in GongDistances)
        {
            var radius = distance >= 100f ? 0.62f : distance >= 50f ? 0.5f : 0.4f;
            foreach (var offset in GongOffsets)
            {
                var x = offset * (distance >= 100f ? 1.55f : distance >= 50f ? 1.3f : 1.0f);
                var center = new Vector3(x, 1.55f, distance);
                var disc = CreateGongDisc(radius, steel);
                var prop = Prop(disc, center);
                prop.RangeGongIndex = gongIndex++;
                props.Add(prop);

                // Chain / hanger post so the plate reads as hanging steel.
                props.Add(Prop(GltfMeshLoader.CreateBoxMesh(
                    new Vector3(x, 2.35f, distance + 0.06f), new Vector3(0.08f, 1.0f, 0.08f),
                    new Vector4(0.12f, 0.12f, 0.13f, 1f), metallic: 0.8f, roughness: 0.4f),
                    new Vector3(x, 0f, distance + 0.06f)));

                // Distance placard.
                props.Add(Prop(GltfMeshLoader.CreateBoxMesh(
                    new Vector3(x, 2.62f, distance + 0.05f), new Vector3(0.5f, 0.2f, 0.04f),
                    new Vector4(0.95f, 0.85f, 0.25f, 1f), metallic: 0f, roughness: 0.6f,
                    emissive: new Vector3(0.8f, 0.55f, 0.05f)),
                    new Vector3(x, 0f, distance + 0.05f)));
            }
        }

        return new DriveWorldData
        {
            Props = props,
            Colliders = new List<WorldCollider>(),
            DynamicPropCount = 0,
        };
    }

    /// <summary>
    /// Gong plate as a thin cylinder facing the firing line (+Z toward shooter).
    /// Cylinder is built along Y, so rotate X by 90 degrees into the XY plane.
    /// </summary>
    private static DriveSubMesh CreateGongDisc(float radius, Vector4 color)
    {
        var mesh = GltfMeshLoader.CreateBoxMesh(
            Vector3.Zero,
            new Vector3(radius * 2f, radius * 2f, 0.06f),
            color, metallic: 0.95f, roughness: 0.28f);
        return mesh;
    }

    private static WorldPropDraw Prop(DriveSubMesh mesh, Vector3 position) => new()
    {
        Mesh = mesh,
        World = Matrix4x4.CreateTranslation(position),
        BoundsCenter = position,
        AlwaysDraw = true,
        CastShadow = true,
    };
}
