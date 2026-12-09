using System.Numerics;

namespace Auto3DWorld.Drive;

internal readonly record struct NativeTelemetrySnapshot(
    float SpeedKmh,
    float SpeedMph,
    string Gear,
    float RpmNorm,
    string RpmText,
    string SurfaceStatus,
    float SuspensionMm,
    bool IsSliding,
    float X,
    float Z,
    float HeadingRad,
    float PitchRad,
    float RollRad,
    float SteerAngleRad,
    float WheelSpinRad,
    float LateralG,
    float LongitudinalG,
    float DriftAngleDeg,
    bool TractionControlActive,
    bool LaunchControlActive,
    float LaunchRpm,
    string DriveMode,
    string Environment,
    string Weather,
    string CameraMode,
    int DriftScore,
    int ActiveDriftPoints,
    bool InDriftZone,
    string? SpeedTrapGate,
    float SpeedTrapKmh,
    bool SpeedTrapIsRecord,
    float SpeedTrapRecordKmh,
    float DownforceKg,
    float RumbleLeft,
    float RumbleRight,
    int CollidersInCurrentCells,
    int CollisionEventsThisFrame,
    bool VehicleColliding,
    string RegionName
);

internal readonly record struct SpeedTrapGate(string Name, Vector2 Pos, float Radius);
internal readonly record struct DriftZoneDef(string Name, Vector2 Pos, float Radius);

/// <summary>
/// Fixed 240 Hz Pacejka Magic Formula vehicle dynamics engine with
/// longitudinal/lateral weight transfer, 6-speed gearbox, Launch Control,
/// Comfort/Sport/Track modes, Speed Traps, Drift Zones, and XInput rumble output.
/// </summary>
internal sealed class DrivePhysics
{
    private const float FixedDt = 1f / 240f;
    private static readonly float[] GearRatios = { -3.1f, 0f, 3.62f, 2.38f, 1.72f, 1.31f, 1.02f, 0.82f }; // 0=R, 1=N, 2..7 = 1..6

    private double _accumulator;
    private Vector2 _pos = new(0f, -20f);
    private float _heading; // radians, 0 = +Z
    private Vector2 _vel;   // world XZ velocity (m/s)
    private float _yawRate;
    private float _steerAngle;
    private float _wheelSpin;
    private int _gearIndex = 2; // 1st gear
    private float _rpm = 950f;
    private float _pitchRad;
    private float _rollRad;
    private float _suspensionMm;
    private float _lateralG;
    private float _longitudinalG;
    private float _driftAngleDeg;
    private bool _isSliding;
    private bool _tcActive;
    private bool _launchActive;
    private float _shiftPulse;
    private float _impactRumble;
    private float _prevGearUp;
    private float _prevGearDown;
    private int _driftScore;
    private int _activeDriftPoints;
    private bool _inDriftZone;
    private string? _lastTrapGate;
    private float _lastTrapKmh;
    private bool _lastTrapRecord;
    private double _trapBannerUntil;
    private float _bestTrapKmh;
    private float _elapsedSec;

    private string _environment = "race_circuit";
    private string _weather = "clear_noon";
    private string _driveMode = "sport";
    private string _cameraMode = "chase";

    private static readonly SpeedTrapGate[] SpeedTraps =
    {
        new("MAIN STRAIGHT", new Vector2(0f, 95f), 14f),
        new("BACK CHICANE", new Vector2(120f, -35f), 14f),
        new("APEX EXIT", new Vector2(-110f, 25f), 14f),
    };

    private static readonly DriftZoneDef[] DriftZones =
    {
        new("SOUTH HAIRPIN", new Vector2(58f, -110f), 42f),
        new("NORTH SWEEPER", new Vector2(-65f, 125f), 42f),
    };

    private const float SpatialCellSize = 16f;
    private List<WorldCollider> _colliders = new();
    private readonly Dictionary<(int, int), List<int>> _spatialHash = new();
    private DynamicPropState[] _dynamicProps = Array.Empty<DynamicPropState>();
    private readonly HashSet<int> _collidingIndices = new();
    private bool _vehicleColliding;
    private int _collisionEventsThisFrame;
    private int _collidersInCurrentCells;

    internal struct DynamicPropState
    {
        public Vector3 Offset;
        public Vector3 Velocity;
        public float SpinX;
        public float SpinZ;
        public bool Knocked;
    }

    public Action<Vector3, float>? OnSkidMark;
    public Action<Vector3>? OnImpactSparks;
    public ReadOnlySpan<DynamicPropState> DynamicProps => _dynamicProps;
    public IReadOnlyList<WorldCollider> Colliders => _colliders;
    public IReadOnlySet<int> CollidingIndices => _collidingIndices;

    public void SetWorldColliders(List<WorldCollider> colliders, int dynamicPropCount)
    {
        _colliders = colliders;
        _dynamicProps = new DynamicPropState[dynamicPropCount];
        RebuildSpatialHash();
    }

    private void RebuildSpatialHash()
    {
        _spatialHash.Clear();
        for (var i = 0; i < _colliders.Count; i++)
        {
            var col = _colliders[i];
            var reach = col.IsCircle
                ? col.HalfExtents.X
                : MathF.Sqrt(col.HalfExtents.X * col.HalfExtents.X + col.HalfExtents.Y * col.HalfExtents.Y);
            var minCx = (int)MathF.Floor((col.Center.X - reach) / SpatialCellSize);
            var maxCx = (int)MathF.Floor((col.Center.X + reach) / SpatialCellSize);
            var minCz = (int)MathF.Floor((col.Center.Y - reach) / SpatialCellSize);
            var maxCz = (int)MathF.Floor((col.Center.Y + reach) / SpatialCellSize);
            for (var cx = minCx; cx <= maxCx; cx++)
            {
                for (var cz = minCz; cz <= maxCz; cz++)
                {
                    if (!_spatialHash.TryGetValue((cx, cz), out var list))
                    {
                        list = new List<int>();
                        _spatialHash[(cx, cz)] = list;
                    }
                    list.Add(i);
                }
            }
        }
    }

    public Vector2 Position => _pos;
    public float Heading => _heading;
    public float Pitch => _pitchRad;
    public float Roll => _rollRad;
    public float SteerAngle => _steerAngle;

    public void SetEnvironment(string environment, string weather)
    {
        if (!string.IsNullOrWhiteSpace(environment)) _environment = environment;
        if (!string.IsNullOrWhiteSpace(weather)) _weather = weather;
    }

    public void SetDriveMode(string mode)
    {
        if (mode is "comfort" or "sport" or "track")
        {
            _driveMode = mode;
        }
    }

    public void CycleDriveMode()
    {
        _driveMode = _driveMode switch
        {
            "comfort" => "sport",
            "sport" => "track",
            _ => "comfort",
        };
    }

    public void CycleCameraMode()
    {
        _cameraMode = _cameraMode switch
        {
            "chase" => "hood",
            "hood" => "orbit",
            "orbit" => "wheel",
            _ => "chase",
        };
    }

    public void Reset()
    {
        _pos = new Vector2(0f, -20f);
        _heading = 0f;
        _vel = Vector2.Zero;
        _yawRate = 0f;
        _steerAngle = 0f;
        _gearIndex = 2;
        _rpm = 950f;
        _pitchRad = 0f;
        _rollRad = 0f;
        _activeDriftPoints = 0;
        _launchActive = false;
    }

    public void TeleportTo(Vector2 pos, float headingRad)
    {
        _pos = new Vector2(
            Math.Clamp(pos.X, -RegionGraph.WorldHalfSize + 50f, RegionGraph.WorldHalfSize - 50f),
            Math.Clamp(pos.Y, -RegionGraph.WorldHalfSize + 50f, RegionGraph.WorldHalfSize - 50f));
        _heading = headingRad;
        _vel = Vector2.Zero;
        _yawRate = 0f;
        _pitchRad = 0f;
        _rollRad = 0f;
        _activeDriftPoints = 0;
    }

    public void Step(double frameDt, DriveInput input)
    {
        _collidingIndices.Clear();
        _vehicleColliding = false;
        _collisionEventsThisFrame = 0;
        var clampedDt = Math.Clamp(frameDt, 0.0, 0.05);
        _accumulator += clampedDt;

        while (_accumulator >= FixedDt)
        {
            StepFixed(FixedDt, input);
            _accumulator -= FixedDt;
        }
    }

    private void StepFixed(float dt, DriveInput input)
    {
        _elapsedSec += dt;
        _shiftPulse = MathF.Max(0f, _shiftPulse - dt * 4.5f);
        _impactRumble = MathF.Max(0f, _impactRumble - dt * 4.0f);

        var throttle = (float)Math.Clamp(input.Throttle, 0.0, 1.0);
        var brake = (float)Math.Clamp(input.Brake, 0.0, 1.0);
        var steerInput = (float)Math.Clamp(input.Steer, -1.0, 1.0);
        var handbrake = input.Handbrake;

        // Manual gear edge trigger
        var gearUpEdge = input.GearUp && _prevGearUp < 0.5f;
        var gearDownEdge = input.GearDown && _prevGearDown < 0.5f;
        _prevGearUp = input.GearUp ? 1f : 0f;
        _prevGearDown = input.GearDown ? 1f : 0f;

        if (gearUpEdge && _gearIndex < GearRatios.Length - 1)
        {
            _gearIndex++;
            _shiftPulse = 0.85f;
        }
        else if (gearDownEdge && _gearIndex > 0)
        {
            _gearIndex--;
            _shiftPulse = 0.65f;
        }

        // Local chassis basis (Forward = (sin(h), cos(h)), Right = (cos(h), -sin(h)))
        var sinH = MathF.Sin(_heading);
        var cosH = MathF.Cos(_heading);
        var fwd = new Vector2(sinH, cosH);
        var right = new Vector2(cosH, -sinH);

        var vFwd = Vector2.Dot(_vel, fwd);
        var vLat = Vector2.Dot(_vel, right);
        var speedMs = _vel.Length();
        var speedKmh = speedMs * 3.6f;

        // Surface friction & roughness
        var (surfaceName, muSurface, rollingDrag, roughBumps) = EvaluateSurface(_pos, _environment, _weather);

        // Steering sensitivity scales with speed & mode
        var maxSteer = _driveMode == "track" ? 0.54f : 0.46f;
        var speedSteerFactor = 1f / (1f + speedMs * 0.032f);
        var targetSteer = steerInput * maxSteer * MathF.Max(0.35f, speedSteerFactor);
        _steerAngle += (targetSteer - _steerAngle) * MathF.Min(1f, dt * 11f);

        // Launch Control: Brake + Throttle while nearly stationary
        _launchActive = brake > 0.35f && throttle > 0.45f && speedKmh < 6f && _gearIndex >= 2;
        if (_launchActive)
        {
            _rpm += (5200f - _rpm) * dt * 8f;
        }

        // Automatic shifting (unless in Reverse or holding manual)
        var gearRatio = GearRatios[_gearIndex];
        if (brake > 0.2f && vFwd < 1.0f && throttle < 0.1f && _gearIndex > 0)
        {
            // Stay in 1st unless reversing explicitly or braking to reverse
        }
        if (_gearIndex >= 2)
        {
            var wheelRpm = MathF.Abs(vFwd) / 0.34f * 9.5493f;
            var targetRpm = Math.Clamp(950f + wheelRpm * MathF.Abs(gearRatio) * 3.45f, 950f, 8400f);
            if (!_launchActive)
            {
                _rpm += (targetRpm - _rpm) * dt * 14f;
            }

            var upshiftRpm = _driveMode switch { "comfort" => 5400f, "sport" => 7100f, _ => 7950f };
            var downshiftRpm = _driveMode switch { "comfort" => 2100f, "sport" => 2900f, _ => 3500f };

            if (_rpm > upshiftRpm && _gearIndex < GearRatios.Length - 1 && throttle > 0.2f)
            {
                _gearIndex++;
                _shiftPulse = 0.9f;
            }
            else if (_rpm < downshiftRpm && _gearIndex > 2 && speedKmh > 12f)
            {
                _gearIndex--;
                _shiftPulse = 0.5f;
            }
        }
        else if (_gearIndex == 0)
        {
            var wheelRpm = MathF.Abs(vFwd) / 0.34f * 9.5493f;
            _rpm = Math.Clamp(950f + wheelRpm * 3.1f * 3.45f, 950f, 7000f);
        }

        // Engine torque curve (Nm)
        var rpmNorm = Math.Clamp((_rpm - 950f) / 7450f, 0f, 1f);
        var torqueCurve = 380f + 290f * MathF.Sin(rpmNorm * MathF.PI * 0.85f);
        var modePower = _driveMode switch { "comfort" => 0.82f, "sport" => 1.0f, _ => 1.15f };
        var engineDriveForce = _launchActive
            ? 0f
            : throttle * torqueCurve * modePower * MathF.Abs(GearRatios[_gearIndex]) * 3.45f / 0.34f;

        if (_gearIndex == 0)
        {
            engineDriveForce = -engineDriveForce;
        }
        else if (_gearIndex == 1)
        {
            engineDriveForce = 0f;
        }

        // Reverse when holding brake while stopped
        var brakeForce = 0f;
        if (brake > 0.02f && !_launchActive)
        {
            if (MathF.Abs(vFwd) > 0.6f)
            {
                brakeForce = -MathF.Sign(vFwd) * brake * 16500f;
            }
            else if (throttle < 0.05f)
            {
                // Reverse creep
                engineDriveForce = -brake * 4200f;
            }
        }

        const float mass = 1480f;
        const float gravity = 9.81f;
        var downforce = 0.5f * 1.225f * 1.45f * speedMs * speedMs;
        var normalLoad = mass * gravity + downforce;
        var maxTireForce = normalLoad * muSurface;

        // Traction control in Comfort / Sport
        _tcActive = false;
        if (_driveMode != "track" && MathF.Abs(engineDriveForce) > maxTireForce * 0.88f)
        {
            engineDriveForce = MathF.Sign(engineDriveForce) * maxTireForce * 0.88f;
            _tcActive = true;
        }

        // Aero drag & rolling resistance
        var aeroDrag = 0.5f * 1.225f * 0.31f * 2.15f * speedMs * speedMs;
        var totalLongForce = engineDriveForce + brakeForce - MathF.Sign(vFwd) * (aeroDrag + rollingDrag * normalLoad * 0.015f);

        // Pacejka Magic Formula lateral tire response
        const float lf = 1.38f;
        const float lr = 1.36f;
        var vFwdSafe = MathF.Max(MathF.Abs(vFwd), 0.5f);
        var alphaF = MathF.Atan2(vLat + _yawRate * lf, vFwdSafe) - _steerAngle * MathF.Sign(vFwd >= -0.2f ? 1f : -1f);
        var alphaR = MathF.Atan2(vLat - _yawRate * lr, vFwdSafe);

        // Pacejka: F = D * sin(C * atan(B*alpha - E*(B*alpha - atan(B*alpha))))
        const float B = 8.5f;
        const float C = 1.45f;
        const float E = 0.45f;
        var gripRear = handbrake ? 0.28f : (_driveMode == "track" ? 0.92f : 1.0f);

        float PacejkaLat(float alpha, float load)
        {
            var ba = B * alpha;
            return -load * MathF.Sin(C * MathF.Atan(ba - E * (ba - MathF.Atan(ba))));
        }

        var latForceF = speedMs > 0.25f ? PacejkaLat(alphaF, maxTireForce * 0.48f) : 0f;
        var latForceR = speedMs > 0.25f ? PacejkaLat(alphaR, maxTireForce * 0.52f * gripRear) : 0f;

        if (handbrake && speedMs > 1.0f)
        {
            totalLongForce -= MathF.Sign(vFwd) * 9000f;
        }

        var ax = totalLongForce / mass;
        var ay = (latForceF * MathF.Cos(_steerAngle) + latForceR) / mass;
        var yawAccel = (lf * latForceF * MathF.Cos(_steerAngle) - lr * latForceR) / 2450f;

        vFwd += ax * dt;
        vLat += ay * dt;
        _yawRate += yawAccel * dt;
        _yawRate *= MathF.Exp(-2.2f * dt);

        if (speedMs < 0.2f && throttle < 0.05f && brake > 0.1f)
        {
            vFwd *= 0.85f;
            vLat *= 0.85f;
            _yawRate *= 0.5f;
        }

        _heading += _yawRate * dt;
        var newSin = MathF.Sin(_heading);
        var newCos = MathF.Cos(_heading);
        _vel = new Vector2(newSin * vFwd + newCos * vLat, newCos * vFwd - newSin * vLat);
        var prevPos = _pos;
        _pos += _vel * dt;

        // 16 km x 16 km Open World boundary
        const float arenaLimit = RegionGraph.WorldHalfSize - 40f;
        if (MathF.Abs(_pos.X) > arenaLimit)
        {
            _pos.X = MathF.Sign(_pos.X) * arenaLimit;
            _vel.X *= -0.4f;
        }
        if (MathF.Abs(_pos.Y) > arenaLimit)
        {
            _pos.Y = MathF.Sign(_pos.Y) * arenaLimit;
            _vel.Y *= -0.4f;
        }

        // Swept Continuous Collision Detection (CCD) across sub-step displacement
        ResolveWorldCollisionsSwept(prevPos, _pos, newSin, newCos);
        StepDynamicProps(dt);

        // Weight-transfer pitch & roll + suspension travel
        _longitudinalG = Math.Clamp(ax / gravity, -2.5f, 2.5f);
        _lateralG = Math.Clamp(ay / gravity, -2.8f, 2.8f);
        var targetPitch = -_longitudinalG * 0.028f;
        var targetRoll = _lateralG * 0.038f;
        _pitchRad += (targetPitch - _pitchRad) * MathF.Min(1f, dt * 12f);
        _rollRad += (targetRoll - _rollRad) * MathF.Min(1f, dt * 12f);
        _suspensionMm = Math.Clamp((_longitudinalG + MathF.Abs(_lateralG)) * 14f + roughBumps * 8f * MathF.Sin(_elapsedSec * 28f), -35f, 45f);
        _wheelSpin += (vFwd / 0.34f) * dt;

        _driftAngleDeg = speedMs > 3.5f
            ? MathF.Abs(MathF.Atan2(vLat, MathF.Max(MathF.Abs(vFwd), 0.5f)) * 180f / MathF.PI)
            : 0f;
        _isSliding = (_driftAngleDeg > 11f && speedKmh > 22f) || (handbrake && speedKmh > 18f);

        // Emit persistent tire skidmarks
        if (_isSliding && OnSkidMark is not null && ((int)(_elapsedSec * 60f) % 2 == 0))
        {
            var rearCenter = _pos - fwd * 1.36f;
            OnSkidMark(new Vector3(rearCenter.X - right.X * 0.85f, 0.025f, rearCenter.Y - right.Y * 0.85f), _heading);
            OnSkidMark(new Vector3(rearCenter.X + right.X * 0.85f, 0.025f, rearCenter.Y + right.Y * 0.85f), _heading);
        }

        // Interactive Speed Traps
        foreach (var gate in SpeedTraps)
        {
            if (Vector2.Distance(_pos, gate.Pos) < gate.Radius && speedKmh > 30f)
            {
                if (_lastTrapGate != gate.Name || _elapsedSec > _trapBannerUntil - 1.5)
                {
                    var isRec = speedKmh > _bestTrapKmh;
                    if (isRec) _bestTrapKmh = speedKmh;
                    _lastTrapGate = gate.Name;
                    _lastTrapKmh = speedKmh;
                    _lastTrapRecord = isRec;
                    _trapBannerUntil = _elapsedSec + 3.5;
                }
            }
        }

        // Drift Score Zones
        _inDriftZone = false;
        foreach (var dz in DriftZones)
        {
            if (Vector2.Distance(_pos, dz.Pos) < dz.Radius)
            {
                _inDriftZone = true;
                break;
            }
        }

        if (_inDriftZone && _isSliding)
        {
            _activeDriftPoints += (int)(speedKmh * 0.35f * dt * 60f);
        }
        else if (_activeDriftPoints > 0 && (!_isSliding || !_inDriftZone))
        {
            _driftScore += _activeDriftPoints;
            _activeDriftPoints = 0;
        }
    }

    private static (string Name, float Mu, float Drag, float Roughness) EvaluateSurface(Vector2 pos, string env, string weather)
    {
        var biome = RegionGraph.EvaluateBiomeBlend(pos);
        var wetPenalty = weather is "rainstorm" or "midnight" ? 0.84f : 1.0f;

        // N-S (X=0) and E-W (Z=0) Expressways
        if (MathF.Abs(pos.X) < 9.5f || MathF.Abs(pos.Y) < 9.5f)
        {
            var status = biome.Wetness > 0.25f || weather == "rainstorm" ? "WET ASPHALT" : "HIGHWAY ASPHALT";
            return (status, 1.18f * wetPenalty * (1f - biome.Wetness * 0.14f), 1.0f, 0.06f);
        }

        // NW Grand Prix Circuit oval centered at (-280, 280)
        var gpDist = Vector2.Distance(pos, new Vector2(-280f, 280f));
        if (MathF.Abs(gpDist - 145f) < 10f)
        {
            return ("GP ASPHALT", 1.22f * wetPenalty, 1.0f, 0.05f);
        }
        if (MathF.Abs(gpDist - 145f) < 13f)
        {
            return ("FIA CURB", 1.05f * wetPenalty, 1.15f, 0.82f);
        }

        // SE Frozen Drift Lake at (620, -620)
        if (MathF.Abs(pos.X - 620f) < 260f && MathF.Abs(pos.Y + 620f) < 260f)
        {
            return ("FROZEN LAKE ICE", 0.42f, 1.2f, 0.15f);
        }

        var offroadName = biome.PrimaryRegion switch
        {
            RegionId.SeAlpine => "ALPINE SNOW",
            RegionId.SwDesert => "DESERT SAND",
            RegionId.NeCoastal => "COASTAL TURF",
            _ => "GRASS / GRAVEL",
        };
        return (offroadName, biome.OffroadGrip * wetPenalty, 1.80f, 0.78f);
    }

    private void ResolveWorldCollisionsSwept(Vector2 prevPos, Vector2 targetPos, float sinH, float cosH)
    {
        var delta = targetPos - prevPos;
        var dist = delta.Length();
        var steps = Math.Clamp((int)MathF.Ceiling(dist / 0.40f), 1, 8);
        for (var s = 1; s <= steps; s++)
        {
            _pos = Vector2.Lerp(prevPos, targetPos, s / (float)steps);
            ResolveWorldCollisions(sinH, cosH);
            // If a hard collision pushed _pos back, update targetPos to avoid re-penetrating
            targetPos = _pos + delta * ((steps - s) / (float)steps);
        }
    }

    private void ResolveWorldCollisions(float sinH, float cosH)
    {
        _collidersInCurrentCells = 0;
        if (_colliders.Count == 0) return;

        var fwd = new Vector2(sinH, cosH);
        const float carRadius = 0.96f;
        var spheres = new[]
        {
            _pos + fwd * 1.35f,
            _pos,
            _pos - fwd * 1.35f,
        };

        var candidateSet = new HashSet<int>();
        var minCx = (int)MathF.Floor((_pos.X - 3.2f) / SpatialCellSize);
        var maxCx = (int)MathF.Floor((_pos.X + 3.2f) / SpatialCellSize);
        var minCz = (int)MathF.Floor((_pos.Y - 3.2f) / SpatialCellSize);
        var maxCz = (int)MathF.Floor((_pos.Y + 3.2f) / SpatialCellSize);
        for (var cx = minCx; cx <= maxCx; cx++)
        {
            for (var cz = minCz; cz <= maxCz; cz++)
            {
                if (_spatialHash.TryGetValue((cx, cz), out var cellList))
                {
                    foreach (var idx in cellList) candidateSet.Add(idx);
                }
            }
        }
        _collidersInCurrentCells = candidateSet.Count;

        foreach (var colIdx in candidateSet)
        {
            var col = _colliders[colIdx];
            if (col.IsBreakable && col.DynamicPropIndex >= 0 && col.DynamicPropIndex < _dynamicProps.Length && _dynamicProps[col.DynamicPropIndex].Knocked)
            {
                continue;
            }

            // Quick broadphase reject
            var maxReach = MathF.Max(col.HalfExtents.X, col.HalfExtents.Y) + 3.4f;
            if (Vector2.DistanceSquared(_pos, col.Center) > maxReach * maxReach) continue;

            foreach (var sp in spheres)
            {
                Vector2 normal;
                float penetration;

                if (col.IsCircle)
                {
                    var delta = sp - col.Center;
                    var dist = delta.Length();
                    var minDist = carRadius + col.HalfExtents.X;
                    if (dist >= minDist) continue;
                    normal = dist > 1e-4f ? delta / dist : Vector2.UnitY;
                    penetration = minDist - dist;
                }
                else
                {
                    var cosR = MathF.Cos(-col.RotationY);
                    var sinR = MathF.Sin(-col.RotationY);
                    var rel = sp - col.Center;
                    var local = new Vector2(rel.X * cosR - rel.Y * sinR, rel.X * sinR + rel.Y * cosR);
                    var clamped = new Vector2(
                        Math.Clamp(local.X, -col.HalfExtents.X, col.HalfExtents.X),
                        Math.Clamp(local.Y, -col.HalfExtents.Y, col.HalfExtents.Y));
                    var diff = local - clamped;
                    var dist = diff.Length();
                    if (dist >= carRadius) continue;

                    Vector2 localNormal;
                    if (dist > 1e-4f)
                    {
                        localNormal = diff / dist;
                        penetration = carRadius - dist;
                    }
                    else
                    {
                        var dx = col.HalfExtents.X - MathF.Abs(local.X);
                        var dy = col.HalfExtents.Y - MathF.Abs(local.Y);
                        if (dx < dy)
                        {
                            localNormal = new Vector2(MathF.Sign(local.X), 0f);
                            penetration = dx + carRadius;
                        }
                        else
                        {
                            localNormal = new Vector2(0f, MathF.Sign(local.Y));
                            penetration = dy + carRadius;
                        }
                    }

                    var cosW = MathF.Cos(col.RotationY);
                    var sinW = MathF.Sin(col.RotationY);
                    normal = new Vector2(localNormal.X * cosW - localNormal.Y * sinW, localNormal.X * sinW + localNormal.Y * cosW);
                }

                _collidingIndices.Add(colIdx);
                _vehicleColliding = true;
                _collisionEventsThisFrame++;

                if (col.IsBreakable && col.DynamicPropIndex >= 0 && col.DynamicPropIndex < _dynamicProps.Length)
                {
                    ref var dp = ref _dynamicProps[col.DynamicPropIndex];
                    dp.Knocked = true;
                    var speed = _vel.Length();
                    dp.Velocity = new Vector3(_vel.X * 1.35f - normal.X * 4f, Math.Clamp(speed * 0.35f, 2.5f, 8f), _vel.Y * 1.35f - normal.Y * 4f);
                    dp.SpinX = (_vel.Length() * 0.6f + 4f);
                    dp.SpinZ = (_vel.X * 0.4f);
                    _vel *= 0.96f;
                    _impactRumble = MathF.Max(_impactRumble, 0.35f);
                    break;
                }

                // Hard immovable collision: push car out & reflect/scrape velocity
                _pos += normal * penetration;
                var vn = Vector2.Dot(_vel, normal);
                if (vn < 0f)
                {
                    var impactSpeed = -vn;
                    _vel -= normal * (vn * 1.25f);
                    _vel *= 0.88f;
                    _yawRate *= 0.65f;
                    if (impactSpeed > 3.5f)
                    {
                        _impactRumble = MathF.Max(_impactRumble, Math.Clamp(impactSpeed / 18f, 0.25f, 1.0f));
                        var hitWorld = new Vector3(sp.X - normal.X * carRadius, 0.45f, sp.Y - normal.Y * carRadius);
                        OnImpactSparks?.Invoke(hitWorld);
                    }
                }
            }
        }
    }

    private void StepDynamicProps(float dt)
    {
        for (var i = 0; i < _dynamicProps.Length; i++)
        {
            ref var dp = ref _dynamicProps[i];
            if (!dp.Knocked) continue;
            dp.Offset += dp.Velocity * dt;
            dp.Velocity.Y -= 16f * dt;
            if (dp.Offset.Y < 0f)
            {
                dp.Offset.Y = 0f;
                dp.Velocity.Y = -dp.Velocity.Y * 0.32f;
                dp.Velocity.X *= 0.82f;
                dp.Velocity.Z *= 0.82f;
                dp.SpinX *= 0.8f;
                dp.SpinZ *= 0.8f;
            }
        }
    }

    public NativeTelemetrySnapshot BuildTelemetry(string? overrideStatus = null)
    {
        var speedMs = _vel.Length();
        var speedKmh = speedMs * 3.6f;
        var speedMph = speedKmh * 0.621371f;
        var (surfaceName, _, _, rough) = EvaluateSurface(_pos, _environment, _weather);
        var rpmNorm = Math.Clamp((_rpm - 950f) / 7450f, 0f, 1f);
        var gearLabel = _gearIndex switch { 0 => "R", 1 => "N", _ => (_gearIndex - 1).ToString() };

        var rumbleL = 0f;
        var rumbleR = 0f;
        if (_isSliding)
        {
            rumbleL = MathF.Max(rumbleL, 0.35f);
            rumbleR = MathF.Max(rumbleR, 0.25f);
        }
        if (rough > 0.5f && speedKmh > 15f)
        {
            rumbleL = MathF.Max(rumbleL, 0.45f * MathF.Min(1f, speedKmh / 90f));
            rumbleR = MathF.Max(rumbleR, 0.45f * MathF.Min(1f, speedKmh / 90f));
        }
        if (_shiftPulse > 0.1f)
        {
            rumbleL = MathF.Max(rumbleL, _shiftPulse * 0.5f);
            rumbleR = MathF.Max(rumbleR, _shiftPulse * 0.75f);
        }
        if (_impactRumble > 0.05f)
        {
            rumbleL = MathF.Max(rumbleL, _impactRumble);
            rumbleR = MathF.Max(rumbleR, _impactRumble * 0.85f);
        }

        return new NativeTelemetrySnapshot(
            SpeedKmh: speedKmh,
            SpeedMph: speedMph,
            Gear: gearLabel,
            RpmNorm: rpmNorm,
            RpmText: $"{_rpm:0}",
            SurfaceStatus: overrideStatus ?? surfaceName,
            SuspensionMm: _suspensionMm,
            IsSliding: _isSliding,
            X: _pos.X,
            Z: _pos.Y,
            HeadingRad: _heading,
            PitchRad: _pitchRad,
            RollRad: _rollRad,
            SteerAngleRad: _steerAngle,
            WheelSpinRad: _wheelSpin,
            LateralG: _lateralG,
            LongitudinalG: _longitudinalG,
            DriftAngleDeg: _driftAngleDeg,
            TractionControlActive: _tcActive,
            LaunchControlActive: _launchActive,
            LaunchRpm: _launchActive ? _rpm : 0f,
            DriveMode: _driveMode,
            Environment: _environment,
            Weather: _weather,
            CameraMode: _cameraMode,
            DriftScore: _driftScore,
            ActiveDriftPoints: _activeDriftPoints,
            InDriftZone: _inDriftZone,
            SpeedTrapGate: _elapsedSec < _trapBannerUntil ? _lastTrapGate : null,
            SpeedTrapKmh: _lastTrapKmh,
            SpeedTrapIsRecord: _lastTrapRecord,
            SpeedTrapRecordKmh: _bestTrapKmh,
            DownforceKg: 0.5f * 1.225f * 1.45f * speedMs * speedMs / 9.81f,
            RumbleLeft: Math.Clamp(rumbleL, 0f, 1f),
            RumbleRight: Math.Clamp(rumbleR, 0f, 1f),
            CollidersInCurrentCells: _collidersInCurrentCells,
            CollisionEventsThisFrame: _collisionEventsThisFrame,
            VehicleColliding: _vehicleColliding,
            RegionName: RegionGraph.EvaluateBiomeBlend(_pos).RegionName
        );
    }
}
