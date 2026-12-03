import * as THREE from 'three';

export interface SplineCrossSection {
  z: number;
  bottomY: number;
  topY: number;
  bottomHalfW: number;
  midHalfW: number;
  topHalfW: number;
  midYFrac?: number;
  crownLift?: number;
  sideScallop?: number; // Indents mid-door waist cleanly for hypercar/sports side intakes
}

export interface WheelCutoutSpec {
  z: number;
  centerY: number;
  radius: number;
}

function catmullRom(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

/**
 * Generates a smooth, double-curved automotive body BufferGeometry by Catmull-Rom
 * spline-interpolating 16+ contoured cross-section stations along the Z-axis.
 * Automatically carves semicircular open wheel-well cutouts into the lower side sill
 * so wheels, multi-spoke rims, drilled brake discs, and calipers stay 100% unobstructed.
 */
export function createSplineLoftedBody(
  controlStations: SplineCrossSection[],
  opts: {
    subdivisionsPerSpan?: number;
    wheelCutouts?: WheelCutoutSpec[];
    taperEnds?: boolean;
  } = {}
): THREE.BufferGeometry {
  const { subdivisionsPerSpan = 3, wheelCutouts = [], taperEnds = true } = opts;
  const nCtrl = controlStations.length;
  const dense: SplineCrossSection[] = [];

  for (let i = 0; i < nCtrl - 1; i++) {
    const s0 = controlStations[Math.max(0, i - 1)];
    const s1 = controlStations[i];
    const s2 = controlStations[i + 1];
    const s3 = controlStations[Math.min(nCtrl - 1, i + 2)];

    const steps = i === nCtrl - 2 ? subdivisionsPerSpan + 1 : subdivisionsPerSpan;
    for (let k = 0; k < steps; k++) {
      const t = k / subdivisionsPerSpan;
      const z = THREE.MathUtils.lerp(s1.z, s2.z, t);
      const bottomY = catmullRom(s0.bottomY, s1.bottomY, s2.bottomY, s3.bottomY, t);
      const topY = Math.max(bottomY + 0.03, catmullRom(s0.topY, s1.topY, s2.topY, s3.topY, t));
      const bottomHalfW = Math.max(0.02, catmullRom(s0.bottomHalfW, s1.bottomHalfW, s2.bottomHalfW, s3.bottomHalfW, t));
      const midHalfW = Math.max(0.03, catmullRom(s0.midHalfW, s1.midHalfW, s2.midHalfW, s3.midHalfW, t));
      const topHalfW = Math.max(0.02, catmullRom(s0.topHalfW, s1.topHalfW, s2.topHalfW, s3.topHalfW, t));
      const midYFrac = THREE.MathUtils.clamp(
        catmullRom(s0.midYFrac ?? 0.56, s1.midYFrac ?? 0.56, s2.midYFrac ?? 0.56, s3.midYFrac ?? 0.56, t),
        0.25,
        0.82
      );
      const crownLift = Math.max(
        0,
        catmullRom(s0.crownLift ?? 0.04, s1.crownLift ?? 0.04, s2.crownLift ?? 0.04, s3.crownLift ?? 0.04, t)
      );
      const sideScallop = Math.max(
        0,
        catmullRom(s0.sideScallop ?? 0, s1.sideScallop ?? 0, s2.sideScallop ?? 0, s3.sideScallop ?? 0, t)
      );

      dense.push({
        z,
        bottomY,
        topY,
        bottomHalfW,
        midHalfW,
        topHalfW,
        midYFrac,
        crownLift,
        sideScallop,
      });
    }
  }

  // 14 smooth profile points around each cross-section ring (elliptical/tumblehome contour)
  const RING_PTS = 14;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const zFirst = dense[0].z;
  const zLast = dense[dense.length - 1].z;
  const zSpan = Math.max(0.01, Math.abs(zFirst - zLast));

  for (let s = 0; s < dense.length; s++) {
    const st = dense[s];
    const h = Math.max(0.02, st.topY - st.bottomY);
    const mf = st.midYFrac ?? 0.56;
    const crown = st.crownLift ?? 0.04;
    const scallop = st.sideScallop ?? 0;

    // Check semicircular wheel-well cutouts at this Z coordinate!
    // Lift the lower sill and pinch the inner wheel-well recess cleanly above the tire
    let archLift = 0;
    let archPinch = 1.0;
    for (let w = 0; w < wheelCutouts.length; w++) {
      const wc = wheelCutouts[w];
      const dz = st.z - wc.z;
      const cutR = wc.radius * 1.14;
      if (Math.abs(dz) < cutR) {
        const semicircleY = wc.centerY + Math.sqrt(Math.max(0, cutR * cutR - dz * dz));
        const neededLift = Math.max(0, semicircleY - st.bottomY);
        if (neededLift > archLift) {
          archLift = neededLift;
          // Slightly recess lower side width around wheel opening so tire & caliper are 100% open
          const proximity = 1 - Math.abs(dz) / cutR;
          archPinch = Math.min(archPinch, 1.0 - proximity * 0.38);
        }
      }
    }

    const sillY = Math.min(st.topY - 0.04, st.bottomY + archLift);
    const lowY = THREE.MathUtils.lerp(sillY, st.topY, 0.25);
    const midY = Math.max(lowY + 0.01, st.bottomY + h * mf);
    const upperSideY = THREE.MathUtils.lerp(midY, st.topY, 0.62);
    const shoulderY = st.topY - h * 0.04;

    const wBot = st.bottomHalfW * archPinch;
    const wLow = THREE.MathUtils.lerp(st.bottomHalfW, st.midHalfW, 0.68) * archPinch;
    const wMid = Math.max(0.04, (st.midHalfW - scallop) * (archLift > 0.02 ? THREE.MathUtils.lerp(1, archPinch, 0.45) : 1));
    const wUpper = THREE.MathUtils.lerp(wMid, st.topHalfW, 0.45);
    const wTop = st.topHalfW;
    const wCrownMid = wTop * 0.52;

    const ring: Array<[number, number, number]> = [
      [0, st.bottomY, st.z], // 0: underbody center
      [-wBot * 0.86, sillY + 0.01, st.z], // 1: lower sill R
      [-wLow, lowY, st.z], // 2: lower door R
      [-wMid, midY, st.z], // 3: mid fender/waist R
      [-wUpper, upperSideY, st.z], // 4: upper fender R
      [-wTop, shoulderY, st.z], // 5: beltline shoulder R
      [-wCrownMid, st.topY + crown * 0.72, st.z], // 6: hood/roof crown R
      [0, st.topY + crown, st.z], // 7: top centerline
      [wCrownMid, st.topY + crown * 0.72, st.z], // 8: hood/roof crown L
      [wTop, shoulderY, st.z], // 9: beltline shoulder L
      [wUpper, upperSideY, st.z], // 10: upper fender L
      [wMid, midY, st.z], // 11: mid fender/waist L
      [wLow, lowY, st.z], // 12: lower door L
      [wBot * 0.86, sillY + 0.01, st.z], // 13: lower sill L
    ];

    const vCoord = Math.abs(st.z - zFirst) / zSpan;
    for (let i = 0; i < RING_PTS; i++) {
      const [x, y, z] = ring[i];
      positions.push(x, y, z);
      uvs.push(i / RING_PTS, vCoord);
    }
  }

  for (let s = 0; s < dense.length - 1; s++) {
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

  // Smooth rounded nose cap (station 0)
  const fCenterIdx = positions.length / 3;
  const st0 = dense[0];
  const noseBulge = taperEnds ? 0.05 : 0.015;
  positions.push(0, (st0.bottomY + st0.topY) * 0.5, st0.z + noseBulge);
  uvs.push(0.5, 0);
  for (let i = 0; i < RING_PTS; i++) {
    const next = (i + 1) % RING_PTS;
    indices.push(fCenterIdx, i, next);
  }

  // Smooth rounded tail cap (last station)
  const bCenterIdx = positions.length / 3;
  const stLast = dense[dense.length - 1];
  const rLast = (dense.length - 1) * RING_PTS;
  const tailBulge = taperEnds ? 0.035 : 0.015;
  positions.push(0, (stLast.bottomY + stLast.topY) * 0.5, stLast.z - tailBulge);
  uvs.push(0.5, 1);
  for (let i = 0; i < RING_PTS; i++) {
    const next = (i + 1) % RING_PTS;
    indices.push(bCenterIdx, rLast + next, rLast + i);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Adds a sleek, thin-walled open fender arch eyebrow lip above a tire opening
 * (TorusGeometry half-ring ONLY — ZERO solid cylinder or disc ever covering the wheel).
 */
export function addOpenFenderArchLip(
  parent: THREE.Object3D,
  opts: {
    x: number;
    y: number;
    z: number;
    radius: number;
    width: number;
    side: number;
    mat: THREE.Material;
    tubeRadius?: number;
    bolted?: boolean;
    boltMat?: THREE.Material;
  }
): void {
  const { x, y, z, radius, width, side, mat, tubeRadius = 0.044, bolted = false, boltMat } = opts;
  const archR = radius * 1.15;

  const lip = new THREE.Mesh(
    new THREE.TorusGeometry(archR, tubeRadius, 10, 26, Math.PI),
    mat
  );
  lip.rotation.y = Math.PI / 2;
  lip.position.set(x + side * (width * 0.44), y, z);
  lip.castShadow = true;
  parent.add(lip);

  if (bolted && boltMat) {
    for (let i = 1; i <= 5; i++) {
      const a = (i / 6) * Math.PI;
      const rivet = new THREE.Mesh(new THREE.SphereGeometry(0.014, 6, 6), boltMat);
      rivet.position.set(
        x + side * (width * 0.44 + tubeRadius * 0.82),
        y + Math.sin(a) * (archR + tubeRadius * 0.2),
        z + Math.cos(a) * (archR + tubeRadius * 0.2)
      );
      parent.add(rivet);
    }
  }
}

/**
 * Creates a smooth organic motorcycle aerodynamic fairing or knee-indented sculpted fuel tank.
 */
export function createSculptedMotoShell(stations: SplineCrossSection[]): THREE.BufferGeometry {
  return createSplineLoftedBody(stations, {
    subdivisionsPerSpan: 3,
    taperEnds: true,
  });
}
