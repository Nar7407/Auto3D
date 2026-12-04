import * as THREE from 'three';
import type { VehicleSpec, XRayCutawayAxis, XRaySubsystem } from '../types/vehicle';

export interface DimensionAnchor {
  id: string;
  label: string;
  valueText: string;
  anchor: THREE.Vector3;
}

export interface EngineeringRig {
  group: THREE.Group;
  flowGroup: THREE.Group;
  cutawayGroup: THREE.Group;
  dimensionGroup: THREE.Group;
  dimensionAnchors: DimensionAnchor[];
  updateFlow: (
    timeSec: number,
    visible: boolean,
    filters?: Record<XRaySubsystem, boolean>
  ) => void;
  updateCutaway: (
    axis: XRayCutawayAxis,
    slice01: number,
    visible: boolean,
    rootY: number,
    outNormal: THREE.Vector3
  ) => number;
  setDimensionsVisible: (visible: boolean) => void;
  dispose: () => void;
}

function createFlowConduitMaterial(
  baseHex: string,
  pulseHex: string,
  speed: number,
  pulseCount: number
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uBaseColor: { value: new THREE.Color(baseHex) },
      uPulseColor: { value: new THREE.Color(pulseHex) },
      uSpeed: { value: speed },
      uPulseCount: { value: pulseCount },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uBaseColor;
      uniform vec3 uPulseColor;
      uniform float uSpeed;
      uniform float uPulseCount;
      varying vec2 vUv;

      void main() {
        float flow = fract(vUv.x * uPulseCount - uTime * uSpeed);
        float head = smoothstep(0.55, 0.96, flow) * (1.0 - smoothstep(0.96, 1.0, flow));
        float tail = smoothstep(0.12, 0.72, flow) * 0.42;
        float glow = clamp(head * 1.45 + tail, 0.0, 1.6);

        // Edge soften across tube circumference
        float radial = 0.72 + 0.28 * sin(vUv.y * 3.14159265);
        vec3 col = mix(uBaseColor * 0.48, uPulseColor * 1.65, clamp(glow, 0.0, 1.0)) * radial;
        float alpha = clamp(0.28 + glow * 0.68, 0.22, 0.96);
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

function addConduitTube(
  parent: THREE.Group,
  points: THREE.Vector3[],
  radius: number,
  mat: THREE.ShaderMaterial,
  geos: THREE.BufferGeometry[]
): void {
  const curve = new THREE.CatmullRomCurve3(points);
  const geo = new THREE.TubeGeometry(curve, 36, radius, 8, false);
  geos.push(geo);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 4;
  parent.add(mesh);
}

function addDimLine(
  parent: THREE.Group,
  a: THREE.Vector3,
  b: THREE.Vector3,
  tickDir: THREE.Vector3,
  tickLen: number,
  mat: THREE.LineBasicMaterial,
  geos: THREE.BufferGeometry[]
): void {
  const pts: THREE.Vector3[] = [
    a.clone(),
    b.clone(),
    a.clone().addScaledVector(tickDir, -tickLen),
    a.clone().addScaledVector(tickDir, tickLen),
    b.clone().addScaledVector(tickDir, -tickLen),
    b.clone().addScaledVector(tickDir, tickLen),
  ];
  const geo = new THREE.BufferGeometry().setFromPoints(pts);
  geos.push(geo);
  const segs = new THREE.LineSegments(geo, mat);
  segs.renderOrder = 5;
  parent.add(segs);
}

/**
 * Builds the 3-in-1 Next-Gen Engineering Rig for any loaded vehicle (both procedural & `.glb`):
 * 1. Animated Powertrain Energy, Coolant & Exhaust Flow Conduits (`TubeGeometry` + GLSL pulse)
 * 2. Glowing Laser-Cyan 3D Cutaway Plane Slicer Visual (`X`, `Z`, `Y`)
 * 3. Toggleable 3D Blueprint CAD Dimension Lines & Anchor Callouts
 */
export function buildEngineeringRig(spec: VehicleSpec): EngineeringRig {
  const group = new THREE.Group();
  group.name = 'engineering_rig';

  const dims = spec.dims;
  const isMoto =
    spec.wheelCount === 2 ||
    spec.bodyArchetype === 'sport_bike' ||
    spec.bodyArchetype === 'cruiser_retro_bike';
  const isEV = spec.engineType === 'electric';
  const isHybrid = spec.engineType === 'hybrid';
  const isICE = spec.engineType === 'ice';

  const halfL = dims.length * 0.5;
  const halfW = dims.width * 0.5;
  const halfWb = dims.wheelbase * 0.5;
  const baseY = Math.max(0.12, dims.groundClearance);
  const midY = baseY + dims.height * 0.34;
  const engPos = spec.visualDNA.internalLayout.enginePosition;

  let engZ = -halfWb * 0.45;
  let engY = midY;
  if (engPos === 'front-longitudinal') engZ = halfWb * 0.62;
  else if (engPos === 'rear-flat') engZ = -halfWb * 0.84;
  else if (engPos === 'skateboard-ev-pack') {
    engZ = 0;
    engY = baseY + 0.16;
  } else if (isMoto) {
    engZ = 0.04;
    engY = dims.wheelRadius * 1.15;
  }

  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  // =========================================================================
  // 1. ANIMATED POWERTRAIN ENERGY, COOLANT & EXHAUST FLOW CONDUITS
  // =========================================================================
  const flowGroup = new THREE.Group();
  flowGroup.visible = false;
  group.add(flowGroup);

  const powertrainFlowGroup = new THREE.Group();
  const coolingFlowGroup = new THREE.Group();
  flowGroup.add(powertrainFlowGroup, coolingFlowGroup);

  const flowShaderMats: THREE.ShaderMaterial[] = [];
  const tubeR = isMoto ? 0.018 : 0.032;

  if (isICE || isHybrid) {
    // Intake Air Conduits (Cyan) -> Front grille to Engine intake plenum
    const intakeMat = createFlowConduitMaterial('#0284c7', '#67e8f9', 1.35, 3.0);
    mats.push(intakeMat);
    flowShaderMats.push(intakeMat);

    const sides = isMoto ? [0] : [-1, 1];
    for (const s of sides) {
      const xIn = s * (isMoto ? 0 : halfW * 0.34);
      const xEng = s * (isMoto ? 0.05 : halfW * 0.16);
      addConduitTube(
        powertrainFlowGroup,
        [
          new THREE.Vector3(xIn, baseY + dims.height * 0.28, halfL * 0.88),
          new THREE.Vector3(xIn * 0.85, engY + 0.16, (halfL * 0.88 + engZ) * 0.52),
          new THREE.Vector3(xEng, engY + 0.12, engZ + 0.22),
        ],
        tubeR * 0.9,
        intakeMat,
        geos
      );
    }

    // Liquid Coolant Loop (Electric Cyan) -> Front radiator core to Engine water jackets & return
    const coolantMat = createFlowConduitMaterial('#0891b2', '#00e5ff', 1.2, 3.5);
    mats.push(coolantMat);
    flowShaderMats.push(coolantMat);
    for (const s of isMoto ? [-1] : [-1, 1]) {
      const rx = s * (isMoto ? 0.14 : halfW * 0.42);
      addConduitTube(
        coolingFlowGroup,
        [
          new THREE.Vector3(rx, baseY + 0.22, halfL * 0.78),
          new THREE.Vector3(rx * 0.86, baseY + 0.18, (halfL * 0.78 + engZ) * 0.5),
          new THREE.Vector3(rx * 0.55, engY - 0.02, engZ + 0.16),
        ],
        tubeR * 0.74,
        coolantMat,
        geos
      );
    }

    // Combustion / Turbo Core Pulse Ring (Amber-Orange)
    const coreMat = createFlowConduitMaterial('#b45309', '#fbbf24', 1.85, 2.5);
    mats.push(coreMat);
    flowShaderMats.push(coreMat);

    const coreR = isMoto ? 0.14 : Math.min(0.32, halfW * 0.34);
    const corePts: THREE.Vector3[] = [];
    for (let i = 0; i <= 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      corePts.push(
        new THREE.Vector3(
          Math.cos(a) * coreR,
          engY + Math.sin(a * 2) * 0.045,
          engZ + Math.sin(a) * coreR * 1.15
        )
      );
    }
    addConduitTube(powertrainFlowGroup, corePts, tubeR * 1.05, coreMat, geos);

    // Exhaust Headers (Glowing Red-Orange) -> Engine to Rear Tailpipes
    const exhaustMat = createFlowConduitMaterial('#dc2626', '#fb923c', 1.65, 3.5);
    mats.push(exhaustMat);
    flowShaderMats.push(exhaustMat);

    for (const s of sides) {
      const xStart = s * (isMoto ? 0.11 : halfW * 0.2);
      const xOut = s * (isMoto ? 0.17 : halfW * 0.36);
      addConduitTube(
        powertrainFlowGroup,
        [
          new THREE.Vector3(xStart, engY - 0.04, engZ - 0.12),
          new THREE.Vector3(xOut * 0.85, baseY + 0.14, (engZ - halfL * 0.92) * 0.5),
          new THREE.Vector3(xOut, baseY + 0.18, -halfL * 0.92),
        ],
        tubeR,
        exhaustMat,
        geos
      );
    }
  }

  if (isEV || isHybrid) {
    // High-Voltage Battery Busbars (Electric Cyan)
    const hvBusMat = createFlowConduitMaterial('#0891b2', '#22d3ee', 1.4, 4.0);
    mats.push(hvBusMat);
    flowShaderMats.push(hvBusMat);

    const railX = isMoto ? 0.08 : halfW * 0.36;
    const packY = baseY + (isMoto ? 0.24 : 0.13);
    for (const s of [-1, 1]) {
      addConduitTube(
        coolingFlowGroup,
        [
          new THREE.Vector3(s * railX, packY, -halfWb * 0.56),
          new THREE.Vector3(s * railX, packY, 0),
          new THREE.Vector3(s * railX, packY, halfWb * 0.56),
        ],
        tubeR * 0.88,
        hvBusMat,
        geos
      );
    }

    // Inverter -> Front & Rear E-Axles High-Voltage Power Lines (Pulsing Magenta/Cyan)
    const inverterMat = createFlowConduitMaterial('#a21caf', '#f0abfc', 1.9, 3.0);
    mats.push(inverterMat);
    flowShaderMats.push(inverterMat);

    // Rear e-axle power bus
    addConduitTube(
      powertrainFlowGroup,
      [
        new THREE.Vector3(0, packY + 0.06, -halfWb * 0.18),
        new THREE.Vector3(0, dims.wheelRadius, -halfWb * 0.85),
        new THREE.Vector3(0, dims.wheelRadius, -halfWb),
      ],
      tubeR * 1.05,
      inverterMat,
      geos
    );
    if (!isMoto) {
      // Rear axle lateral torque vectoring glow
      addConduitTube(
        coolingFlowGroup,
        [
          new THREE.Vector3(-halfW * 0.78, dims.wheelRadius, -halfWb),
          new THREE.Vector3(0, dims.wheelRadius, -halfWb),
          new THREE.Vector3(halfW * 0.78, dims.wheelRadius, -halfWb),
        ],
        tubeR * 0.82,
        hvBusMat,
        geos
      );
      // Front e-axle power bus (AWD EV / Hybrid)
      addConduitTube(
        powertrainFlowGroup,
        [
          new THREE.Vector3(0, packY + 0.06, halfWb * 0.18),
          new THREE.Vector3(0, dims.wheelRadius, halfWb * 0.85),
          new THREE.Vector3(0, dims.wheelRadius, halfWb),
        ],
        tubeR * 0.95,
        inverterMat,
        geos
      );
      addConduitTube(
        coolingFlowGroup,
        [
          new THREE.Vector3(-halfW * 0.78, dims.wheelRadius, halfWb),
          new THREE.Vector3(0, dims.wheelRadius, halfWb),
          new THREE.Vector3(halfW * 0.78, dims.wheelRadius, halfWb),
        ],
        tubeR * 0.78,
        hvBusMat,
        geos
      );
    }
  }

  // =========================================================================
  // 2. GLOWING LASER-CYAN 3D CUTAWAY SCANNER PLANE
  // =========================================================================
  const cutawayGroup = new THREE.Group();
  cutawayGroup.visible = false;
  group.add(cutawayGroup);

  const planeGeo = new THREE.PlaneGeometry(1, 1);
  geos.push(planeGeo);
  const planeMat = new THREE.MeshBasicMaterial({
    color: 0x22d3ee,
    transparent: true,
    opacity: 0.11,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  mats.push(planeMat);
  const planeMesh = new THREE.Mesh(planeGeo, planeMat);
  planeMesh.renderOrder = 6;
  cutawayGroup.add(planeMesh);

  const borderPts = [
    new THREE.Vector3(-0.5, -0.5, 0),
    new THREE.Vector3(0.5, -0.5, 0),
    new THREE.Vector3(0.5, 0.5, 0),
    new THREE.Vector3(-0.5, 0.5, 0),
    new THREE.Vector3(-0.5, -0.5, 0),
  ];
  const borderGeo = new THREE.BufferGeometry().setFromPoints(borderPts);
  geos.push(borderGeo);
  const borderMat = new THREE.LineBasicMaterial({
    color: 0x67e8f9,
    transparent: true,
    opacity: 0.92,
  });
  mats.push(borderMat);
  const borderLine = new THREE.Line(borderGeo, borderMat);
  borderLine.renderOrder = 7;
  cutawayGroup.add(borderLine);

  // Glowing laser-cyan intersection ring framing the live slice cross-section
  const ringGeo = new THREE.RingGeometry(0.39, 0.415, 64);
  geos.push(ringGeo);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  mats.push(ringMat);
  const laserRing = new THREE.Mesh(ringGeo, ringMat);
  laserRing.renderOrder = 8;
  cutawayGroup.add(laserRing);

  // =========================================================================
  // 3. 3D BLUEPRINT CAD DIMENSION LINES & CALLOUT ANCHORS
  // =========================================================================
  const dimensionGroup = new THREE.Group();
  dimensionGroup.visible = false;
  group.add(dimensionGroup);

  const dimLineMat = new THREE.LineBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.78,
  });
  const dimAccentMat = new THREE.LineBasicMaterial({
    color: 0xfb923c,
    transparent: true,
    opacity: 0.85,
  });
  mats.push(dimLineMat, dimAccentMat);

  const yFloor = 0.04;
  const sideMargin = halfW + (isMoto ? 0.58 : 0.68);
  const frontMargin = halfL + (isMoto ? 0.45 : 0.62);

  // Overall Length (right side +X)
  addDimLine(
    dimensionGroup,
    new THREE.Vector3(sideMargin + 0.32, yFloor, -halfL),
    new THREE.Vector3(sideMargin + 0.32, yFloor, halfL),
    new THREE.Vector3(1, 0, 0),
    0.16,
    dimLineMat,
    geos
  );

  // Wheelbase (closer right side +X)
  addDimLine(
    dimensionGroup,
    new THREE.Vector3(sideMargin - 0.14, yFloor + 0.02, -halfWb),
    new THREE.Vector3(sideMargin - 0.14, yFloor + 0.02, halfWb),
    new THREE.Vector3(1, 0, 0),
    0.12,
    dimAccentMat,
    geos
  );

  // Track / Width (in front +Z)
  addDimLine(
    dimensionGroup,
    new THREE.Vector3(-halfW, yFloor, frontMargin),
    new THREE.Vector3(halfW, yFloor, frontMargin),
    new THREE.Vector3(0, 0, 1),
    0.14,
    dimLineMat,
    geos
  );

  // Ground Clearance (vertical line at side mid-wheelbase)
  const gcX = -sideMargin + 0.08;
  addDimLine(
    dimensionGroup,
    new THREE.Vector3(gcX, 0.01, 0),
    new THREE.Vector3(gcX, Math.max(0.12, dims.groundClearance), 0),
    new THREE.Vector3(1, 0, 0),
    0.1,
    dimAccentMat,
    geos
  );

  const fmtDim = (meters: number) => {
    const mmStr = `${Math.round(meters * 1000).toLocaleString()} mm`;
    const inStr = `${(meters * 39.3701).toFixed(1)} in`;
    return `${mmStr} · ${inStr}`;
  };
  const dimensionAnchors: DimensionAnchor[] = [
    {
      id: 'length',
      label: 'OVERALL LENGTH',
      valueText: fmtDim(dims.length),
      anchor: new THREE.Vector3(sideMargin + 0.38, yFloor + 0.08, 0),
    },
    {
      id: 'wheelbase',
      label: 'WHEELBASE',
      valueText: fmtDim(dims.wheelbase),
      anchor: new THREE.Vector3(sideMargin - 0.14, yFloor + 0.1, halfWb * 0.28),
    },
    {
      id: 'width',
      label: isMoto ? 'OVERALL WIDTH' : 'TRACK / WIDTH',
      valueText: fmtDim(dims.width),
      anchor: new THREE.Vector3(0, yFloor + 0.08, frontMargin + 0.12),
    },
    {
      id: 'clearance',
      label: 'GROUND CLEARANCE',
      valueText: fmtDim(dims.groundClearance),
      anchor: new THREE.Vector3(gcX - 0.12, Math.max(0.16, dims.groundClearance + 0.12), 0),
    },
  ];

  return {
    group,
    flowGroup,
    cutawayGroup,
    dimensionGroup,
    dimensionAnchors,
    updateFlow: (
      timeSec: number,
      visible: boolean,
      filters?: Record<XRaySubsystem, boolean>
    ) => {
      flowGroup.visible = visible;
      if (!visible) return;
      powertrainFlowGroup.visible = filters ? filters.engine : true;
      coolingFlowGroup.visible = filters ? filters.battery : true;
      ringMat.opacity = 0.56 + 0.26 * Math.sin(timeSec * 4.5);
      for (const m of flowShaderMats) {
        m.uniforms.uTime.value = timeSec;
      }
    },
    updateCutaway: (
      axis: XRayCutawayAxis,
      slice01: number,
      visible: boolean,
      rootY: number,
      outNormal: THREE.Vector3
    ) => {
      const active = visible && slice01 > 0.005;
      cutawayGroup.visible = active && slice01 < 0.995;

      const pad = 0.22;
      if (axis === 'x') {
        const minX = -(halfW + pad);
        const maxX = halfW + pad;
        const pos = THREE.MathUtils.lerp(maxX, minX, slice01);
        outNormal.set(-1, 0, 0);
        cutawayGroup.position.set(pos, rootY + dims.height * 0.52, 0);
        cutawayGroup.rotation.set(0, Math.PI / 2, 0);
        cutawayGroup.scale.set(dims.length + 0.5, dims.height + 0.45, 1);
        return pos;
      }
      if (axis === 'z') {
        const minZ = -(halfL + pad);
        const maxZ = halfL + pad;
        const pos = THREE.MathUtils.lerp(maxZ, minZ, slice01);
        outNormal.set(0, 0, -1);
        cutawayGroup.position.set(0, rootY + dims.height * 0.52, pos);
        cutawayGroup.rotation.set(0, 0, 0);
        cutawayGroup.scale.set(dims.width + 0.6, dims.height + 0.45, 1);
        return pos;
      }
      // Horizontal Y sweep from roof down to floor
      const minY = rootY + 0.02;
      const maxY = rootY + dims.height + pad;
      const pos = THREE.MathUtils.lerp(maxY, minY, slice01);
      outNormal.set(0, -1, 0);
      cutawayGroup.position.set(0, pos, 0);
      cutawayGroup.rotation.set(-Math.PI / 2, 0, 0);
      cutawayGroup.scale.set(dims.width + 0.6, dims.length + 0.5, 1);
      return pos;
    },
    setDimensionsVisible: (visible: boolean) => {
      dimensionGroup.visible = visible;
    },
    dispose: () => {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      group.clear();
    },
  };
}
