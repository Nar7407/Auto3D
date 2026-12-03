import * as THREE from 'three';
import {
  addBox,
  buildDetailedWheel,
  makeHelixGeometry,
  makeTube,
  type BuilderContext,
} from './builderUtils';
import { createSculptedMotoShell } from './createLoftedBody';

export function buildSportBike(ctx: BuilderContext): void {
  const { spec, mats, parts, wheelNodes } = ctx;
  const { wheelbase: WB, wheelRadius: r, wheelWidth: ww } = spec.dims;

  const isSuperbike = spec.subVariant === 'superbike';
  const isNaked = spec.subVariant === 'naked';
  const isAdventure = spec.subVariant === 'adventure';
  const isDirt = spec.subVariant === 'dirt';

  const frontZ = WB * 0.5;
  const rearZ = -WB * 0.5;

  // 1. Open Multi-Spoke Wheels with Drilled Brake Rotors & Radial Calipers
  const frontR = r * (isDirt ? 1.06 : 1.0);
  const frontW = buildDetailedWheel(frontR, ww * (isDirt ? 0.72 : 0.84), mats, {
    isMoto: true,
    isOffroad: isDirt || isAdventure,
    spokeCount: 6,
  });
  frontW.pivot.position.set(0, frontR, frontZ);
  parts.wheels.add(frontW.pivot);
  wheelNodes.push({
    pivot: frontW.pivot,
    spin: frontW.spin,
    localX: 0,
    localZ: frontZ,
    baseY: frontR,
    radius: frontR,
    front: true,
    side: 0,
  });

  const rearW = buildDetailedWheel(r, ww * (isSuperbike ? 1.18 : 1.0), mats, {
    isMoto: true,
    isOffroad: isDirt || isAdventure,
    spokeCount: 6,
  });
  rearW.pivot.position.set(0, r, rearZ);
  parts.wheels.add(rearW.pivot);
  wheelNodes.push({
    pivot: rearW.pivot,
    spin: rearW.spin,
    localX: 0,
    localZ: rearZ,
    baseY: r,
    radius: r,
    front: false,
    side: 0,
  });

  // Rear Drive Sprocket + Roller Chain
  const sprocket = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.42, r * 0.42, 0.018, 22), mats.alloy);
  sprocket.rotation.z = Math.PI / 2;
  sprocket.position.set(ww * 0.56, r, rearZ);
  parts.axles.add(sprocket);
  parts.axles.add(
    makeTube(
      [
        [ww * 0.56, r + r * 0.38, rearZ],
        [ww * 0.44, r + 0.14, -0.05],
        [ww * 0.44, r - 0.04, -0.05],
        [ww * 0.56, r - r * 0.38, rearZ],
      ],
      0.014,
      mats.darkMetal,
      16
    )
  );

  // 2. Inverted Gold Forks, Billet Triple Clamps & Cast Twin-Spar Swingarm
  const headZ = frontZ - (isDirt ? 0.30 : 0.24);
  const headY = isAdventure ? 1.02 : isDirt ? 1.04 : 0.88;
  for (const s of [-1, 1]) {
    parts.axles.add(
      makeTube(
        [
          [s * 0.11, headY, headZ],
          [s * 0.11, r + 0.14, frontZ - 0.06],
        ],
        0.028,
        mats.goldFork,
        8
      )
    );
    parts.axles.add(
      makeTube(
        [
          [s * 0.11, r + 0.18, frontZ - 0.05],
          [s * 0.11, frontR, frontZ],
        ],
        0.021,
        mats.chrome,
        6
      )
    );
    // Curved aluminum twin-spar swingarm
    parts.axles.add(
      makeTube(
        [
          [s * 0.13, r + 0.10, -0.14],
          [s * 0.16, r + 0.04, (rearZ - 0.14) * 0.5],
          [s * (ww * 0.58), r, rearZ],
        ],
        0.032,
        mats.alloy,
        12
      )
    );
  }
  addBox(parts.axles, 0.27, 0.035, 0.08, mats.darkMetal, 0, headY, headZ);
  addBox(parts.axles, 0.27, 0.035, 0.08, mats.darkMetal, 0, headY - 0.18, headZ + 0.06);

  // Rear Monoshock Coil Spring & Reservoir
  const shock = new THREE.Mesh(makeHelixGeometry(0.042, 0.26, 6, 0.01), mats.spring);
  shock.position.set(0, r + 0.22, -0.26);
  shock.rotation.x = 0.55;
  parts.suspension.add(shock);
  const shockRod = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.30, 8), mats.chrome);
  shockRod.position.set(0, r + 0.22, -0.26);
  shockRod.rotation.x = 0.55;
  parts.suspension.add(shockRod);

  // 3. Curved Tubular Trellis Frame (CatmullRomCurve3 + TubeGeometry) + Tail Subframe
  const frameColorMat =
    spec.make === 'KTM' || spec.make === 'Ducati' || spec.visualDNA.internalLayout.enginePosition === 'l-twin-trellis'
      ? mats.caliper
      : mats.darkMetal;
  for (const s of [-1, 1]) {
    parts.frame.add(
      makeTube(
        [
          [s * 0.07, headY - 0.04, headZ - 0.04],
          [s * 0.16, 0.74, 0.12],
          [s * 0.14, r + 0.12, -0.14],
        ],
        0.02,
        frameColorMat,
        14
      )
    );
    parts.frame.add(
      makeTube(
        [
          [s * 0.07, headY - 0.20, headZ + 0.02],
          [s * 0.15, 0.54, 0.06],
          [s * 0.14, r + 0.12, -0.14],
        ],
        0.018,
        frameColorMat,
        14
      )
    );
    parts.frame.add(
      makeTube(
        [
          [s * 0.15, 0.70, 0.10],
          [s * 0.15, 0.54, 0.06],
          [s * 0.08, headY - 0.06, headZ - 0.04],
        ],
        0.012,
        frameColorMat,
        8
      )
    );
    parts.frame.add(
      makeTube(
        [
          [s * 0.13, 0.68, -0.14],
          [s * 0.10, isSuperbike ? 0.90 : 0.85, rearZ - 0.08],
        ],
        0.016,
        mats.alloy,
        10
      )
    );
  }

  // 4. Cylindrical Finned Engine Block + Curved Exhaust Headers Sweeping Into Angled Muffler
  const crank = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.30, 16), mats.engineBlock);
  crank.rotation.z = Math.PI / 2;
  crank.position.set(0, r + 0.09, 0.05);
  parts.engine.add(crank);

  const cylCount = spec.visualDNA.internalLayout.cylinderCount === 'Single' ? 1 : 4;
  for (let c = 0; c < cylCount; c++) {
    const cx = cylCount === 1 ? 0 : (c - 1.5) * 0.075;
    const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.24, 12), mats.darkMetal);
    cyl.position.set(cx, r + 0.24, 0.13);
    cyl.rotation.x = 0.35;
    parts.engine.add(cyl);
    for (let f = 0; f < 4; f++) {
      const fin = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.008, 12), mats.alloy);
      fin.position.set(cx, r + 0.17 + f * 0.04, 0.10 + f * 0.015);
      fin.rotation.x = 0.35;
      parts.engine.add(fin);
    }
    // Curved exhaust header sweeping down & aft
    parts.engine.add(
      makeTube(
        [
          [cx, r + 0.26, 0.24],
          [cx * 0.8 + 0.08, r + 0.05, 0.28],
          [0.14, r - 0.06, 0.06],
          [0.18, r - 0.04, -0.18],
        ],
        0.018,
        mats.chrome,
        14
      )
    );
  }

  // Curved radiator ahead of engine
  addBox(parts.engine, 0.31, 0.26, 0.045, mats.alloy, 0, r + 0.27, 0.36, 0.28, 0, 0);

  // Upswept Titanium / Carbon Exhaust Pipe & Angled GP Muffler
  const isUnderseat = spec.visualDNA.sideDesign.exhaustLayout === 'twin-underseat-bike';
  if (isUnderseat) {
    for (const s of [-1, 1]) {
      parts.engine.add(
        makeTube(
          [
            [s * 0.12, r - 0.04, -0.12],
            [s * 0.14, r + 0.34, rearZ + 0.20],
            [s * 0.09, r + 0.48, rearZ - 0.16],
          ],
          0.024,
          mats.chrome,
          14
        )
      );
      const can = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.032, 0.24, 14), mats.carbon);
      can.rotation.x = Math.PI / 2 - 0.22;
      can.position.set(s * 0.09, r + 0.50, rearZ - 0.20);
      parts.engine.add(can);
    }
  } else {
    parts.engine.add(
      makeTube(
        [
          [0.18, r - 0.04, -0.18],
          [0.21, isDirt ? r + 0.42 : r + 0.18, rearZ + 0.05],
        ],
        0.026,
        mats.chrome,
        12
      )
    );
    const muffler = new THREE.Mesh(
      new THREE.CylinderGeometry(0.052, 0.038, 0.36, 16),
      isSuperbike ? mats.carbon : mats.chrome
    );
    muffler.rotation.x = Math.PI / 2 - (isDirt ? 0.14 : 0.38);
    muffler.position.set(0.22, isDirt ? r + 0.46 : r + 0.25, rearZ - 0.05);
    parts.engine.add(muffler);
  }

  // 5. Smooth Spline-Lofted Knee-Indented Sculpted Fuel Tank (Zero Rectangular Box!)
  const tankMaxW = isDirt ? 0.13 : isAdventure ? 0.22 : 0.20;
  const tankGeo = createSculptedMotoShell([
    { z: headZ - 0.02, bottomY: 0.72, topY: 0.85, bottomHalfW: 0.07, midHalfW: 0.11, topHalfW: 0.08, crownLift: 0.03 },
    { z: 0.26, bottomY: 0.68, topY: isAdventure ? 1.07 : 0.99, bottomHalfW: 0.13, midHalfW: tankMaxW, topHalfW: tankMaxW * 0.72, crownLift: 0.05 },
    { z: 0.04, bottomY: 0.67, topY: isAdventure ? 1.04 : 0.95, bottomHalfW: 0.12, midHalfW: tankMaxW * 0.96, topHalfW: tankMaxW * 0.65, sideScallop: 0.04, crownLift: 0.045 },
    { z: -0.16, bottomY: 0.68, topY: 0.82, bottomHalfW: 0.09, midHalfW: 0.12, topHalfW: 0.09, sideScallop: 0.03, crownLift: 0.025 },
  ]);
  const tankMesh = new THREE.Mesh(tankGeo, mats.paint);
  tankMesh.castShadow = true;
  parts.battery.add(tankMesh);

  // 6. Contoured Rider Saddle, Handlebars, TFT Dash & Slim Mirrors
  const seatGeo = createSculptedMotoShell([
    { z: -0.14, bottomY: 0.72, topY: isDirt ? 0.88 : 0.79, bottomHalfW: 0.10, midHalfW: 0.12, topHalfW: 0.10, crownLift: 0.015 },
    { z: -0.36, bottomY: 0.72, topY: isDirt ? 0.88 : 0.79, bottomHalfW: 0.12, midHalfW: 0.14, topHalfW: 0.12, crownLift: 0.015 },
    { z: -0.54, bottomY: 0.74, topY: isDirt ? 0.91 : 0.84, bottomHalfW: 0.09, midHalfW: 0.11, topHalfW: 0.09, crownLift: 0.015 },
  ]);
  parts.cabin.add(new THREE.Mesh(seatGeo, mats.interior));

  const barWidth = isSuperbike ? 0.30 : isAdventure ? 0.44 : 0.40;
  const barY = isSuperbike ? headY - 0.04 : headY + 0.09;
  for (const s of [-1, 1]) {
    parts.cabin.add(
      makeTube(
        [
          [s * 0.08, barY, headZ - 0.02],
          [s * barWidth, barY - (isSuperbike ? 0.05 : -0.02), headZ - (isSuperbike ? 0.11 : 0.07)],
        ],
        0.015,
        mats.darkMetal,
        6
      )
    );
    addBox(parts.cabin, 0.12, 0.034, 0.034, mats.rubber, s * (barWidth - 0.04), barY - (isSuperbike ? 0.045 : -0.015), headZ - (isSuperbike ? 0.10 : 0.065));
  }
  addBox(parts.cabin, 0.15, 0.09, 0.03, mats.secondary, 0, headY + 0.07, headZ + 0.07, -0.45, 0, 0);

  // 7. Smooth Spline-Lofted Aerodynamic Nose Fairing + Tapered Tail Section
  if (isSuperbike) {
    const fairingGeo = createSculptedMotoShell([
      { z: frontZ + 0.12, bottomY: 0.66, topY: 0.79, bottomHalfW: 0.04, midHalfW: 0.08, topHalfW: 0.05, crownLift: 0.02 },
      { z: headZ + 0.14, bottomY: r + 0.10, topY: 0.96, bottomHalfW: 0.12, midHalfW: 0.21, topHalfW: 0.16, crownLift: 0.04 },
      { z: 0.26, bottomY: r - 0.02, topY: 0.84, bottomHalfW: 0.14, midHalfW: 0.22, topHalfW: 0.17, sideScallop: 0.03, crownLift: 0.03 },
      { z: 0.04, bottomY: r - 0.04, topY: 0.70, bottomHalfW: 0.11, midHalfW: 0.16, topHalfW: 0.12, crownLift: 0.02 },
    ]);
    const fairingMesh = new THREE.Mesh(fairingGeo, mats.paint);
    fairingMesh.castShadow = true;
    parts.body.add(fairingMesh);

    // Curved aero bubble windscreen
    const screenGeo = createSculptedMotoShell([
      { z: headZ + 0.18, bottomY: 0.88, topY: 0.96, bottomHalfW: 0.14, midHalfW: 0.15, topHalfW: 0.12, crownLift: 0.03 },
      { z: headZ - 0.02, bottomY: 0.98, topY: 1.12, bottomHalfW: 0.13, midHalfW: 0.13, topHalfW: 0.10, crownLift: 0.04 },
      { z: headZ - 0.14, bottomY: 1.06, topY: 1.14, bottomHalfW: 0.09, midHalfW: 0.09, topHalfW: 0.06, crownLift: 0.02 },
    ]);
    parts.body.add(new THREE.Mesh(screenGeo, mats.glass));

    // Twin Aggressive / Asymmetrical Superbike LED Headlights + MotoGP Carbon Winglets
    const isAsym = spec.visualDNA.frontDesign.headlightStyle === 'twin-asymmetrical-bike' && spec.make === 'BMW';
    for (const s of [-1, 1]) {
      addBox(
        parts.body,
        isAsym && s < 0 ? 0.09 : 0.12,
        isAsym && s < 0 ? 0.045 : 0.034,
        0.06,
        mats.headlight,
        s * 0.095,
        0.76,
        frontZ + 0.09,
        0,
        s * 0.26,
        -s * 0.16
      );
      // Carbon MotoGP aero winglets
      addBox(parts.aero, 0.17, 0.018, 0.15, mats.carbon, s * 0.25, 0.72, headZ + 0.06, 0.14, s * 0.18, -s * 0.12);
    }
  } else if (isNaked) {
    const maskGeo = createSculptedMotoShell([
      { z: headZ + 0.20, bottomY: headY - 0.16, topY: headY + 0.02, bottomHalfW: 0.06, midHalfW: 0.11, topHalfW: 0.08, crownLift: 0.02 },
      { z: headZ + 0.06, bottomY: headY - 0.18, topY: headY + 0.06, bottomHalfW: 0.10, midHalfW: 0.13, topHalfW: 0.11, crownLift: 0.025 },
    ]);
    parts.body.add(new THREE.Mesh(maskGeo, mats.paint));
    for (const s of [-1, 1]) {
      addBox(parts.body, 0.075, 0.045, 0.04, mats.headlight, s * 0.06, headY - 0.07, headZ + 0.21);
      addBox(parts.body, 0.045, 0.22, 0.26, mats.paint, s * 0.19, 0.74, 0.26, 0.2, s * 0.18, 0);
    }
    addBox(parts.aero, 0.22, 0.10, 0.42, mats.carbon, 0, r - 0.04, 0.08);
  } else if (isAdventure) {
    const beakGeo = createSculptedMotoShell([
      { z: frontZ + 0.10, bottomY: 0.78, topY: 0.84, bottomHalfW: 0.05, midHalfW: 0.08, topHalfW: 0.06, crownLift: 0.02 },
      { z: headZ + 0.08, bottomY: 0.84, topY: 1.02, bottomHalfW: 0.14, midHalfW: 0.18, topHalfW: 0.15, crownLift: 0.03 },
    ]);
    parts.body.add(new THREE.Mesh(beakGeo, mats.paint));
    addBox(parts.body, 0.30, 0.34, 0.028, mats.glass, 0, 1.24, headZ + 0.08, -0.35, 0, 0);
    addBox(parts.body, 0.20, 0.09, 0.08, mats.headlight, 0, 0.96, headZ + 0.19);
    addBox(parts.aero, 0.28, 0.10, 0.46, mats.alloy, 0, r - 0.03, 0.08);
    for (const s of [-1, 1]) {
      addBox(parts.aero, 0.18, 0.32, 0.42, mats.alloy, s * 0.28, 0.70, rearZ + 0.06);
    }
  } else {
    addBox(parts.body, 0.16, 0.035, 0.46, mats.paint, 0, frontR * 2 + 0.16, frontZ - 0.04, -0.08, 0, 0);
    addBox(parts.body, 0.22, 0.24, 0.04, mats.paint, 0, headY + 0.02, headZ + 0.10, -0.25, 0, 0);
  }

  // Front mudguard (street bikes)
  if (!isDirt) {
    const fender = new THREE.Mesh(
      new THREE.CylinderGeometry(frontR + 0.032, frontR + 0.032, ww * 0.94, 18, 1, true, -0.7, 1.4),
      mats.carbon
    );
    fender.rotation.z = Math.PI / 2;
    fender.position.set(0, frontR, frontZ);
    parts.body.add(fender);
  }

  // Smooth Spline-Lofted Slim Tapered Tail Section + LED Taillight
  const tailGeo = createSculptedMotoShell([
    { z: -0.44, bottomY: 0.76, topY: isDirt ? 0.91 : 0.87, bottomHalfW: 0.11, midHalfW: 0.13, topHalfW: 0.10, crownLift: 0.02 },
    { z: rearZ + 0.04, bottomY: 0.82, topY: isDirt ? 0.95 : 0.94, bottomHalfW: 0.08, midHalfW: 0.10, topHalfW: 0.08, crownLift: 0.02 },
    { z: rearZ - 0.28, bottomY: 0.88, topY: isDirt ? 0.97 : 0.96, bottomHalfW: 0.035, midHalfW: 0.045, topHalfW: 0.03, crownLift: 0.01 },
  ]);
  const tailMesh = new THREE.Mesh(tailGeo, mats.paint);
  tailMesh.castShadow = true;
  parts.aero.add(tailMesh);
  addBox(parts.aero, 0.10, 0.032, 0.04, mats.taillight, 0, isDirt ? 0.94 : 0.92, rearZ - 0.30);
}
