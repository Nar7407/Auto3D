import * as THREE from 'three';
import { addBox, makeTube, type BuilderContext } from '../builders/builderUtils';
import {
  addOpenFenderArchLip,
  createSplineLoftedBody,
  type SplineCrossSection,
} from '../builders/createLoftedBody';
import { buildSignatureFrontFace } from './FrontFaceBuilder';

export interface SculptedCarParams {
  frontZ: number;
  rearZ: number;
  trackFront: number;
  trackRear: number;
}

/**
 * Unified DNA-driven 3D Car Body Sculptor that reads `spec.visualDNA` (`noseSlope`,
 * `cabinStyle`, `sideDesign`, `rearStyle`, `frontDesign`) to loft smooth continuous
 * spline-curved bodies, open wheel-well cutouts + thin fender lips, signature side intakes,
 * slim-stalk mirrors, rear diffusers, aero wings, and exact exhaust layouts.
 */
export function buildSculptedCarBody(ctx: BuilderContext, params: SculptedCarParams): void {
  const { spec, mats, parts, trimIndex } = ctx;
  const { length: L, width: W, height: H, wheelbase: WB, groundClearance: gc, wheelRadius: r, wheelWidth: ww } = spec.dims;
  const { frontZ, rearZ, trackFront, trackRear } = params;
  const dna = spec.visualDNA;

  const halfL = L * 0.5;
  const halfW = W * 0.5;
  const noseZ = halfL;
  const tailZ = -halfL;

  // 1. Derive Silhouette Proportions Directly from visualDNA
  const isUpright = dna.cabinStyle === 'boxy-upright' || dna.cabinStyle === 'pickup-crew-cab';
  const isWedge = dna.noseSlope === 'wedge-sharp';
  const isLongHood = dna.noseSlope === 'long-hood';
  const isPickup = dna.cabinStyle === 'pickup-crew-cab' || dna.rearStyle === 'open-bed';
  const isFastback = dna.cabinStyle === 'fastback-coupe' || dna.cabinStyle === 'teardrop-canopy';

  const beltH = isUpright
    ? Math.max(gc + r * 1.44, H * 0.56)
    : isWedge
      ? Math.max(gc + r * 1.72, H * 0.61)
      : Math.max(gc + r * 1.62, H * 0.59);

  const hoodFrontY = isWedge
    ? gc + r * 0.88
    : isUpright
      ? beltH - 0.05
      : gc + r * 1.24;

  const midScallop =
    dna.sideDesign.sideIntake === 'bugatti-c-line' || dna.sideDesign.sideIntake === 'side-scallop-vent'
      ? halfW * 0.11
      : dna.sideDesign.sideIntake === 'exposed-carbon-blade'
        ? halfW * 0.08
        : 0.02;

  const fenderFlareBoost =
    dna.sideDesign.fenderFlare === 'widebody-bolted'
      ? 1.02
      : dna.sideDesign.fenderFlare === 'sculpted-haunch'
        ? 0.99
        : 0.96;

  // 2. Smooth 10-Control-Station (30+ Interpolated Ring) Spline-Lofted Lower Body with Carved Wheel Cutouts!
  const lowerStations: SplineCrossSection[] = [
    {
      z: noseZ,
      bottomY: gc + (isUpright ? 0.16 : 0.07),
      topY: hoodFrontY - (isUpright ? 0.04 : 0.11),
      bottomHalfW: halfW * (isWedge ? 0.58 : isUpright ? 0.74 : 0.66),
      midHalfW: halfW * (isWedge ? 0.72 : isUpright ? 0.86 : 0.80),
      topHalfW: halfW * (isWedge ? 0.54 : isUpright ? 0.74 : 0.66),
      crownLift: isUpright ? 0.025 : 0.035,
    },
    {
      z: noseZ - L * 0.09,
      bottomY: gc + (isUpright ? 0.10 : 0.05),
      topY: hoodFrontY + (isWedge ? 0.04 : 0.02),
      bottomHalfW: halfW * 0.78,
      midHalfW: halfW * 0.91,
      topHalfW: halfW * 0.78,
      crownLift: 0.045,
    },
    {
      z: frontZ + 0.14,
      bottomY: gc + 0.05,
      topY: isWedge ? beltH - 0.02 : beltH - 0.03,
      bottomHalfW: halfW * 0.85,
      midHalfW: halfW * fenderFlareBoost,
      topHalfW: halfW * 0.84,
      crownLift: 0.045,
    },
    {
      z: frontZ - 0.36,
      bottomY: gc + 0.05,
      topY: beltH + 0.01,
      bottomHalfW: halfW * 0.82,
      midHalfW: halfW * 0.92,
      topHalfW: halfW * 0.82,
      sideScallop: midScallop * 0.55,
      crownLift: 0.04,
    },
    {
      z: 0.08,
      bottomY: gc + 0.05,
      topY: beltH + 0.02,
      bottomHalfW: halfW * 0.80,
      midHalfW: halfW * 0.88,
      topHalfW: halfW * 0.80,
      sideScallop: midScallop,
      crownLift: 0.035,
    },
    {
      z: rearZ + 0.38,
      bottomY: gc + 0.05,
      topY: beltH + (isWedge ? 0.07 : 0.03),
      bottomHalfW: halfW * 0.86,
      midHalfW: halfW * Math.min(1.03, fenderFlareBoost + 0.02),
      topHalfW: halfW * 0.85,
      crownLift: 0.045,
    },
    {
      z: rearZ - 0.22,
      bottomY: gc + 0.08,
      topY: beltH + (isWedge ? 0.04 : 0.01),
      bottomHalfW: halfW * 0.84,
      midHalfW: halfW * 0.96,
      topHalfW: halfW * 0.83,
      crownLift: 0.035,
    },
    {
      z: tailZ + L * 0.06,
      bottomY: gc + (isUpright ? 0.16 : 0.18),
      topY: beltH - (isWedge ? 0.02 : 0.03),
      bottomHalfW: halfW * 0.74,
      midHalfW: halfW * 0.88,
      topHalfW: halfW * 0.76,
      crownLift: 0.025,
    },
    {
      z: tailZ,
      bottomY: gc + (isUpright ? 0.22 : 0.24),
      topY: beltH - 0.07,
      bottomHalfW: halfW * 0.66,
      midHalfW: halfW * 0.79,
      topHalfW: halfW * 0.68,
      crownLift: 0.02,
    },
  ];

  const bodyGeo = createSplineLoftedBody(lowerStations, {
    subdivisionsPerSpan: 3,
    wheelCutouts: [
      { z: frontZ, centerY: r, radius: r * 1.04 },
      { z: rearZ, centerY: r, radius: r * 1.04 },
    ],
  });
  const bodyMesh = new THREE.Mesh(bodyGeo, mats.paint);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  parts.body.add(bodyMesh);

  // 3. Open Thin-Walled Fender Arch Lips (ZERO Solid Half-Discs Covering Wheels!)
  const isBolted = dna.sideDesign.fenderFlare === 'widebody-bolted';
  const isOffroadArch = dna.sideDesign.fenderFlare === 'high-clearance-offroad';
  const archMat = isOffroadArch ? mats.secondary : isBolted ? mats.carbon : mats.paint;
  for (const s of [-1, 1]) {
    addOpenFenderArchLip(parts.body, {
      x: s * trackFront,
      y: r,
      z: frontZ,
      radius: r,
      width: ww,
      side: s,
      mat: archMat,
      tubeRadius: isOffroadArch ? 0.056 : isBolted ? 0.05 : 0.042,
      bolted: isBolted,
      boltMat: mats.chrome,
    });
    addOpenFenderArchLip(parts.body, {
      x: s * trackRear,
      y: r,
      z: rearZ,
      radius: r,
      width: ww,
      side: s,
      mat: archMat,
      tubeRadius: isOffroadArch ? 0.058 : isBolted ? 0.052 : 0.044,
      bolted: isBolted,
      boltMat: mats.chrome,
    });
  }

  // 4. Sculpted Lofted Cabin Dome / Greenhouse matching `visualDNA.cabinStyle`
  const windStartZ = isLongHood
    ? frontZ - 0.56
    : isWedge
      ? frontZ - 0.10
      : isUpright
        ? frontZ - 0.44
        : frontZ - 0.34;
  const roofFrontZ = isUpright ? windStartZ - 0.30 : windStartZ - (isWedge ? 0.72 : 0.58);
  const cabRearZ = isPickup
    ? rearZ + 0.82
    : isUpright
      ? tailZ + 0.16
      : dna.cabinStyle === 'teardrop-canopy'
        ? rearZ - 0.12
        : isFastback
          ? tailZ + 0.24
          : rearZ - 0.08;
  const roofRearZ = isUpright
    ? cabRearZ + 0.16
    : dna.cabinStyle === 'teardrop-canopy'
      ? -0.42
      : isFastback
        ? rearZ + 0.22
        : rearZ + 0.26;

  const cabBaseHalfW = halfW * (dna.cabinStyle === 'teardrop-canopy' ? 0.74 : isUpright ? 0.80 : 0.78);
  const cabTopHalfW = halfW * (dna.cabinStyle === 'teardrop-canopy' ? 0.48 : isUpright ? 0.68 : 0.58);

  const cabinStations: SplineCrossSection[] = [
    { z: windStartZ, bottomY: beltH - 0.03, topY: beltH + 0.04, bottomHalfW: cabBaseHalfW * 0.94, midHalfW: cabBaseHalfW * 0.9, topHalfW: cabTopHalfW * 1.12, crownLift: 0.02 },
    { z: roofFrontZ, bottomY: beltH - 0.03, topY: H, bottomHalfW: cabBaseHalfW, midHalfW: cabBaseHalfW * 0.92, topHalfW: cabTopHalfW, crownLift: 0.048 },
    { z: (roofFrontZ + roofRearZ) * 0.5, bottomY: beltH - 0.03, topY: H + 0.015, bottomHalfW: cabBaseHalfW, midHalfW: cabBaseHalfW * 0.91, topHalfW: cabTopHalfW, crownLift: 0.05 },
    { z: roofRearZ, bottomY: beltH - 0.03, topY: H - (isFastback ? 0.05 : 0.01), bottomHalfW: cabBaseHalfW * 0.94, midHalfW: cabBaseHalfW * 0.86, topHalfW: cabTopHalfW * 0.92, crownLift: 0.035 },
    { z: cabRearZ, bottomY: beltH - 0.02, topY: beltH + 0.07, bottomHalfW: cabBaseHalfW * 0.82, midHalfW: cabBaseHalfW * 0.74, topHalfW: cabTopHalfW * 0.72, crownLift: 0.02 },
  ];

  const cabinMesh = new THREE.Mesh(
    createSplineLoftedBody(cabinStations, { subdivisionsPerSpan: 3, taperEnds: false }),
    mats.glass
  );
  cabinMesh.castShadow = true;
  parts.cabin.add(cabinMesh);

  // Solid painted roof spine + interior sport seats & dashboard
  const roofLen = Math.max(0.58, roofFrontZ - roofRearZ + 0.05);
  addBox(parts.cabin, cabTopHalfW * 1.9, 0.042, roofLen, mats.paint, 0, H + 0.028, (roofFrontZ + roofRearZ) * 0.5);
  for (const s of [-1, 1]) {
    addBox(parts.cabin, 0.42, 0.52, 0.38, mats.interior, s * 0.34, gc + (isUpright ? 0.64 : 0.44), 0.14, -0.18, 0, 0);
  }
  addBox(parts.cabin, cabBaseHalfW * 1.4, 0.22, 0.34, mats.interior, 0, beltH - 0.04, windStartZ - 0.22);

  // 5. Signature Side Design Details (`sideIntake`, Slim-Stalk Mirrors, Rockers)
  for (const s of [-1, 1]) {
    // Aerodynamic side mirrors on slim stalks
    parts.body.add(
      makeTube(
        [
          [s * (halfW * 0.84), beltH + 0.02, windStartZ - 0.18],
          [s * (halfW * 1.03), beltH + 0.12, windStartZ - 0.22],
        ],
        0.015,
        mats.darkMetal,
        6
      )
    );
    const mirrorCap = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 10), isUpright ? mats.secondary : mats.paint);
    mirrorCap.scale.set(1.3, 0.75, 0.9);
    mirrorCap.position.set(s * (halfW * 1.06), beltH + 0.14, windStartZ - 0.22);
    parts.body.add(mirrorCap);

    // Side aero skirt / rock slider
    addBox(
      parts.aero,
      isUpright ? 0.15 : 0.10,
      isUpright ? 0.065 : 0.045,
      WB * 0.62,
      isUpright ? mats.darkMetal : mats.carbon,
      s * (halfW * 0.90),
      gc + 0.05,
      0
    );

    if (dna.sideDesign.sideIntake === 'bugatti-c-line') {
      // Iconic sweeping chrome/silver Bugatti C-line intake arc
      parts.body.add(
        makeTube(
          [
            [s * (halfW * 0.72), H - 0.03, roofRearZ + 0.32],
            [s * (halfW * 0.95), beltH + 0.12, rearZ + 0.68],
            [s * (halfW * 0.96), beltH - 0.20, rearZ + 0.42],
            [s * (halfW * 0.89), gc + 0.16, 0.15],
          ],
          0.026,
          mats.chrome,
          20
        )
      );
      addBox(parts.body, 0.08, 0.36, 0.44, mats.secondary, s * (halfW * 0.82), beltH - 0.18, rearZ + 0.56);
    } else if (dna.sideDesign.sideIntake === 'exposed-carbon-blade') {
      // Audi R8 / Bugatti / Supercar vertical carbon sideblade behind doors
      addBox(parts.body, 0.06, beltH - gc - 0.16, 0.46, mats.carbon, s * (halfW * 0.89), (beltH + gc) * 0.52, rearZ + 0.62, 0, s * 0.08, 0);
    } else if (dna.sideDesign.sideIntake === 'side-scallop-vent') {
      // Recessed dark carbon mid-engine intake scoop ahead of rear haunch
      addBox(parts.body, 0.09, 0.30, 0.52, mats.secondary, s * (halfW * 0.84), beltH - 0.18, rearZ + 0.60, 0, s * 0.12, 0);
      addBox(parts.aero, 0.025, 0.24, 0.42, mats.carbon, s * (halfW * 0.90), beltH - 0.18, rearZ + 0.62, 0, s * 0.14, 0);
    } else if (dna.sideDesign.sideIntake === 'flat-door-cladding') {
      addBox(parts.body, 0.03, 0.05, WB * 0.58, mats.secondary, s * (halfW * 0.88), beltH - 0.16, 0.06);
    }
  }

  // 6. Signature Front Face (Grille + Headlights + Carbon Chin Splitter)
  const lampY = isWedge ? hoodFrontY + 0.02 : isUpright ? (gc + 0.36 + beltH) * 0.5 : beltH - 0.14;
  buildSignatureFrontFace(ctx, {
    noseZ,
    width: W,
    groundClearance: gc,
    hoodFrontY,
    lampY,
  });

  if (!isUpright) {
    addBox(parts.aero, W * 0.92, 0.036, 0.38, mats.carbon, 0, gc + 0.035, noseZ - 0.06);
  } else {
    // Rugged skid plate + tubular bull bar for SUVs/Pickups
    addBox(parts.aero, W * 0.72, 0.18, 0.26, mats.alloy, 0, gc + 0.08, noseZ - 0.02, 0.42, 0, 0);
    addBox(parts.body, W * 0.90, 0.20, 0.18, mats.secondary, 0, gc + 0.22, noseZ + 0.03);
    if (spec.id !== 'lamborghini-urus') {
      parts.aero.add(
        makeTube(
          [
            [-W * 0.33, gc + 0.26, noseZ + 0.15],
            [-W * 0.29, beltH - 0.14, noseZ + 0.17],
            [W * 0.29, beltH - 0.14, noseZ + 0.17],
            [W * 0.33, gc + 0.26, noseZ + 0.15],
          ],
          0.032,
          mats.darkMetal,
          14
        )
      );
    }
  }

  // 7. Signature Rear Design (Taillight Blade, Diffuser, Wings, Pickup Bed, Exhausts)
  if (isWedge || spec.bodyArchetype === 'hypercar') {
    // Full-width glowing LED rear lightbar
    addBox(parts.body, W * 0.80, 0.044, 0.05, mats.taillight, 0, beltH - 0.06, tailZ - 0.01);
  } else {
    for (const s of [-1, 1]) {
      addBox(
        parts.body,
        isUpright ? 0.11 : W * 0.24,
        isUpright ? 0.28 : 0.085,
        0.06,
        mats.taillight,
        s * (W * (isUpright ? 0.38 : 0.30)),
        beltH - (isUpright ? 0.18 : 0.12),
        tailZ - 0.01
      );
    }
  }

  // Sculpted Rear Diffuser with vertical aero strakes
  if (!isUpright) {
    addBox(parts.aero, W * 0.82, 0.19, 0.24, mats.carbon, 0, gc + 0.12, tailZ + 0.05);
    for (let f = -3; f <= 3; f++) {
      addBox(parts.aero, 0.022, 0.18, 0.26, mats.carbon, f * (W * 0.105), gc + 0.12, tailZ + 0.02);
    }
  }

  // Rear Wing / Ducktail / Open Pickup Bed
  const wingElev = trimIndex * 0.045;
  if (dna.rearStyle === 'gt-swan-wing' || spec.aeroWing === 'gt') {
    const wy = Math.max(H - 0.04, beltH + 0.34) + wingElev;
    addBox(parts.aero, W * 0.94, 0.034, 0.28, mats.carbon, 0, wy, tailZ + 0.10, 0.11, 0, 0);
    for (const s of [-1, 1]) {
      // Swan-neck curved pylons
      parts.aero.add(
        makeTube(
          [
            [s * (W * 0.24), beltH - 0.02, tailZ + 0.26],
            [s * (W * 0.24), wy + 0.06, tailZ + 0.18],
            [s * (W * 0.24), wy + 0.01, tailZ + 0.08],
          ],
          0.022,
          mats.darkMetal,
          10
        )
      );
      addBox(parts.aero, 0.026, 0.22, 0.34, mats.paint, s * (W * 0.47), wy - 0.02, tailZ + 0.10);
    }
  } else if (dna.rearStyle === 'ducktail' || spec.aeroWing === 'ducktail') {
    addBox(parts.aero, W * 0.78, 0.065, 0.20, mats.carbon, 0, beltH + 0.03, tailZ + 0.10, 0.34, 0, 0);
  } else if (spec.aeroWing === 'active' || (dna.rearStyle === 'kammback-diffuser' && trimIndex >= 1)) {
    const wy = beltH + 0.12 + wingElev;
    addBox(parts.aero, W * 0.74, 0.028, 0.22, mats.carbon, 0, wy, tailZ + 0.14, 0.10, 0, 0);
    for (const s of [-1, 1]) {
      addBox(parts.aero, 0.028, wy - beltH + 0.04, 0.08, mats.darkMetal, s * (W * 0.22), (wy + beltH) * 0.5, tailZ + 0.16);
    }
  }

  if (isPickup) {
    const bedLen = Math.max(1.2, cabRearZ - tailZ - 0.10);
    const bedZ = (cabRearZ + tailZ) * 0.5;
    addBox(parts.body, W * 0.72, 0.08, bedLen, mats.secondary, 0, beltH - 0.24, bedZ);
    for (const s of [-1, 1]) {
      addBox(parts.body, 0.09, 0.32, bedLen, mats.paint, s * (W * 0.38), beltH - 0.09, bedZ);
    }
    addBox(parts.body, W * 0.80, 0.36, 0.08, mats.paint, 0, beltH - 0.13, tailZ + 0.04);
    parts.aero.add(
      makeTube(
        [
          [-W * 0.36, beltH, cabRearZ - 0.14],
          [-W * 0.32, H - 0.04, cabRearZ - 0.18],
          [W * 0.32, H - 0.04, cabRearZ - 0.18],
          [W * 0.36, beltH, cabRearZ - 0.14],
        ],
        0.036,
        mats.darkMetal,
        14
      )
    );
  }

  // Signature Exhaust System Layout (`exhaustLayout`)
  if (dna.sideDesign.exhaustLayout !== 'none-ev' && spec.engineType !== 'electric') {
    if (dna.sideDesign.exhaustLayout === 'side-exit') {
      // Mercedes G63 / Dodge Viper side-exit chrome twin pipes ahead of rear wheels
      for (const s of [-1, 1]) {
        for (const dz of [-0.08, 0.08]) {
          const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.20, 12), mats.chrome);
          tip.rotation.z = Math.PI / 2;
          tip.position.set(s * (halfW * 0.94), gc + 0.06, rearZ + 0.54 + dz);
          parts.aero.add(tip);
        }
      }
    } else if (dna.sideDesign.exhaustLayout === 'center-hex') {
      // Lamborghini / Pagani central hexagonal / clustered exhausts
      for (const [ox, oy] of [[-0.08, 0.04], [0.08, 0.04], [-0.08, -0.04], [0.08, -0.04]]) {
        const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.22, 6), mats.chrome);
        tip.rotation.x = Math.PI / 2;
        tip.position.set(ox, gc + 0.22 + oy, tailZ - 0.02);
        parts.aero.add(tip);
      }
    } else {
      // Quad round performance exhaust tips
      for (const ox of [-W * 0.29, -W * 0.22, W * 0.22, W * 0.29]) {
        const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.22, 12), mats.chrome);
        tip.rotation.x = Math.PI / 2;
        tip.position.set(ox, gc + 0.14, tailZ - 0.01);
        parts.aero.add(tip);
      }
    }
  }
}
