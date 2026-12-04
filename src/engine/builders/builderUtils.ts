import * as THREE from 'three';
import type {
  ExplodedMicroNode,
  SubAssemblyDef,
  SubAssemblyKey,
  VehicleMaterialSet,
  VehicleSpec,
  WheelNode,
} from '../../types/vehicle';

export interface BuilderContext {
  spec: VehicleSpec;
  mats: VehicleMaterialSet;
  trimIndex: number;
  parts: Record<SubAssemblyKey, THREE.Group>;
  wheelNodes: WheelNode[];
  microNodes?: ExplodedMicroNode[];
}

export interface LoftStation {
  z: number;
  bottomY: number;
  topY: number;
  bottomHalfW: number;
  midHalfW: number;
  topHalfW: number;
  midYFrac?: number;
  crownLift?: number;
}

/**
 * Builds a true sculpted, double-curved 3D automotive hull by lofting smoothly across
 * contoured longitudinal cross-sections (tapering nose, flaring fenders, pinched waist,
 * curved tumblehome & crowned hood/roof).
 */
export function createLoftedHullGeometry(stations: LoftStation[]): THREE.BufferGeometry {
  // 10 profile vertices per station ring (clockwise around +Z looking from front):
  // 0: bottom-center, 1: bottom-right, 2: lower-sill-right, 3: mid-fender-right,
  // 4: shoulder-right, 5: top-center (crowned), 6: shoulder-left, 7: mid-fender-left,
  // 8: lower-sill-left, 9: bottom-left
  const RING_PTS = 10;
  const n = stations.length;
  const positions: number[] = [];
  const indices: number[] = [];

  for (let s = 0; s < n; s++) {
    const st = stations[s];
    const h = Math.max(0.02, st.topY - st.bottomY);
    const mf = st.midYFrac ?? 0.56;
    const crown = st.crownLift ?? 0.035;
    const lowY = st.bottomY + h * 0.24;
    const midY = st.bottomY + h * mf;
    const shY = st.topY - h * 0.06;

    const ring: Array<[number, number, number]> = [
      [0, st.bottomY, st.z],
      [-st.bottomHalfW, st.bottomY + 0.015, st.z],
      [-THREE.MathUtils.lerp(st.bottomHalfW, st.midHalfW, 0.72), lowY, st.z],
      [-st.midHalfW, midY, st.z],
      [-st.topHalfW, shY, st.z],
      [0, st.topY + crown, st.z],
      [st.topHalfW, shY, st.z],
      [st.midHalfW, midY, st.z],
      [THREE.MathUtils.lerp(st.bottomHalfW, st.midHalfW, 0.72), lowY, st.z],
      [st.bottomHalfW, st.bottomY + 0.015, st.z],
    ];

    for (const [x, y, z] of ring) {
      positions.push(x, y, z);
    }
  }

  // Connect adjacent rings with outward-facing quads
  for (let s = 0; s < n - 1; s++) {
    const r0 = s * RING_PTS;
    const r1 = (s + 1) * RING_PTS;
    for (let i = 0; i < RING_PTS; i++) {
      const next = (i + 1) % RING_PTS;
      const a = r0 + i;
      const b = r0 + next;
      const c = r1 + next;
      const d = r1 + i;
      indices.push(a, d, c, a, c, b);
    }
  }

  // Front cap (station 0, facing +Z when stations ordered front-to-back)
  const fCenterIdx = positions.length / 3;
  const st0 = stations[0];
  positions.push(0, (st0.bottomY + st0.topY) * 0.5, st0.z + 0.015);
  for (let i = 0; i < RING_PTS; i++) {
    const next = (i + 1) % RING_PTS;
    indices.push(fCenterIdx, i, next);
  }

  // Rear cap (station n-1, facing -Z)
  const bCenterIdx = positions.length / 3;
  const stLast = stations[n - 1];
  const rLast = (n - 1) * RING_PTS;
  positions.push(0, (stLast.bottomY + stLast.topY) * 0.5, stLast.z - 0.015);
  for (let i = 0; i < RING_PTS; i++) {
    const next = (i + 1) % RING_PTS;
    indices.push(bCenterIdx, rLast + next, rLast + i);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates a recessed dark inner wheel-well arch liner + sculpted painted fender lip
 * over an open wheel opening (never a solid colored disc covering the tire).
 */
export function addOpenWheelArch(
  parent: THREE.Object3D,
  mats: VehicleMaterialSet,
  opts: {
    x: number;
    y: number;
    z: number;
    radius: number;
    width: number;
    side: number;
    flareMat?: THREE.Material;
  }
): void {
  const { x, y, z, radius, width, side, flareMat = mats.paint } = opts;
  const archR = radius * 1.18;

  // Hollowed dark inner wheel-well tub (open-ended half cylinder facing outward)
  const liner = new THREE.Mesh(
    new THREE.CylinderGeometry(archR, archR, width * 1.12, 20, 1, true, 0, Math.PI),
    mats.secondary
  );
  liner.rotation.z = Math.PI / 2;
  liner.position.set(x - side * 0.03, y, z);
  liner.material = mats.secondary;
  parent.add(liner);

  // Outer sculpted fender flare eyebrow lip (curved Torus arc framing the open arch)
  const lip = new THREE.Mesh(
    new THREE.TorusGeometry(archR * 1.02, 0.052, 8, 22, Math.PI),
    flareMat
  );
  lip.rotation.y = Math.PI / 2;
  lip.position.set(x + side * (width * 0.44), y, z);
  lip.castShadow = true;
  parent.add(lip);
}

export function createSubAssemblyRig(isMoto: boolean): {
  parts: Record<SubAssemblyKey, THREE.Group>;
  subDefs: SubAssemblyDef[];
} {
  const keys: SubAssemblyKey[] = [
    'body',
    'cabin',
    'frame',
    'axles',
    'wheels',
    'suspension',
    'engine',
    'battery',
    'aero',
  ];
  const parts = {} as Record<SubAssemblyKey, THREE.Group>;
  for (const k of keys) {
    const g = new THREE.Group();
    g.name = `sub_${k}`;
    parts[k] = g;
  }

  const subDefs: SubAssemblyDef[] = isMoto
    ? [
        { key: 'body', label: 'Fairings & Bodywork', offset: [0, 0.85, 0.15], xrayRole: 'shell' },
        { key: 'cabin', label: 'Cockpit, Bars & Seat', offset: [0, 1.35, -0.35], xrayRole: 'shell' },
        { key: 'frame', label: 'Tubular Trellis Frame', offset: [0, 0.18, 0], xrayRole: 'frame' },
        { key: 'axles', label: 'Forks & Swingarm', offset: [0, -0.15, 0.55], xrayRole: 'suspension' },
        { key: 'wheels', label: 'Wheels, Rotors & Tires', offset: [0, -0.42, 0], xrayRole: 'neutral' },
        { key: 'suspension', label: 'Monoshock & Dampers', offset: [-0.75, 0.12, -0.25], xrayRole: 'suspension' },
        { key: 'engine', label: 'Powertrain & Exhaust', offset: [0.85, -0.15, 0.05], xrayRole: 'engine' },
        { key: 'battery', label: 'Fuel Tank / Battery', offset: [0, 1.05, 0.45], xrayRole: 'battery' },
        { key: 'aero', label: 'Aero Winglets & Tail', offset: [0, 0.58, -0.78], xrayRole: 'shell' },
      ]
    : [
        { key: 'body', label: 'Sculpted Outer Body', offset: [0, 1.15, 0], xrayRole: 'shell' },
        { key: 'cabin', label: 'Canopy & Interior', offset: [0, 1.95, -0.2], xrayRole: 'shell' },
        { key: 'frame', label: 'Chassis & Monocoque', offset: [0, -0.25, 0], xrayRole: 'frame' },
        { key: 'axles', label: 'Driveline & Axles', offset: [0, -0.62, 0], xrayRole: 'frame' },
        { key: 'wheels', label: 'Wheels & Brake Assembly', offset: [0, -0.52, 0], xrayRole: 'neutral' },
        { key: 'suspension', label: 'Independent Suspension', offset: [0, -0.15, 0.55], xrayRole: 'suspension' },
        { key: 'engine', label: 'Engine / Motor Unit', offset: [0, 0.45, 0.95], xrayRole: 'engine' },
        { key: 'battery', label: 'Battery / Fuel Cell', offset: [0, -0.95, -0.2], xrayRole: 'battery' },
        { key: 'aero', label: 'Aero Wings & Diffuser', offset: [0, 0.88, -1.25], xrayRole: 'shell' },
      ];

  return { parts, subDefs };
}

export function makeExtrudedProfile(
  pts: Array<[number, number]>,
  width: number,
  bevelSize = 0.05,
  bevelThickness = 0.05,
  bevelSegments = 3
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    shape.lineTo(pts[i][0], pts[i][1]);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width,
    bevelEnabled: bevelSize > 0,
    bevelSize,
    bevelThickness,
    bevelSegments,
    curveSegments: 12,
  });
  geo.translate(0, 0, -width * 0.5);
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

export function makeHelixGeometry(
  radius: number,
  height: number,
  turns: number,
  tubeRadius: number
): THREE.TubeGeometry {
  const pts: THREE.Vector3[] = [];
  const steps = Math.max(24, turns * 12);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const angle = t * Math.PI * 2 * turns;
    pts.push(new THREE.Vector3(Math.cos(angle) * radius, (t - 0.5) * height, Math.sin(angle) * radius));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  return new THREE.TubeGeometry(curve, steps, tubeRadius, 6, false);
}

export function makeTube(
  points: Array<[number, number, number]>,
  radius: number,
  mat: THREE.Material,
  tubularSegments = 18
): THREE.Mesh {
  const vecs = points.map(([x, y, z]) => new THREE.Vector3(x, y, z));
  const curve = new THREE.CatmullRomCurve3(vecs);
  const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, tubularSegments, radius, 8, false), mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export function addBox(
  parent: THREE.Object3D,
  w: number,
  h: number,
  l: number,
  mat: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
  rx = 0,
  ry = 0,
  rz = 0
): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

export function buildDetailedWheel(
  radius: number,
  width: number,
  mats: VehicleMaterialSet,
  opts: {
    isMoto?: boolean;
    isOffroad?: boolean;
    isSlick?: boolean;
    spokeCount?: number;
    side?: number;
  } = {}
): { pivot: THREE.Group; spin: THREE.Group } {
  const { isMoto = false, isOffroad = false, isSlick = false, spokeCount = 5, side = 1 } = opts;
  const pivot = new THREE.Group();
  const spin = new THREE.Group();
  pivot.add(spin);

  const rimR = radius * (isOffroad ? 0.56 : isMoto ? 0.72 : 0.69);
  const tubeR = (radius - rimR) * 0.54;
  const torusR = radius - tubeR;

  const tireWall = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, width * (isMoto ? 0.68 : 0.86), 30),
    mats.rubber
  );
  tireWall.rotation.z = Math.PI / 2;
  tireWall.castShadow = true;
  tireWall.receiveShadow = true;
  spin.add(tireWall);

  for (const s of [-1, 1]) {
    const shoulder = new THREE.Mesh(new THREE.TorusGeometry(torusR, tubeR * 0.92, 10, 28), mats.rubber);
    shoulder.rotation.y = Math.PI / 2;
    shoulder.position.x = s * (width * (isMoto ? 0.22 : 0.34));
    shoulder.scale.set(1, 1, isMoto ? 1.15 : 0.72);
    spin.add(shoulder);
  }

  if (isOffroad) {
    const lugCount = 16;
    const lugGeo = new THREE.BoxGeometry(width * 0.96, 0.036, 0.075);
    for (let i = 0; i < lugCount; i++) {
      const a = (i / lugCount) * Math.PI * 2;
      const lug = new THREE.Mesh(lugGeo, mats.rubber);
      lug.position.set(0, Math.cos(a) * (radius + 0.008), Math.sin(a) * (radius + 0.008));
      lug.rotation.x = a;
      spin.add(lug);
    }
  } else if (isSlick) {
    const stripeMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.45 });
    const stripe = new THREE.Mesh(new THREE.TorusGeometry(rimR + (radius - rimR) * 0.45, 0.011, 6, 32), stripeMat);
    stripe.rotation.y = Math.PI / 2;
    stripe.position.x = (side >= 0 ? 1 : -1) * (width * 0.49);
    spin.add(stripe);
  }

  const rimBarrel = new THREE.Mesh(
    new THREE.CylinderGeometry(rimR, rimR, width * 0.82, 24, 1, true),
    mats.darkMetal
  );
  rimBarrel.rotation.z = Math.PI / 2;
  spin.add(rimBarrel);

  const outerX = (side >= 0 ? 1 : -1) * (width * 0.37);
  const rimLip = new THREE.Mesh(new THREE.TorusGeometry(rimR * 0.96, 0.018, 8, 28), mats.alloy);
  rimLip.rotation.y = Math.PI / 2;
  rimLip.position.x = outerX;
  spin.add(rimLip);

  const hub = new THREE.Mesh(new THREE.CylinderGeometry(rimR * 0.24, rimR * 0.26, width * 0.44, 14), mats.alloy);
  hub.rotation.z = Math.PI / 2;
  hub.position.x = isMoto ? 0 : outerX * 0.45;
  spin.add(hub);

  const spokes = isMoto ? 6 : spokeCount;
  const spokeLen = rimR * 0.84;
  for (let i = 0; i < spokes; i++) {
    const a = (i / spokes) * Math.PI * 2;
    for (const spread of [-0.13, 0.13]) {
      const ang = a + spread;
      const spoke = new THREE.Mesh(
        new THREE.BoxGeometry(isMoto ? width * 0.18 : 0.026, spokeLen, isMoto ? 0.02 : 0.03),
        mats.alloy
      );
      spoke.position.set(
        isMoto ? 0 : outerX * 0.74,
        Math.cos(ang) * (spokeLen * 0.5),
        Math.sin(ang) * (spokeLen * 0.5)
      );
      spoke.rotation.x = ang;
      spin.add(spoke);
    }
  }

  // Drilled brake rotor + painted performance brake caliper visible behind spokes
  const rotorR = rimR * 0.78;
  const rotor = new THREE.Mesh(new THREE.CylinderGeometry(rotorR, rotorR, 0.022, 24), mats.chrome);
  rotor.rotation.z = Math.PI / 2;
  rotor.position.x = isMoto ? width * 0.32 : outerX * 0.24;
  spin.add(rotor);

  if (isMoto) {
    const rotorL = rotor.clone();
    rotorL.position.x = -width * 0.32;
    spin.add(rotorL);
  }

  const caliper = new THREE.Mesh(
    new THREE.BoxGeometry(0.068, rotorR * 0.64, rotorR * 0.38),
    mats.caliper
  );
  caliper.position.set(isMoto ? width * 0.34 : outerX * 0.28, rotorR * 0.28, -rotorR * 0.54);
  pivot.add(caliper);

  return { pivot, spin };
}

export function buildEngineAndBattery(
  ctx: BuilderContext,
  enginePos: [number, number, number],
  batteryPos: [number, number, number],
  scale = 1.0
): void {
  const { spec, mats, parts } = ctx;
  const eng = parts.engine;
  const bat = parts.battery;
  const [ex, ey, ez] = enginePos;
  const [bx, by, bz] = batteryPos;

  if (spec.engineType === 'electric') {
    const motorHousing = new THREE.Mesh(
      new THREE.CylinderGeometry(0.2 * scale, 0.2 * scale, 0.68 * scale, 18),
      mats.engineBlock
    );
    motorHousing.rotation.z = Math.PI / 2;
    motorHousing.position.set(ex, ey, ez);
    eng.add(motorHousing);

    addBox(eng, 0.52 * scale, 0.16 * scale, 0.42 * scale, mats.darkMetal, ex, ey + 0.19 * scale, ez);
    for (const s of [-0.12, 0.12]) {
      eng.add(
        makeTube(
          [
            [ex + s * scale, ey + 0.18 * scale, ez],
            [ex + s * scale, ey + 0.04 * scale, ez - 0.55 * scale],
            [bx + s * scale, by + 0.08, bz + 0.4],
          ],
          0.022 * scale,
          mats.spring,
          10
        )
      );
    }

    const packW = Math.min(spec.dims.width * 0.68, 1.35);
    const packL = spec.dims.wheelbase * 0.68;
    addBox(bat, packW, 0.13, packL, mats.batteryPack, bx, by, bz);
    for (let i = -3; i <= 3; i++) {
      addBox(bat, packW * 0.94, 0.03, 0.04, mats.darkMetal, bx, by + 0.075, bz + (i / 3.5) * (packL * 0.44));
    }
  } else {
    const isV = /V\d|W16|Flat/i.test(spec.engineDesc);
    const isBig = spec.specs.hp >= 650;
    const blkL = (isBig ? 0.82 : 0.64) * scale;
    const blkW = (isV ? 0.58 : 0.34) * scale;
    const blkH = 0.42 * scale;

    addBox(eng, blkW * 0.72, blkH * 0.65, blkL, mats.engineBlock, ex, ey, ez);

    if (isV) {
      for (const s of [-1, 1]) {
        const bank = new THREE.Mesh(
          new THREE.BoxGeometry(0.24 * scale, 0.26 * scale, blkL * 0.94),
          mats.darkMetal
        );
        bank.position.set(ex + s * 0.22 * scale, ey + 0.14 * scale, ez);
        bank.rotation.z = -s * 0.48;
        eng.add(bank);

        const cover = new THREE.Mesh(
          new THREE.BoxGeometry(0.20 * scale, 0.06 * scale, blkL * 0.90),
          mats.caliper
        );
        cover.position.set(ex + s * 0.27 * scale, ey + 0.26 * scale, ez);
        cover.rotation.z = -s * 0.48;
        eng.add(cover);

        eng.add(
          makeTube(
            [
              [ex + s * 0.34 * scale, ey + 0.06 * scale, ez + blkL * 0.32],
              [ex + s * 0.38 * scale, ey - 0.12 * scale, ez],
              [ex + s * 0.26 * scale, ey - 0.14 * scale, ez - blkL * 0.65],
            ],
            0.03 * scale,
            mats.chrome,
            10
          )
        );
      }
      addBox(eng, 0.32 * scale, 0.12 * scale, blkL * 0.84, mats.carbon, ex, ey + 0.32 * scale, ez);
    } else {
      addBox(eng, 0.28 * scale, 0.22 * scale, blkL * 0.95, mats.darkMetal, ex, ey + 0.2 * scale, ez);
      addBox(eng, 0.24 * scale, 0.06 * scale, blkL * 0.9, mats.caliper, ex, ey + 0.33 * scale, ez);
    }

    const tankW = Math.min(spec.dims.width * 0.46, 0.84);
    addBox(bat, tankW, 0.22 * scale, 0.58 * scale, mats.batteryPack, bx, by, bz);
    if (spec.engineType === 'hybrid') {
      addBox(bat, tankW * 0.72, 0.12 * scale, 0.46 * scale, mats.spring, bx, by + 0.17 * scale, bz);
    }
  }
}

export function buildFourWheelChassisAndSuspension(
  ctx: BuilderContext,
  opts: {
    trackFront: number;
    trackRear: number;
    frontZ: number;
    rearZ: number;
    isOffroad?: boolean;
    isF1?: boolean;
    spokeCount?: number;
  }
): void {
  const { spec, mats, parts, wheelNodes } = ctx;
  const { trackFront, trackRear, frontZ, rearZ, isOffroad = false, isF1 = false, spokeCount = 5 } = opts;
  const r = spec.dims.wheelRadius;
  const w = spec.dims.wheelWidth;
  const gc = spec.dims.groundClearance;

  const railSpan = Math.min(trackFront, trackRear) * 0.56;
  const frameLen = spec.dims.length * 0.74;
  const frameY = gc + 0.14;
  if (isOffroad) {
    for (const s of [-1, 1]) {
      addBox(parts.frame, 0.11, 0.16, frameLen, mats.darkMetal, s * (railSpan * 0.66), frameY, 0);
    }
    for (let i = -2; i <= 2; i++) {
      addBox(parts.frame, railSpan * 1.4, 0.10, 0.10, mats.darkMetal, 0, frameY, (i / 2.2) * (frameLen * 0.44));
    }
  } else {
    addBox(parts.frame, railSpan * 1.55, 0.08, frameLen, isF1 ? mats.carbon : mats.darkMetal, 0, gc + 0.06, 0);
    for (const s of [-1, 1]) {
      addBox(parts.frame, 0.10, 0.14, frameLen * 0.85, mats.darkMetal, s * railSpan * 0.80, gc + 0.12, 0);
    }
  }

  const driveshaft = new THREE.Mesh(
    new THREE.CylinderGeometry(0.042, 0.042, Math.abs(frontZ - rearZ), 10),
    mats.chrome
  );
  driveshaft.rotation.x = Math.PI / 2;
  driveshaft.position.set(0, r * 0.85, (frontZ + rearZ) * 0.5);
  parts.axles.add(driveshaft);

  for (const [zPos, trk] of [
    [frontZ, trackFront],
    [rearZ, trackRear],
  ] as Array<[number, number]>) {
    const axle = new THREE.Mesh(
      new THREE.CylinderGeometry(isOffroad ? 0.055 : 0.036, isOffroad ? 0.055 : 0.036, trk * 1.84, 12),
      mats.darkMetal
    );
    axle.rotation.z = Math.PI / 2;
    axle.position.set(0, r, zPos);
    parts.axles.add(axle);

    const diff = new THREE.Mesh(new THREE.SphereGeometry(isOffroad ? 0.14 : 0.10, 12, 10), mats.darkMetal);
    diff.position.set(0, r, zPos);
    parts.axles.add(diff);
  }

  const corners: Array<{ x: number; z: number; front: boolean; side: number }> = [
    { x: trackFront, z: frontZ, front: true, side: 1 },
    { x: -trackFront, z: frontZ, front: true, side: -1 },
    { x: trackRear, z: rearZ, front: false, side: 1 },
    { x: -trackRear, z: rearZ, front: false, side: -1 },
  ];

  for (const c of corners) {
    const builtW = buildDetailedWheel(r, w, mats, {
      isOffroad,
      isSlick: isF1,
      spokeCount,
      side: c.side,
    });
    builtW.pivot.position.set(c.x, r, c.z);
    parts.wheels.add(builtW.pivot);
    wheelNodes.push({
      pivot: builtW.pivot,
      spin: builtW.spin,
      localX: c.x,
      localZ: c.z,
      baseY: r,
      radius: r,
      front: c.front,
      side: c.side,
    });

    const innerX = c.side * (isF1 ? 0.28 : Math.abs(c.x) * 0.42);
    const outerX = c.x - c.side * (w * 0.42);
    for (const dy of [-0.07, 0.09]) {
      parts.suspension.add(
        makeTube(
          [
            [innerX, r + dy, c.z + 0.16],
            [outerX, r + dy * 0.65, c.z],
            [innerX, r + dy, c.z - 0.16],
          ],
          isF1 ? 0.02 : 0.022,
          isF1 ? mats.carbon : mats.darkMetal,
          6
        )
      );
    }

    const coilH = isOffroad ? 0.44 : 0.30;
    const coilX = THREE.MathUtils.lerp(innerX, outerX, 0.58);
    const coilY = r + coilH * 0.56;
    const damper = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, coilH, 8), mats.chrome);
    damper.position.set(coilX, coilY, c.z);
    damper.rotation.z = c.side * 0.22;
    parts.suspension.add(damper);

    const spring = new THREE.Mesh(
      makeHelixGeometry(isOffroad ? 0.062 : 0.048, coilH * 0.78, isOffroad ? 7 : 5, 0.011),
      mats.spring
    );
    spring.position.set(coilX, coilY, c.z);
    spring.rotation.z = c.side * 0.22;
    parts.suspension.add(spring);
  }
}
