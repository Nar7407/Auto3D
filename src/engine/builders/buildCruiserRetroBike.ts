import * as THREE from 'three';
import {
  addBox,
  buildDetailedWheel,
  makeHelixGeometry,
  makeTube,
  type BuilderContext,
} from './builderUtils';
import { createSculptedMotoShell } from './createLoftedBody';

export function buildCruiserRetroBike(ctx: BuilderContext): void {
  const { spec, mats, parts, wheelNodes } = ctx;
  const { wheelbase: WB, wheelRadius: r, wheelWidth: ww } = spec.dims;

  const isCruiser = spec.subVariant === 'cruiser';
  const frontZ = WB * 0.5;
  const rearZ = -WB * 0.5;

  // 1. Open Radial-Spoke Chrome/Alloy Wheels with Drilled Rotors
  const frontW = buildDetailedWheel(r, ww * (isCruiser ? 0.85 : 0.88), mats, {
    isMoto: true,
    spokeCount: isCruiser ? 8 : 10,
  });
  frontW.pivot.position.set(0, r, frontZ);
  parts.wheels.add(frontW.pivot);
  wheelNodes.push({
    pivot: frontW.pivot,
    spin: frontW.spin,
    localX: 0,
    localZ: frontZ,
    baseY: r,
    radius: r,
    front: true,
    side: 0,
  });

  const rearR = r * (isCruiser ? 0.96 : 1.0);
  const rearW = buildDetailedWheel(rearR, ww * (isCruiser ? 1.32 : 1.0), mats, {
    isMoto: true,
    spokeCount: isCruiser ? 8 : 10,
  });
  rearW.pivot.position.set(0, rearR, rearZ);
  parts.wheels.add(rearW.pivot);
  wheelNodes.push({
    pivot: rearW.pivot,
    spin: rearW.spin,
    localX: 0,
    localZ: rearZ,
    baseY: rearR,
    radius: rearR,
    front: false,
    side: 0,
  });

  // 2. Raked Chrome Forks & Curved Double-Cradle Tubular Frame
  const rakeBack = isCruiser ? 0.42 : 0.28;
  const headZ = frontZ - rakeBack;
  const headY = isCruiser ? 0.88 : 0.92;

  for (const s of [-1, 1]) {
    parts.axles.add(
      makeTube(
        [
          [s * 0.115, headY + 0.04, headZ],
          [s * 0.115, r, frontZ],
        ],
        0.025,
        mats.chrome,
        10
      )
    );
    parts.axles.add(
      makeTube(
        [
          [s * 0.115, headY - 0.02, headZ + 0.02],
          [s * 0.115, headY - 0.24, headZ + rakeBack * 0.42],
        ],
        0.032,
        isCruiser ? mats.chrome : mats.secondary,
        6
      )
    );

    parts.frame.add(
      makeTube(
        [
          [s * 0.06, headY - 0.05, headZ - 0.04],
          [s * 0.14, 0.72, 0.08],
          [s * 0.14, isCruiser ? 0.56 : 0.68, -0.26],
          [s * 0.13, r + 0.02, -0.22],
          [s * 0.14, r - 0.14, 0.20],
          [s * 0.07, headY - 0.20, headZ + 0.02],
        ],
        0.02,
        mats.darkMetal,
        22
      )
    );

    parts.axles.add(
      makeTube(
        [
          [s * 0.14, rearR, -0.20],
          [s * (ww * 0.68), rearR, rearZ],
        ],
        0.024,
        mats.darkMetal,
        8
      )
    );

    const shockX = s * 0.17;
    const shockMidZ = rearZ + 0.16;
    const shockY = rearR + 0.20;
    const spring = new THREE.Mesh(makeHelixGeometry(0.036, 0.28, 7, 0.0085), mats.chrome);
    spring.position.set(shockX, shockY, shockMidZ);
    spring.rotation.x = isCruiser ? 0.48 : 0.30;
    parts.suspension.add(spring);

    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.32, 8), mats.darkMetal);
    rod.position.set(shockX, shockY, shockMidZ);
    rod.rotation.x = isCruiser ? 0.48 : 0.30;
    parts.suspension.add(rod);
  }

  // 3. Exposed Air-Cooled Finned V-Twin / Retro Engine + Swept Chrome Pipes
  const cylAngles = isCruiser || spec.visualDNA.internalLayout.cylinderCount === 'V-Twin' ? [-0.42, 0.42] : [0.06];
  const crank = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.30, 16), mats.chrome);
  crank.rotation.z = Math.PI / 2;
  crank.position.set(0, r + 0.04, 0.04);
  parts.engine.add(crank);

  for (const ang of cylAngles) {
    const cylGroup = new THREE.Group();
    cylGroup.position.set(0, r + 0.14, 0.04);
    cylGroup.rotation.x = ang;
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.28, 14), mats.darkMetal);
    barrel.position.y = 0.14;
    cylGroup.add(barrel);
    for (let f = 0; f < 7; f++) {
      const fin = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.125, 0.012, 16), mats.chrome);
      fin.position.y = 0.05 + f * 0.032;
      cylGroup.add(fin);
    }
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.06, 0.16), mats.chrome);
    head.position.y = 0.29;
    cylGroup.add(head);
    parts.engine.add(cylGroup);
  }

  for (const s of [-1, 1]) {
    parts.engine.add(
      makeTube(
        [
          [s * 0.13, r + 0.24, 0.20],
          [s * 0.20, r - 0.08, 0.16],
          [s * 0.22, r - 0.08, rearZ - 0.18],
        ],
        0.026,
        mats.chrome,
        16
      )
    );
    const pipeTip = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.032, 0.42, 14), mats.chrome);
    pipeTip.rotation.x = Math.PI / 2;
    pipeTip.position.set(s * 0.22, r - 0.08, rearZ - 0.16);
    parts.engine.add(pipeTip);
  }

  // 4. Smooth Spline-Lofted Teardrop Sculpted Fuel Tank (Zero Boxy Slab!)
  const tankGeo = createSculptedMotoShell([
    { z: headZ - 0.02, bottomY: 0.74, topY: 0.85, bottomHalfW: 0.07, midHalfW: 0.12, topHalfW: 0.08, crownLift: 0.03 },
    { z: 0.28, bottomY: 0.69, topY: 0.96, bottomHalfW: 0.14, midHalfW: 0.21, topHalfW: 0.14, crownLift: 0.055 },
    { z: 0.04, bottomY: 0.66, topY: 0.91, bottomHalfW: 0.13, midHalfW: 0.19, topHalfW: 0.12, sideScallop: 0.03, crownLift: 0.045 },
    { z: -0.16, bottomY: 0.64, topY: 0.74, bottomHalfW: 0.08, midHalfW: 0.10, topHalfW: 0.07, crownLift: 0.02 },
  ]);
  const tank = new THREE.Mesh(tankGeo, mats.paint);
  tank.castShadow = true;
  parts.battery.add(tank);

  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.02, 14), mats.chrome);
  cap.position.set(0, 0.99, 0.22);
  parts.battery.add(cap);

  // 5. Sculpted Cruiser Saddle / Retro Bench + Wide Swept Chrome Handlebars
  const seatGeo = createSculptedMotoShell(
    isCruiser
      ? [
          { z: -0.14, bottomY: 0.60, topY: 0.69, bottomHalfW: 0.11, midHalfW: 0.14, topHalfW: 0.12, crownLift: 0.015 },
          { z: -0.34, bottomY: 0.58, topY: 0.66, bottomHalfW: 0.14, midHalfW: 0.17, topHalfW: 0.14, crownLift: 0.015 },
          { z: -0.56, bottomY: 0.62, topY: 0.72, bottomHalfW: 0.11, midHalfW: 0.13, topHalfW: 0.10, crownLift: 0.02 },
        ]
      : [
          { z: -0.12, bottomY: 0.70, topY: 0.80, bottomHalfW: 0.11, midHalfW: 0.13, topHalfW: 0.11, crownLift: 0.018 },
          { z: -0.45, bottomY: 0.70, topY: 0.80, bottomHalfW: 0.12, midHalfW: 0.14, topHalfW: 0.12, crownLift: 0.018 },
          { z: -0.76, bottomY: 0.71, topY: 0.81, bottomHalfW: 0.10, midHalfW: 0.12, topHalfW: 0.10, crownLift: 0.018 },
        ]
  );
  parts.cabin.add(new THREE.Mesh(seatGeo, mats.interior));

  const barSpan = isCruiser ? 0.46 : 0.39;
  const barSweep = isCruiser ? 0.24 : 0.12;
  const barTopY = headY + (isCruiser ? 0.18 : 0.12);
  for (const s of [-1, 1]) {
    parts.cabin.add(
      makeTube(
        [
          [0, headY + 0.05, headZ],
          [s * 0.12, barTopY, headZ - 0.04],
          [s * barSpan, barTopY - 0.02, headZ - barSweep],
        ],
        0.015,
        mats.chrome,
        10
      )
    );
    addBox(parts.cabin, 0.12, 0.036, 0.036, mats.rubber, s * (barSpan - 0.03), barTopY - 0.02, headZ - barSweep);
    const mirror = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.015, 14), mats.chrome);
    mirror.rotation.x = Math.PI / 2;
    mirror.position.set(s * (barSpan - 0.08), barTopY + 0.12, headZ - barSweep + 0.04);
    parts.cabin.add(mirror);
  }

  // 6. Iconic Single Round Retro Chrome Headlight + Curved Deep Fenders
  const hlBucket = new THREE.Mesh(new THREE.SphereGeometry(0.115, 16, 14), mats.chrome);
  hlBucket.position.set(0, headY - 0.04, headZ + 0.14);
  hlBucket.scale.set(1, 1, 0.85);
  parts.body.add(hlBucket);
  const hlLens = new THREE.Mesh(new THREE.CylinderGeometry(0.098, 0.098, 0.03, 18), mats.headlight);
  hlLens.rotation.x = Math.PI / 2;
  hlLens.position.set(0, headY - 0.04, headZ + 0.22);
  parts.body.add(hlLens);

  for (const s of [-1, 1]) {
    const dial = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, 0.04, 14), mats.chrome);
    dial.position.set(s * 0.055, headY + 0.09, headZ + 0.08);
    dial.rotation.x = -0.45;
    parts.cabin.add(dial);
  }

  const fFender = new THREE.Mesh(
    new THREE.CylinderGeometry(r + 0.04, r + 0.04, ww * 1.05, 18, 1, true, -0.9, 1.8),
    mats.paint
  );
  fFender.rotation.z = Math.PI / 2;
  fFender.position.set(0, r, frontZ);
  parts.body.add(fFender);

  const rFender = new THREE.Mesh(
    new THREE.CylinderGeometry(rearR + 0.045, rearR + 0.045, ww * (isCruiser ? 1.38 : 1.08), 18, 1, true, -0.3, 2.2),
    mats.paint
  );
  rFender.rotation.z = Math.PI / 2;
  rFender.position.set(0, rearR, rearZ);
  parts.body.add(rFender);

  const tailLamp = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.06, 14), mats.taillight);
  tailLamp.rotation.x = Math.PI / 2;
  tailLamp.position.set(0, rearR + 0.24, rearZ - rearR - 0.04);
  parts.aero.add(tailLamp);
}
