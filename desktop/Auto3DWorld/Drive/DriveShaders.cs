namespace Auto3DWorld.Drive;

/// <summary>
/// HLSL 5.0 shaders for the native DirectX 12 AAA Drive Mode pipeline:
/// 1) Nishita-inspired Rayleigh/Mie sky
/// 2) 4-cascade directional shadow map pass
/// 3) Cook-Torrance GGX PBR + Clearcoat + Wet Asphalt Reflections + Volumetric Headlights
/// 4) HDR ACES Filmic + Selective Bloom + Speed Vignette/CA post-process
/// </summary>
internal static class DriveShaders
{
    public const string CommonHeader = @"
cbuffer FrameCB : register(b0)
{
    float4x4 ViewProj;
    float4x4 InvViewProj;
    float4x4 CascadeViewProj[4];
    float4   CascadeSplits;      // xyz = split distances, w = shadowBias
    float4   CameraPos;          // xyz = pos, w = timeSec
    float4   SunDir;             // xyz = normalized dir toward sun, w = sunIntensity
    float4   SunColor;           // rgb = sun color, w = wetness (0..1)
    float4   SkyZenith;          // rgb = zenith color, w = fogDensity
    float4   SkyHorizon;         // rgb = horizon color, w = shineMode (0 or 1)
    float4   HeadlightPosL;      // xyz = left headlight world pos, w = headlightOn (0..1)
    float4   HeadlightPosR;      // xyz = right headlight world pos, w = speedNorm (0..1)
    float4   HeadlightDir;       // xyz = forward dir, w = exposure
    float4   ScreenParams;       // x = width, y = height, z = shadowSize, w = qualityPreset (0=Perf,1=High,2=Ultra)
};

cbuffer DrawCB : register(b1)
{
    float4x4 World;
    float4   BaseColor;          // rgb = albedo, a = opacity
    float4   PbrParams;          // x = metallic, y = roughness, z = clearcoat, w = flags
    float4   EmissiveColor;      // rgb = emissive, w = uvScale
};
";

    public const string SkyHlsl = CommonHeader + @"
struct VSOut
{
    float4 pos : SV_POSITION;
    float2 uv  : TEXCOORD0;
};

VSOut SkyVS(uint vid : SV_VertexID)
{
    VSOut o;
    float2 uv = float2((vid << 1) & 2, vid & 2);
    o.uv = uv;
    o.pos = float4(uv * float2(2.0, -2.0) + float2(-1.0, 1.0), 0.999999, 1.0);
    return o;
}

float hash21(float2 p)
{
    p = frac(p * float2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return frac(p.x * p.y);
}

float noise2(float2 p)
{
    float2 i = floor(p);
    float2 f = frac(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + float2(1, 0));
    float c = hash21(i + float2(0, 1));
    float d = hash21(i + float2(1, 1));
    return lerp(lerp(a, b, f.x), lerp(c, d, f.x), f.y);
}

float4 SkyPS(VSOut i) : SV_TARGET
{
    float2 ndc = float2(i.uv.x * 2.0 - 1.0, 1.0 - i.uv.y * 2.0);
    float4 worldPos = mul(float4(ndc, 1.0, 1.0), InvViewProj);
    worldPos.xyz /= max(worldPos.w, 1e-5);
    float3 dir = normalize(worldPos.xyz - CameraPos.xyz);

    float up = saturate(dir.y);
    float horizonFactor = pow(1.0 - up, 3.2);
    float3 sky = lerp(SkyZenith.rgb, SkyHorizon.rgb, horizonFactor);

    // Rayleigh-Mie solar scatter & sun disk
    float3 sunD = normalize(SunDir.xyz);
    float cosTheta = max(dot(dir, sunD), 0.0);
    float mie = pow(cosTheta, 12.0) * 0.45 + pow(cosTheta, 160.0) * 1.4;
    float sunDisk = smoothstep(0.99935, 0.99985, cosTheta) * 14.0;
    sky += SunColor.rgb * (mie + sunDisk) * SunDir.w * 0.35;

    // Subtle procedural high-altitude clouds
    if (dir.y > 0.02)
    {
        float2 cloudUv = dir.xz / (dir.y + 0.16) * 1.4 + float2(CameraPos.w * 0.008, CameraPos.w * 0.003);
        float c1 = noise2(cloudUv * 2.2);
        float c2 = noise2(cloudUv * 4.7 + 3.1);
        float cloud = saturate((c1 * 0.65 + c2 * 0.35 - 0.52) * 2.6) * smoothstep(0.02, 0.28, dir.y);
        float3 cloudCol = lerp(SkyHorizon.rgb * 0.95, SunColor.rgb * 1.15, 0.35 + 0.4 * pow(cosTheta, 3.0));
        sky = lerp(sky, cloudCol, cloud * 0.42);
    }

    // Night stars when sun is low
    if (SunDir.w < 0.8 && dir.y > 0.05)
    {
        float2 starCell = floor(dir.xz / max(dir.y, 0.1) * 180.0);
        float starRnd = hash21(starCell);
        if (starRnd > 0.9965)
        {
            float twinkle = 0.6 + 0.4 * sin(CameraPos.w * 3.0 + starRnd * 100.0);
            sky += float3(0.85, 0.92, 1.0) * twinkle * saturate(1.0 - SunDir.w) * 1.5;
        }
    }

    return float4(sky, 1.0);
}
";

    public const string ShadowHlsl = CommonHeader + @"
struct VSIn
{
    float3 pos    : POSITION;
    float3 normal : NORMAL;
    float2 uv     : TEXCOORD0;
};

struct VSOut
{
    float4 pos : SV_POSITION;
};

cbuffer ShadowCascadeCB : register(b2)
{
    float4x4 LightViewProj;
};

VSOut ShadowVS(VSIn v)
{
    VSOut o;
    float4 wp = mul(float4(v.pos, 1.0), World);
    int flags = (int)PbrParams.w;
    if ((flags & 2) != 0 && v.pos.y > 0.05)
    {
        float sway = sin(CameraPos.w * 2.7 + wp.x * 0.45 + wp.z * 0.35) * 0.14 * saturate(v.pos.y);
        wp.x += sway;
        wp.z += sway * 0.5;
    }
    o.pos = mul(wp, LightViewProj);
    return o;
}

void ShadowPS(VSOut i)
{
}
";

    public const string PbrHlsl = CommonHeader + @"
Texture2DArray<float> ShadowAtlas : register(t0);
TextureCube<float4>   EnvCubemap  : register(t1);
Texture2D<float4>     AlbedoTex   : register(t2);
SamplerComparisonState ShadowSampler : register(s0);
SamplerState           LinearClamp   : register(s1);
SamplerState           AnisoWrap     : register(s2);

struct VSIn
{
    float3 pos    : POSITION;
    float3 normal : NORMAL;
    float2 uv     : TEXCOORD0;
};

struct VSOut
{
    float4 pos      : SV_POSITION;
    float3 worldPos : TEXCOORD0;
    float3 normal   : TEXCOORD1;
    float2 uv       : TEXCOORD2;
    float  viewDist : TEXCOORD3;
};

VSOut PbrVS(VSIn v)
{
    VSOut o;
    float4 wp = mul(float4(v.pos, 1.0), World);
    int flags = (int)PbrParams.w;

    // Flag 2 = Wind-animated grass/foliage
    if ((flags & 2) != 0 && v.pos.y > 0.03)
    {
        float gust = sin(CameraPos.w * 2.8 + wp.x * 0.45 + wp.z * 0.35)
                   + 0.45 * cos(CameraPos.w * 4.3 + wp.x * 1.1);
        float bend = gust * 0.12 * saturate(v.pos.y);
        wp.x += bend;
        wp.z += bend * 0.6;
    }

    // Flag 4 = Gerstner ocean waves
    if ((flags & 4) != 0)
    {
        float t = CameraPos.w;
        float w1 = sin(wp.x * 0.18 + t * 1.6) * 0.35;
        float w2 = cos(wp.z * 0.22 - t * 1.3 + wp.x * 0.08) * 0.28;
        wp.y += w1 + w2;
    }

    o.worldPos = wp.xyz;
    o.normal = normalize(mul(v.normal, (float3x3)World));
    o.uv = v.uv * EmissiveColor.w;
    o.viewDist = length(wp.xyz - CameraPos.xyz);
    o.pos = mul(wp, ViewProj);
    return o;
}

static const float PI = 3.14159265;

float hash12(float2 p)
{
    float3 p3 = frac(float3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return frac((p3.x + p3.y) * p3.z);
}

float valueNoise(float2 p)
{
    float2 i = floor(p);
    float2 f = frac(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash12(i);
    float b = hash12(i + float2(1, 0));
    float c = hash12(i + float2(0, 1));
    float d = hash12(i + float2(1, 1));
    return lerp(lerp(a, b, f.x), lerp(c, d, f.x), f.y);
}

float DistributionGGX(float NdotH, float roughness)
{
    float a = roughness * roughness;
    float a2 = a * a;
    float denom = (NdotH * NdotH) * (a2 - 1.0) + 1.0;
    return a2 / max(PI * denom * denom, 1e-5);
}

float GeometrySchlickGGX(float NdotV, float roughness)
{
    float r = roughness + 1.0;
    float k = (r * r) / 8.0;
    return NdotV / max(NdotV * (1.0 - k) + k, 1e-5);
}

float GeometrySmith(float NdotV, float NdotL, float roughness)
{
    return GeometrySchlickGGX(NdotV, roughness) * GeometrySchlickGGX(NdotL, roughness);
}

float3 FresnelSchlick(float cosTheta, float3 F0)
{
    return F0 + (1.0 - F0) * pow(saturate(1.0 - cosTheta), 5.0);
}

float SampleShadow(float3 worldPos, float3 normal, float viewDist)
{
    int cascade = 3;
    if (viewDist < CascadeSplits.x) cascade = 0;
    else if (viewDist < CascadeSplits.y) cascade = 1;
    else if (viewDist < CascadeSplits.z) cascade = 2;

    float4 sc = mul(float4(worldPos + normal * CascadeSplits.w * (1.0 + cascade * 0.8), 1.0), CascadeViewProj[cascade]);
    sc.xyz /= max(sc.w, 1e-5);
    float2 uv = float2(sc.x * 0.5 + 0.5, 0.5 - sc.y * 0.5);

    if (uv.x <= 0.001 || uv.x >= 0.999 || uv.y <= 0.001 || uv.y >= 0.999 || sc.z <= 0.0 || sc.z >= 1.0)
        return 1.0;

    float texel = 1.0 / max(ScreenParams.z, 512.0);
    float sum = 0.0;
    int radius = (ScreenParams.w >= 1.5) ? 2 : 1; // 5x5 on Ultra, 3x3 on High/Perf
    float count = 0.0;

    [unroll]
    for (int y = -2; y <= 2; y++)
    {
        [unroll]
        for (int x = -2; x <= 2; x++)
        {
            if (abs(x) <= radius && abs(y) <= radius)
            {
                sum += ShadowAtlas.SampleCmpLevelZero(ShadowSampler, float3(uv + float2(x, y) * texel, (float)cascade), sc.z);
                count += 1.0;
            }
        }
    }
    return sum / max(count, 1.0);
}

float3 EvalHeadlight(float3 lightPos, float3 lightDir, float3 worldPos, float3 N, float3 V, float3 albedo, float roughness)
{
    float3 toFrag = worldPos - lightPos;
    float dist = length(toFrag);
    if (dist > 85.0 || dist < 0.1) return 0.0;
    float3 L = -toFrag / dist;
    float spotCos = dot(-L, normalize(lightDir));
    float spot = smoothstep(0.84, 0.965, spotCos);
    float atten = 1.0 / (1.0 + 0.025 * dist + 0.0035 * dist * dist);
    float NdotL = max(dot(N, L), 0.0);
    float3 H = normalize(V + L);
    float spec = pow(max(dot(N, H), 0.0), lerp(16.0, 96.0, 1.0 - roughness)) * 0.6;
    return float3(1.0, 0.96, 0.88) * (albedo * NdotL + spec) * spot * atten * 6.5;
}

float4 PbrPS(VSOut i) : SV_TARGET
{
    float3 N = normalize(i.normal + float3(0.0, 1e-5, 0.0));
    float3 V = normalize(CameraPos.xyz - i.worldPos + float3(0.0, 1e-5, 0.0));
    float4 texSample = AlbedoTex.Sample(AnisoWrap, i.uv);
    float3 albedo = BaseColor.rgb * pow(max(saturate(texSample.rgb), 1e-4), 2.2);
    float alpha = BaseColor.a * texSample.a;
    float metallic = saturate(PbrParams.x);
    float roughness = clamp(PbrParams.y, 0.04, 0.98);
    float clearcoat = saturate(PbrParams.z);
    int flags = (int)PbrParams.w;
    float3 emissive = EmissiveColor.rgb;

    // Flag 1 = Dark grained asphalt road with tire racing grooves, normal micro-detail & wet puddles
    float puddleMask = 0.0;
    if ((flags & 1) != 0)
    {
        float2 roadUv = i.worldPos.xz * 0.22;
        float4 roadTex = AlbedoTex.Sample(AnisoWrap, roadUv);
        albedo = BaseColor.rgb * pow(max(saturate(roadTex.rgb), 1e-4), 2.2);

        float microA = valueNoise(i.worldPos.xz * 6.5) - 0.5;
        float microB = valueNoise(i.worldPos.xz * 19.0) - 0.5;
        N = normalize(N + float3(microA * 0.08 + microB * 0.04, 0.0, microB * 0.08 - microA * 0.04));

        // Subtle dark rubber racing grooves near lane centers
        float groove = exp(-pow(abs(abs(i.worldPos.x) - 2.6) * 0.9, 2.0)) * 0.18;
        albedo *= (1.0 - groove);

        float wetness = SunColor.w;
        if (wetness > 0.01)
        {
            float puddleNoise = valueNoise(i.worldPos.xz * 0.11 + 4.2);
            puddleMask = smoothstep(0.46 - wetness * 0.28, 0.72, puddleNoise) * wetness;
            roughness = lerp(roughness, 0.04, puddleMask);
            albedo *= lerp(1.0, 0.55, puddleMask);
        }
    }

    // Flag 8 = Rich grass/terrain ground with multi-scale organic variation
    if ((flags & 8) != 0)
    {
        float4 terrainTex = AlbedoTex.Sample(AnisoWrap, i.worldPos.xz * 0.12);
        float g1 = valueNoise(i.worldPos.xz * 0.05);
        float slope = saturate(1.0 - N.y);

        float tx = smoothstep(-700.0, 700.0, i.worldPos.x + (1100.0 * sin(i.worldPos.x * 0.00021 + 1.3) * cos(i.worldPos.z * 0.00017 - 0.7) + 420.0 * sin(i.worldPos.z * 0.00053 + 2.1)));
        float tz = 1.0 - smoothstep(-700.0, 700.0, i.worldPos.z + (1100.0 * cos(i.worldPos.x * 0.00018 - 0.9) * sin(i.worldPos.z * 0.00023 + 1.7) + 420.0 * cos(i.worldPos.x * 0.00061 - 2.3)));
        float ne = tx * (1.0 - tz);
        float se = tx * tz;
        float sw = (1.0 - tx) * tz;
        float nw = (1.0 - tx) * (1.0 - tz);

        float3 baseBiome = float3(0.10, 0.24, 0.10) * nw
                         + float3(0.20, 0.30, 0.14) * ne
                         + float3(0.34, 0.38, 0.43) * se
                         + float3(0.50, 0.25, 0.11) * sw;
        // Keep the festival/GP core lush green instead of a 4-way muddy blend
        float core = 1.0 - smoothstep(700.0, 1500.0, length(i.worldPos.xz));
        baseBiome = lerp(baseBiome, float3(0.10, 0.25, 0.09), core);
        float3 terr = baseBiome;
        terr = lerp(terr, float3(0.30, 0.30, 0.32), smoothstep(0.30, 0.62, slope) * 0.85);
        terr = lerp(terr, float3(0.72, 0.60, 0.40), sw * smoothstep(0.18, 0.40, valueNoise(i.worldPos.xz * 0.013)) * 0.40);

        float snowMask = se * smoothstep(235.0, 345.0, i.worldPos.y) * (1.0 - smoothstep(0.55, 0.85, slope));
        terr = lerp(terr, float3(0.92, 0.95, 1.0), snowMask);
        terr = lerp(terr, float3(0.34, 0.38, 0.44), se * smoothstep(0.35, 0.75, slope) * (1.0 - snowMask) * 0.9);

        // NE shoreline sand strip
        float coast = 1.0 - smoothstep(0.0, 130.0, abs(i.worldPos.x - (820.0 + 110.0 * sin(i.worldPos.z * 0.0016) + 60.0 * sin(i.worldPos.z * 0.0037 + 1.2))));
        terr = lerp(terr, float3(0.76, 0.66, 0.46), ne * coast * 0.8);

        albedo = terr * pow(max(saturate(terrainTex.rgb), 1e-4), 2.2) * (0.72 + 0.35 * g1);
    }

    // Flag 4 = Ocean water Fresnel & sparkle
    if ((flags & 4) != 0)
    {
        float n1 = valueNoise(i.worldPos.xz * 0.35 + CameraPos.w * 0.4);
        float n2 = valueNoise(i.worldPos.xz * 0.9 - CameraPos.w * 0.6);
        N = normalize(N + float3((n1 - 0.5) * 0.22, 0.0, (n2 - 0.5) * 0.22));
        roughness = 0.07;
        metallic = 0.15;
    }

    // Direct sun lighting (Cook-Torrance GGX)
    float3 L = normalize(SunDir.xyz);
    float3 H = normalize(V + L);
    float NdotL = max(dot(N, L), 0.0);
    float NdotV = max(dot(N, V), 1e-4);
    float NdotH = max(dot(N, H), 0.0);
    float HdotV = max(dot(H, V), 0.0);

    float3 F0 = lerp(float3(0.04, 0.04, 0.04), albedo, metallic);
    float NDF = DistributionGGX(NdotH, roughness);
    float G = GeometrySmith(NdotV, NdotL, roughness);
    float3 F = FresnelSchlick(HdotV, F0);
    float3 spec = (NDF * G * F) / max(4.0 * NdotV * NdotL, 1e-4);
    if ((flags & 1) != 0) spec *= 0.35; // rough aggregate asphalt, not wet gloss
    float3 kD = (1.0 - F) * (1.0 - metallic);
    float shadow = SampleShadow(i.worldPos, N, i.viewDist);
    float3 Lo = (kD * albedo / PI + spec) * SunColor.rgb * SunDir.w * NdotL * shadow;

    // Clearcoat lobe (honors Shine / Unshine mode)
    float effectiveClearcoat = clearcoat * SkyHorizon.w;
    if (effectiveClearcoat > 0.01)
    {
        float ccNDF = DistributionGGX(NdotH, 0.045);
        float ccF = FresnelSchlick(HdotV, float3(0.04, 0.04, 0.04)).x;
        Lo += ccNDF * ccF * effectiveClearcoat * SunColor.rgb * SunDir.w * NdotL * shadow * 0.7;
    }

    // HDR Sky Cubemap IBL (SampleLevel by roughness mip)
    float3 R = reflect(-V, N);
    float3 envSpec = EnvCubemap.SampleLevel(LinearClamp, R, roughness * 4.5).rgb;
    float3 envDiff = EnvCubemap.SampleLevel(LinearClamp, N, 4.5).rgb;
    float3 Fenv = FresnelSchlick(NdotV, F0);
    float3 ambient = (1.0 - Fenv) * (1.0 - metallic) * albedo * envDiff * (0.28 + 0.22 * shadow);
    float envOcc = saturate(1.0 - roughness * 0.90);
    ambient += Fenv * envSpec * (0.45 + 0.55 * shadow) * envOcc;

    // Warm hemisphere bounce: sky #87CEEB over ground #3B332B, intensity 1.1
    float hemiT = saturate(N.y * 0.5 + 0.5);
    float3 hemi = lerp(float3(0.231, 0.200, 0.169), float3(0.529, 0.808, 0.922), hemiT) * 1.1;
    ambient += hemi * albedo * (0.35 + 0.20 * shadow);

    // Clearcoat & wet-asphalt cubemap reflection boost
    float fresnel = pow(1.0 - NdotV, 4.0);
    if (effectiveClearcoat > 0.01)
    {
        float3 ccEnv = EnvCubemap.SampleLevel(LinearClamp, R, 0.15).rgb;
        ambient += fresnel * ccEnv * effectiveClearcoat * 0.85;
    }
    if (puddleMask > 0.01)
    {
        float3 wetRefl = EnvCubemap.SampleLevel(LinearClamp, R, 0.25).rgb;
        float neonStreak = pow(saturate(dot(normalize(float3(R.x, 0.0, R.z)), normalize(float3(0.4, 0.0, 0.9)))), 8.0);
        wetRefl += float3(0.15, 0.55, 0.95) * neonStreak * (1.0 - saturate(SunDir.w));
        ambient = lerp(ambient, wetRefl, puddleMask * (0.35 + 0.60 * fresnel));
    }

    // Dual volumetric-style headlight beams on road & world
    if (HeadlightPosL.w > 0.01)
    {
        Lo += EvalHeadlight(HeadlightPosL.xyz, HeadlightDir.xyz, i.worldPos, N, V, albedo, roughness) * HeadlightPosL.w;
        Lo += EvalHeadlight(HeadlightPosR.xyz, HeadlightDir.xyz, i.worldPos, N, V, albedo, roughness) * HeadlightPosL.w;
    }

    float3 color = ambient + Lo + emissive;

    // Soft under-car contact occlusion
    if (i.worldPos.y < 1.4)
    {
        float3 fwd = normalize(HeadlightDir.xyz + float3(0.0, 0.0, 1e-5));
        float3 carCenter = HeadlightPosL.xyz + (HeadlightPosR.xyz - HeadlightPosL.xyz) * 0.5 - fwd * 2.15;
        float cd = distance(i.worldPos.xz, carCenter.xz);
        color *= lerp(0.48, 1.0, smoothstep(0.25, 2.7, cd));
    }

    // 70% reduced exponential height fog so distant terrain stays crisp
    float fogDist = max(i.viewDist - 35.0, 0.0);
    float heightAtten = exp(-max(i.worldPos.y, 0.0) * 0.04);
    float fogFactor = 1.0 - exp(-fogDist * (SkyZenith.w * 0.075) * heightAtten);
    fogFactor = saturate(fogFactor) * 0.72;
    color = lerp(color, SkyHorizon.rgb, fogFactor);

    return float4(color, alpha);
}
";

    public const string PostHlsl = CommonHeader + @"
Texture2D<float4> HdrColor : register(t0);
SamplerState LinearClamp : register(s1);

struct VSOut
{
    float4 pos : SV_POSITION;
    float2 uv  : TEXCOORD0;
};

VSOut PostVS(uint vid : SV_VertexID)
{
    VSOut o;
    float2 uv = float2((vid << 1) & 2, vid & 2);
    o.uv = uv;
    o.pos = float4(uv * float2(2.0, -2.0) + float2(-1.0, 1.0), 0.0, 1.0);
    return o;
}

float3 ACESFilm(float3 x)
{
    float a = 2.51;
    float b = 0.03;
    float c = 2.43;
    float d = 0.59;
    float e = 0.14;
    return saturate((x * (a * x + b)) / (x * (c * x + d) + e));
}

float4 PostPS(VSOut i) : SV_TARGET
{
    float2 texel = 1.0 / max(ScreenParams.xy, float2(1.0, 1.0));
    float2 centered = i.uv - 0.5;
    float distCenter = length(centered);

    // Subtle speed-based chromatic aberration
    float caAmount = HeadlightPosR.w * 0.0028 * distCenter;
    float2 caOffset = centered * caAmount;
    float3 hdr;
    hdr.r = HdrColor.Sample(LinearClamp, i.uv + caOffset).r;
    hdr.g = HdrColor.Sample(LinearClamp, i.uv).g;
    hdr.b = HdrColor.Sample(LinearClamp, i.uv - caOffset).b;

    // Selective HDR bloom (samples bright emissives & specular peaks > 1.0)
    float3 bloom = 0.0;
    [unroll]
    for (int y = -1; y <= 1; y++)
    {
        [unroll]
        for (int x = -1; x <= 1; x++)
        {
            float3 s = HdrColor.Sample(LinearClamp, i.uv + float2(x, y) * texel * 3.5).rgb;
            float lum = dot(s, float3(0.2126, 0.7152, 0.0722));
            bloom += s * max(lum - 1.05, 0.0) / max(lum, 1e-4);
        }
    }
    bloom /= 9.0;
    float shineBloom = lerp(0.18, 0.42, SkyHorizon.w);
    hdr += bloom * shineBloom;

    // Exposure + ACES Filmic tonemap
    hdr *= max(HeadlightDir.w, 0.25);
    float3 mapped = ACESFilm(hdr);

    // Subtle Forza-style speed vignette
    float vig = smoothstep(0.95, 0.35, distCenter * (1.0 + HeadlightPosR.w * 0.25));
    mapped *= lerp(0.78, 1.0, vig);

    // Linear to sRGB
    float3 srgb = pow(max(saturate(mapped), 1e-4), 1.0 / 2.2);
    return float4(srgb, 1.0);
}
";
}
