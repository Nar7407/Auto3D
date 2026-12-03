import * as THREE from 'three';
import {
  addBox,
  buildFourWheelChassisAndSuspension,
  makeTube,
  type BuilderContext,
} from './builderUtils';
import { createSplineLoftedBody, type SplineCrossSection } from './createLoftedBody';
import { buildSculptedCarBody } from '../features/BodySculptor';
import { buildSignaturePowertrain } from '../features/PowertrainXRayBuilder';

export function buildFormulaRace(ctx: BuilderContext): void {
  const { spec, mats, parts, trimIndex } = ctx;
  const { length: L, width: W, height: H, wheelbase: WB, groundClearance: gc, wheelRadius: r, wheelWidth: ww } = spec.dims;

  const isF1 = spec.subVariant === 'f1' || spec.visualDNA.cabinStyle === 'open-cockpit-halo';
  const isRally = spec.subVariant === 'rally';
  const frontZ = WB * 0.52;
  const rearZ = -WB * 0.48;
  const halfL = L * 0.5;
  const track = W * 0.5 - ww * 0.5;

  buildFourWheelChassisAndSuspension(ctx, {
    trackFront: track,
    trackRear: track * 1.01,
    frontZ,
    rearZ,
    isF1,
    isOffroad: isRally,
    spokeCount: isF1 ? 10 : 6,
  });

  if (isF1) {
    // ================= OPEN-WHEEL FORMULA 1 / INDYCAR =================
    const noseZ = halfL;
    const tailZ = -halfL;

    // 1. Smooth Spline-Lofted Tapered Nose Cone + Carbon Survival Cell + Engine Cover
    const monoStations: SplineCrossSection[] = [
      { z: noseZ, bottomY: gc + 0.14, topY: gc + 0.22, bottomHalfW: 0.08, midHalfW: 0.10, topHalfW: 0.07, crownLift: 0.015 },
      { z: noseZ - 0.58, bottomY: gc + 0.11, topY: gc + 0.34, bottomHalfW: 0.14, midHalfW: 0.18, topHalfW: 0.14, crownLift: 0.025 },
      { z: frontZ - 0.12, bottomY: gc + 0.06, topY: gc + 0.54, bottomHalfW: 0.22, midHalfW: 0.27, topHalfW: 0.21, crownLift: 0.03 },
      { z: 0.42, bottomY: gc + 0.06, topY: gc + 0.62, bottomHalfW: 0.26, midHalfW: 0.31, topHalfW: 0.24, crownLift: 0.03 },
      { z: -0.35, bottomY: gc + 0.06, topY: H + 0.04, bottomHalfW: 0.28, midHalfW: 0.32, topHalfW: 0.18, crownLift: 0.04 },
      { z: rearZ + 0.45, bottomY: gc + 0.08, topY: gc + 0.72, bottomHalfW: 0.24, midHalfW: 0.26, topHalfW: 0.12, crownLift: 0.03 },
      { z: tailZ + 0.24, bottomY: gc + 0.10, topY: gc + 0.38, bottomHalfW: 0.14, midHalfW: 0.16, topHalfW: 0.10, crownLift: 0.02 },
    ];
    const monocoque = new THREE.Mesh(createSplineLoftedBody(monoStations, { subdivisionsPerSpan: 3 }), mats.paint);
    monocoque.castShadow = true;
    parts.body.add(monocoque);

    addBox(parts.frame, W * 0.74, 0.04, WB * 0.86, mats.carbon, 0, gc + 0.03, -0.1);

    // Sculpted Tapered Coke-Bottle Sidepods
    for (const s of [-1, 1]) {
      const podStations: SplineCrossSection[] = [
        { z: 0.48, bottomY: gc + 0.12, topY: gc + 0.46, bottomHalfW: 0.16, midHalfW: 0.22, topHalfW: 0.18, crownLift: 0.02 },
        { z: -0.12, bottomY: gc + 0.08, topY: gc + 0.52, bottomHalfW: 0.20, midHalfW: 0.24, topHalfW: 0.19, crownLift: 0.025 },
        { z: rearZ + 0.65, bottomY: gc + 0.09, topY: gc + 0.42, bottomHalfW: 0.14, midHalfW: 0.18, topHalfW: 0.13, crownLift: 0.02 },
        { z: rearZ + 0.24, bottomY: gc + 0.12, topY: gc + 0.28, bottomHalfW: 0.07, midHalfW: 0.09, topHalfW: 0.06, crownLift: 0.01 },
      ];
      const pod = new THREE.Mesh(createSplineLoftedBody(podStations, { subdivisionsPerSpan: 2 }), mats.paint);
      pod.position.x = s * 0.47;
      pod.castShadow = true;
      parts.body.add(pod);
      addBox(parts.body, 0.34, 0.26, 0.06, mats.secondary, s * 0.47, gc + 0.31, 0.49);
    }

    addBox(parts.aero, 0.028, 0.26, 1.15, mats.paint, 0, gc + 0.78, rearZ + 0.62);

    // Open Cockpit, Helmet & Titanium Halo
    addBox(parts.cabin, 0.44, 0.20, 0.78, mats.interior, 0, gc + 0.44, 0.12);
    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 14), mats.caliper);
    helmet.position.set(0, gc + 0.66, -0.05);
    parts.cabin.add(helmet);
    addBox(parts.cabin, 0.24, 0.08, 0.12, mats.glass, 0, gc + 0.68, 0.06);

    parts.cabin.add(
      makeTube(
        [
          [-0.24, gc + 0.62, -0.25],
          [-0.25, gc + 0.78, 0.22],
          [0, gc + 0.80, 0.52],
          [0.25, gc + 0.78, 0.22],
          [0.24, gc + 0.62, -0.25],
        ],
        0.032,
        mats.carbon,
        24
      )
    );
    parts.cabin.add(
      makeTube(
        [
          [0, gc + 0.80, 0.52],
          [0, gc + 0.58, 0.58],
        ],
        0.026,
        mats.carbon,
        8
      )
    );

    for (const s of [-1, 1]) {
      parts.suspension.add(
        makeTube(
          [
            [s * 0.24, gc + 0.48, frontZ - 0.1],
            [s * (track - 0.16), r - 0.04, frontZ],
          ],
          0.018,
          mats.carbon,
          6
        )
      );
      parts.suspension.add(
        makeTube(
          [
            [s * 0.24, gc + 0.44, rearZ + 0.12],
            [s * (track - 0.16), r - 0.04, rearZ],
          ],
          0.018,
          mats.carbon,
          6
        )
      );
    }

    // Multi-Element Carbon Front Wing & Bi-Plane DRS Rear Wing
    const fwZ = noseZ - 0.08;
    for (let e = 0; e < 3; e++) {
      addBox(parts.aero, W * 0.96, 0.024, 0.14, e === 0 ? mats.carbon : mats.paint, 0, gc + 0.08 + e * 0.045, fwZ - e * 0.14, 0.14, 0, 0);
    }
    for (const s of [-1, 1]) {
      addBox(parts.aero, 0.028, 0.24, 0.46, mats.paint, s * (W * 0.48), gc + 0.18, fwZ - 0.12);
    }

    const rwZ = tailZ + 0.16;
    const rwY = gc + 0.88 + trimIndex * 0.04;
    addBox(parts.aero, W * 0.56, 0.032, 0.28, mats.carbon, 0, rwY, rwZ, 0.16, 0, 0);
    addBox(parts.aero, W * 0.56, 0.026, 0.16, mats.paint, 0, rwY + 0.12, rwZ - 0.04, 0.24, 0, 0);
    addBox(parts.aero, 0.04, rwY - gc - 0.22, 0.14, mats.carbon, 0, (rwY + gc + 0.22) * 0.5, rwZ + 0.04);
    for (const s of [-1, 1]) {
      addBox(parts.aero, 0.026, 0.48, 0.36, mats.paint, s * (W * 0.29), rwY - 0.06, rwZ);
    }
    addBox(parts.body, 0.07, 0.11, 0.04, mats.taillight, 0, gc + 0.32, tailZ + 0.18);
    const f1Exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.26, 14), mats.chrome);
    f1Exhaust.rotation.x = Math.PI / 2;
    f1Exhaust.position.set(0, gc + 0.46, tailZ + 0.12);
    parts.aero.add(f1Exhaust);

    buildSignaturePowertrain(ctx, { frontZ, rearZ, scale: 0.92 });
  } else {
    // ================= LMP HYPERCAR / GT3 / WRC RALLY =================
    buildSculptedCarBody(ctx, {
      frontZ,
      rearZ,
      trackFront: track,
      trackRear: track * 1.01,
    });

    if (spec.subVariant === 'lmp') {
      addBox(parts.aero, 0.22, 0.16, 0.45, mats.carbon, 0, H + 0.09, -0.05);
      addBox(parts.aero, 0.03, 0.34, 1.35, mats.paint, 0, H - 0.06, rearZ + 0.25);
    }

    buildSignaturePowertrain(ctx, { frontZ, rearZ, scale: 0.96 });
  }
}
