import * as THREE from 'three';
import { addBox, makeTube, type BuilderContext } from '../builders/builderUtils';

/**
 * Constructs authentic, cylinder-accurate internal powertrains and EV battery/cooling
 * packs strictly from `spec.visualDNA.internalLayout` so X-Ray & Exploded View show
 * W16 quad-turbo blocks, rear Flat-6 boxers, V12/V8 banks, exposed V-Twins, or EV packs.
 */
export function buildSignaturePowertrain(
  ctx: BuilderContext,
  opts: {
    frontZ: number;
    rearZ: number;
    scale?: number;
  }
): void {
  const { spec, mats, parts } = ctx;
  const { frontZ, rearZ, scale = 1.0 } = opts;
  const { groundClearance: gc, width: W, wheelbase: WB } = spec.dims;
  const { enginePosition, cylinderCount } = spec.visualDNA.internalLayout;
  const eng = parts.engine;
  const bat = parts.battery;

  // Determine authentic engine & energy storage world positions
  let ez = frontZ - 0.22;
  let ey = gc + 0.38;
  let bz = rearZ + 0.45;
  let by = gc + 0.16;

  if (enginePosition === 'mid-rear') {
    ez = rearZ + 0.56;
    ey = gc + 0.36;
    bz = 0.24;
    by = gc + 0.16;
  } else if (enginePosition === 'rear-flat') {
    ez = rearZ - 0.12;
    ey = gc + 0.34;
    bz = frontZ - 0.18;
    by = gc + 0.18;
  } else if (enginePosition === 'skateboard-ev-pack') {
    ez = rearZ + 0.18;
    ey = gc + 0.24;
    bz = 0;
    by = gc + 0.13;
  }

  if (cylinderCount === 'Dual-Motor-EV' || enginePosition === 'skateboard-ev-pack') {
    // Dual / Quad-Motor Electric Drive Units + Full Under-Floor Prismatic Battery Array + Copper HV Busbars
    for (const mz of [frontZ - 0.08, rearZ + 0.10]) {
      const motor = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18 * scale, 0.18 * scale, 0.62 * scale, 18),
        mats.engineBlock
      );
      motor.rotation.z = Math.PI / 2;
      motor.position.set(0, gc + 0.26, mz);
      eng.add(motor);

      // Silicon-carbide inverter module on top of e-axle
      addBox(eng, 0.44 * scale, 0.13 * scale, 0.34 * scale, mats.darkMetal, 0, gc + 0.42, mz);
    }

    // High-Voltage Prismatic Battery Pack + Cooling Plates
    const packW = Math.min(W * 0.66, 1.38);
    const packL = WB * 0.68;
    addBox(bat, packW, 0.14, packL, mats.batteryPack, 0, by, 0);
    for (let i = -4; i <= 4; i++) {
      addBox(bat, packW * 0.92, 0.032, 0.05, mats.darkMetal, 0, by + 0.085, (i / 4.5) * (packL * 0.45));
    }

    // Orange HV Copper Busbars running from battery pack to front & rear inverters
    for (const s of [-0.14, 0.14]) {
      bat.add(
        makeTube(
          [
            [s, gc + 0.42, frontZ - 0.08],
            [s, by + 0.12, packL * 0.42],
            [s, by + 0.12, -packL * 0.42],
            [s, gc + 0.42, rearZ + 0.10],
          ],
          0.022,
          mats.spring,
          16
        )
      );
    }
    return;
  }

  if (cylinderCount === 'W16') {
    // Bugatti 8.0L W16 Block + 4 Twin-Scroll Turbos + Titanium Manifolds
    const blkL = 0.92 * scale;
    addBox(eng, 0.62 * scale, 0.34 * scale, blkL, mats.engineBlock, 0, ey, ez);
    for (const s of [-1, 1]) {
      for (const offset of [0.16, 0.30]) {
        const bank = new THREE.Mesh(
          new THREE.BoxGeometry(0.15 * scale, 0.24 * scale, blkL * 0.94),
          mats.darkMetal
        );
        bank.position.set(s * offset * scale, ey + 0.16 * scale, ez);
        bank.rotation.z = -s * (offset > 0.22 ? 0.56 : 0.22);
        eng.add(bank);
      }
      // 2 Turbochargers per side (4 total!)
      for (const tz of [-0.24, 0.22]) {
        const turbo = new THREE.Mesh(new THREE.TorusGeometry(0.08 * scale, 0.036 * scale, 10, 16), mats.chrome);
        turbo.position.set(s * 0.42 * scale, ey + 0.18 * scale, ez + tz * scale);
        eng.add(turbo);
      }
      // Swept titanium exhaust collector
      eng.add(
        makeTube(
          [
            [s * 0.42 * scale, ey + 0.12 * scale, ez + 0.22 * scale],
            [s * 0.44 * scale, ey - 0.06 * scale, ez - 0.15 * scale],
            [s * 0.26 * scale, ey - 0.14 * scale, ez - 0.68 * scale],
          ],
          0.03 * scale,
          mats.chrome,
          12
        )
      );
    }
    addBox(eng, 0.48 * scale, 0.08 * scale, blkL * 0.88, mats.carbon, 0, ey + 0.34 * scale, ez);
  } else if (cylinderCount === 'Flat-6') {
    // Porsche Rear-Mounted Horizontally Opposed Flat-6 Boxer + Cooling Fan Shroud
    const blkL = 0.62 * scale;
    addBox(eng, 0.34 * scale, 0.28 * scale, blkL, mats.engineBlock, 0, ey, ez);
    for (const s of [-1, 1]) {
      addBox(eng, 0.32 * scale, 0.18 * scale, blkL * 0.92, mats.darkMetal, s * 0.32 * scale, ey, ez);
      addBox(eng, 0.06 * scale, 0.16 * scale, blkL * 0.86, mats.caliper, s * 0.49 * scale, ey, ez);
      // Individual intake runners
      for (let c = -1; c <= 1; c++) {
        eng.add(
          makeTube(
            [
              [s * 0.30 * scale, ey + 0.10 * scale, ez + c * 0.18 * scale],
              [s * 0.14 * scale, ey + 0.28 * scale, ez + c * 0.18 * scale],
              [0, ey + 0.26 * scale, ez + c * 0.18 * scale],
            ],
            0.022 * scale,
            mats.chrome,
            8
          )
        );
      }
    }
    const fan = new THREE.Mesh(new THREE.CylinderGeometry(0.14 * scale, 0.14 * scale, 0.08 * scale, 16), mats.caliper);
    fan.rotation.x = Math.PI / 2;
    fan.position.set(0, ey + 0.22 * scale, ez + blkL * 0.46);
    eng.add(fan);
  } else if (cylinderCount === 'V12' || cylinderCount === 'V10' || cylinderCount === 'V8') {
    const cylPerBank = cylinderCount === 'V12' ? 6 : cylinderCount === 'V10' ? 5 : 4;
    const blkL = (0.52 + cylPerBank * 0.065) * scale;
    addBox(eng, 0.40 * scale, 0.28 * scale, blkL, mats.engineBlock, 0, ey, ez);
    for (const s of [-1, 1]) {
      const bank = new THREE.Mesh(
        new THREE.BoxGeometry(0.24 * scale, 0.26 * scale, blkL * 0.94),
        mats.darkMetal
      );
      bank.position.set(s * 0.22 * scale, ey + 0.14 * scale, ez);
      bank.rotation.z = -s * 0.50;
      eng.add(bank);

      const cover = new THREE.Mesh(
        new THREE.BoxGeometry(0.20 * scale, 0.06 * scale, blkL * 0.90),
        mats.caliper
      );
      cover.position.set(s * 0.28 * scale, ey + 0.26 * scale, ez);
      cover.rotation.z = -s * 0.50;
      eng.add(cover);

      eng.add(
        makeTube(
          [
            [s * 0.34 * scale, ey + 0.06 * scale, ez + blkL * 0.34],
            [s * 0.40 * scale, ey - 0.10 * scale, ez],
            [s * 0.26 * scale, ey - 0.12 * scale, ez - blkL * 0.64],
          ],
          0.028 * scale,
          mats.chrome,
          10
        )
      );
    }
    addBox(eng, 0.34 * scale, 0.11 * scale, blkL * 0.84, mats.carbon, 0, ey + 0.31 * scale, ez);
  } else {
    // Inline-6 / Inline-4 / Inline-3 Turbo Block + Intercooler Piping
    const blkL = (cylinderCount === 'Inline-6' ? 0.78 : 0.56) * scale;
    addBox(eng, 0.30 * scale, 0.34 * scale, blkL, mats.engineBlock, 0, ey + 0.06 * scale, ez);
    addBox(eng, 0.24 * scale, 0.07 * scale, blkL * 0.92, mats.caliper, 0, ey + 0.26 * scale, ez);
    const turbo = new THREE.Mesh(new THREE.TorusGeometry(0.08 * scale, 0.035 * scale, 8, 16), mats.chrome);
    turbo.position.set(0.24 * scale, ey + 0.14 * scale, ez + 0.06 * scale);
    eng.add(turbo);
  }

  // Fuel Cell / Hybrid High-Voltage Pack + Front Cooling Radiator
  const tankW = Math.min(W * 0.46, 0.86);
  addBox(bat, tankW, 0.20 * scale, 0.56 * scale, mats.batteryPack, 0, by, bz);
  if (spec.engineType === 'hybrid') {
    addBox(bat, tankW * 0.78, 0.12 * scale, 0.48 * scale, mats.spring, 0, by + 0.16 * scale, bz);
  }
  // Front-mounted aluminum radiator & coolant piping
  addBox(bat, Math.min(W * 0.52, 0.88), 0.32 * scale, 0.07, mats.alloy, 0, gc + 0.28, frontZ + 0.32);
}
