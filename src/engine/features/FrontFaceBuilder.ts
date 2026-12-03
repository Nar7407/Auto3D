import * as THREE from 'three';
import { addBox, makeTube, type BuilderContext } from '../builders/builderUtils';

export interface FrontFaceAnchors {
  noseZ: number;
  width: number;
  groundClearance: number;
  hoodFrontY: number;
  lampY: number;
}

/**
 * Dynamically constructs authentic brand-signature 3D grilles, splitters, and LED headlamp
 * assemblies strictly driven by `spec.visualDNA.frontDesign`.
 */
export function buildSignatureFrontFace(ctx: BuilderContext, anchors: FrontFaceAnchors): void {
  const { spec, mats, parts } = ctx;
  const { noseZ, width: W, groundClearance: gc, hoodFrontY, lampY } = anchors;
  const { grilleShape, headlightStyle } = spec.visualDNA.frontDesign;

  const grilleY = Math.max(gc + 0.16, (gc + 0.14 + hoodFrontY) * 0.48);
  const grilleH = THREE.MathUtils.clamp(hoodFrontY - gc - 0.18, 0.18, 0.56);

  // 1. Signature Front Grille Geometry
  switch (grilleShape) {
    case 'bugatti-horseshoe': {
      // Iconic arched chrome horseshoe surround + recessed dark honeycomb mesh
      const hsPts: Array<[number, number, number]> = [];
      const hsW = 0.24;
      const hsH = Math.max(0.26, grilleH * 0.92);
      for (let i = 0; i <= 14; i++) {
        const t = i / 14;
        const ang = Math.PI * (1 - t);
        hsPts.push([
          Math.cos(ang) * hsW,
          grilleY - hsH * 0.25 + Math.sin(ang) * hsH * 0.72,
          noseZ + 0.045,
        ]);
      }
      parts.body.add(makeTube(hsPts, 0.022, mats.chrome, 20));
      addBox(parts.body, hsW * 1.75, hsH * 0.85, 0.05, mats.secondary, 0, grilleY, noseZ + 0.01);
      // Flanking wide lower intercooler intakes
      for (const s of [-1, 1]) {
        addBox(parts.body, W * 0.26, grilleH * 0.62, 0.06, mats.secondary, s * (W * 0.29), grilleY - 0.02, noseZ - 0.02);
        addBox(parts.aero, W * 0.24, 0.018, 0.06, mats.carbon, s * (W * 0.29), grilleY - 0.02, noseZ + 0.01);
      }
      break;
    }

    case 'bmw-twin-kidney': {
      // Sculpted dual kidney frames with chrome/black borders and vertical louver bars
      const kW = W * 0.145;
      const kH = Math.max(0.24, grilleH * 0.9);
      for (const s of [-1, 1]) {
        const kx = s * (kW * 0.62);
        addBox(parts.body, kW, kH, 0.05, mats.secondary, kx, grilleY, noseZ + 0.01);
        // Outer metallic kidney bezel
        parts.body.add(
          makeTube(
            [
              [kx - kW * 0.48, grilleY - kH * 0.48, noseZ + 0.038],
              [kx - kW * 0.52, grilleY + kH * 0.42, noseZ + 0.038],
              [kx + kW * 0.52, grilleY + kH * 0.42, noseZ + 0.038],
              [kx + kW * 0.48, grilleY - kH * 0.48, noseZ + 0.038],
              [kx - kW * 0.48, grilleY - kH * 0.48, noseZ + 0.038],
            ],
            0.016,
            mats.chrome,
            16
          )
        );
        // Vertical kidney slats
        for (let b = -2; b <= 2; b++) {
          addBox(parts.body, 0.012, kH * 0.84, 0.025, mats.darkMetal, kx + b * (kW * 0.18), grilleY, noseZ + 0.03);
        }
      }
      break;
    }

    case 'ferrari-wide-mouth': {
      // Wide low sculpted radiator mouth with horizontal metallic bar & side air curtains
      addBox(parts.body, W * 0.56, grilleH * 0.68, 0.06, mats.secondary, 0, grilleY - 0.02, noseZ + 0.01);
      addBox(parts.body, W * 0.52, 0.022, 0.04, mats.chrome, 0, grilleY - 0.02, noseZ + 0.04);
      for (const s of [-1, 1]) {
        addBox(parts.aero, W * 0.14, grilleH * 0.72, 0.08, mats.carbon, s * (W * 0.36), grilleY, noseZ - 0.03, 0, s * 0.24, 0);
      }
      break;
    }

    case 'porsche-smooth-nose': {
      // Clean smooth sculpted nose with twin low trapezoidal cooling ducts (no central grille)
      addBox(parts.body, W * 0.34, grilleH * 0.45, 0.05, mats.secondary, 0, gc + 0.15, noseZ + 0.01);
      for (const s of [-1, 1]) {
        addBox(parts.body, W * 0.22, grilleH * 0.56, 0.06, mats.secondary, s * (W * 0.30), gc + 0.17, noseZ - 0.02, 0, s * 0.14, 0);
        addBox(parts.aero, W * 0.20, 0.016, 0.04, mats.carbon, s * (W * 0.30), gc + 0.17, noseZ + 0.01, 0, s * 0.14, 0);
      }
      break;
    }

    case 'lamborghini-y-intakes': {
      // Aggressive angular hexagonal central mouth + twin carbon Y-splitter blades
      addBox(parts.body, W * 0.62, grilleH * 0.72, 0.07, mats.secondary, 0, grilleY - 0.02, noseZ + 0.005);
      for (const s of [-1, 1]) {
        parts.aero.add(
          makeTube(
            [
              [s * (W * 0.18), gc + 0.10, noseZ + 0.04],
              [s * (W * 0.34), grilleY + 0.04, noseZ + 0.01],
              [s * (W * 0.44), grilleY + 0.12, noseZ - 0.05],
            ],
            0.022,
            mats.carbon,
            10
          )
        );
        parts.aero.add(
          makeTube(
            [
              [s * (W * 0.34), grilleY + 0.04, noseZ + 0.01],
              [s * (W * 0.44), gc + 0.09, noseZ - 0.04],
            ],
            0.02,
            mats.carbon,
            6
          )
        );
      }
      break;
    }

    case 'jeep-seven-slot': {
      // Iconic 7 vertical slotted off-road radiator openings
      addBox(parts.body, W * 0.56, grilleH * 0.9, 0.06, mats.secondary, 0, grilleY, noseZ + 0.01);
      for (let i = -3; i <= 3; i++) {
        addBox(parts.body, 0.042, grilleH * 0.78, 0.045, mats.paint, i * (W * 0.068), grilleY, noseZ + 0.042);
      }
      break;
    }

    case 'mercedes-panamericana': {
      // Wide vertical chrome Panamericana grille bars
      addBox(parts.body, W * 0.54, grilleH * 0.88, 0.06, mats.secondary, 0, grilleY, noseZ + 0.01);
      for (let i = -5; i <= 5; i++) {
        addBox(parts.body, 0.014, grilleH * 0.80, 0.04, mats.chrome, i * (W * 0.044), grilleY, noseZ + 0.042);
      }
      // Central star emblem ring
      const starRing = new THREE.Mesh(new THREE.TorusGeometry(0.065, 0.012, 8, 20), mats.chrome);
      starRing.position.set(0, grilleY, noseZ + 0.062);
      parts.body.add(starRing);
      break;
    }

    case 'gtr-v-motion': {
      // Wide dark mesh trapezoid + metallic V-motion center frame
      addBox(parts.body, W * 0.46, grilleH * 0.85, 0.06, mats.secondary, 0, grilleY, noseZ + 0.01);
      parts.body.add(
        makeTube(
          [
            [-W * 0.22, grilleY + grilleH * 0.4, noseZ + 0.04],
            [-W * 0.14, grilleY - grilleH * 0.36, noseZ + 0.048],
            [W * 0.14, grilleY - grilleH * 0.36, noseZ + 0.048],
            [W * 0.22, grilleY + grilleH * 0.4, noseZ + 0.04],
          ],
          0.02,
          mats.chrome,
          12
        )
      );
      addBox(parts.body, W * 0.42, 0.04, 0.04, mats.carbon, 0, grilleY + 0.04, noseZ + 0.04);
      break;
    }

    case 'none-ev':
    default: {
      // Smooth aerodynamic EV nose with subtle recessed lower cooling shutter
      addBox(parts.body, W * 0.48, 0.09, 0.05, mats.secondary, 0, gc + 0.12, noseZ + 0.01);
      break;
    }
  }

  // 2. Signature Headlamp Geometry
  const lampX = W * 0.34;
  switch (headlightStyle) {
    case 'quad-led-slits': {
      // Bugatti / hypercar 4-element horizontal crystal LED slits per side
      for (const s of [-1, 1]) {
        addBox(parts.body, W * 0.21, 0.062, 0.12, mats.secondary, s * lampX, lampY, noseZ - 0.05, 0, s * 0.22, 0);
        for (let k = 0; k < 4; k++) {
          const ox = s * (lampX - 0.08 + k * 0.052);
          addBox(parts.body, 0.032, 0.024, 0.04, mats.headlight, ox, lampY, noseZ + 0.005 - k * 0.012, 0, s * 0.22, 0);
        }
      }
      break;
    }

    case 'round-halo': {
      // Iconic Porsche / G-Wagon / Jeep circular halo headlamps with bright inner lens
      const rad = spec.bodyArchetype === 'suv_truck' ? 0.115 : 0.105;
      for (const s of [-1, 1]) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(rad, 0.018, 10, 22), mats.headlight);
        ring.position.set(s * lampX, lampY, noseZ - 0.01);
        ring.rotation.y = s * 0.16;
        parts.body.add(ring);

        const lens = new THREE.Mesh(new THREE.CylinderGeometry(rad * 0.85, rad * 0.85, 0.04, 18), mats.glass);
        lens.rotation.x = Math.PI / 2;
        lens.position.set(s * lampX, lampY, noseZ - 0.025);
        parts.body.add(lens);
      }
      break;
    }

    case 'pop-up': {
      // Classic F40 / JDM recessed pop-up headlamp pods + lower fog lamps
      for (const s of [-1, 1]) {
        addBox(parts.body, W * 0.18, 0.045, 0.24, mats.paint, s * (W * 0.31), hoodFrontY + 0.02, noseZ - 0.24, 0.06, 0, 0);
        addBox(parts.body, W * 0.16, 0.065, 0.06, mats.headlight, s * (W * 0.31), grilleY + 0.06, noseZ - 0.01);
      }
      break;
    }

    case 'angular-drl-blade':
    default: {
      // Sharp Y / L-shaped swept LED lightblade DRL strips
      for (const s of [-1, 1]) {
        parts.body.add(
          makeTube(
            [
              [s * (W * 0.24), lampY - 0.02, noseZ + 0.015],
              [s * (W * 0.36), lampY + 0.015, noseZ - 0.04],
              [s * (W * 0.43), lampY + 0.055, noseZ - 0.16],
            ],
            0.018,
            mats.headlight,
            10
          )
        );
        addBox(parts.body, W * 0.18, 0.055, 0.14, mats.secondary, s * lampX, lampY, noseZ - 0.07, 0, s * 0.24, 0);
      }
      break;
    }
  }
}
