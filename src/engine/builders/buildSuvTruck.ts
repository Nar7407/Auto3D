import {
  addBox,
  buildDetailedWheel,
  buildFourWheelChassisAndSuspension,
  type BuilderContext,
} from './builderUtils';
import { buildSculptedCarBody } from '../features/BodySculptor';
import { buildSignaturePowertrain } from '../features/PowertrainXRayBuilder';

export function buildSuvTruck(ctx: BuilderContext): void {
  const { spec, mats, parts, trimIndex } = ctx;
  const { length: L, width: W, height: H, wheelbase: WB, wheelRadius: r, wheelWidth: ww } = spec.dims;

  const isPickup = spec.subVariant === 'pickup';
  const isSportSuv = spec.id === 'lamborghini-urus';

  const frontZ = WB * 0.5;
  const rearZ = -WB * 0.5;
  const tailZ = -L * 0.5;
  const track = W * 0.5 - ww * 0.46;

  buildFourWheelChassisAndSuspension(ctx, {
    trackFront: track,
    trackRear: track,
    frontZ,
    rearZ,
    isOffroad: !isSportSuv,
    spokeCount: 6,
  });

  buildSculptedCarBody(ctx, {
    frontZ,
    rearZ,
    trackFront: track,
    trackRear: track,
  });

  // Expedition Roof Rack + LED Light Bar
  if (spec.roofRack || trimIndex >= 1) {
    const rackL = isPickup ? WB * 0.42 : WB * 0.72;
    const rackZ = isPickup ? 0.28 : -0.16;
    const rackW = W * 0.64;
    const rackY = H + 0.13;
    for (const s of [-1, 1]) {
      addBox(parts.aero, 0.04, 0.045, rackL, mats.darkMetal, s * (rackW * 0.48), rackY, rackZ);
      for (const lz of [-rackL * 0.4, rackL * 0.4]) {
        addBox(parts.aero, 0.04, 0.10, 0.05, mats.darkMetal, s * (rackW * 0.48), H + 0.07, rackZ + lz);
      }
    }
    for (let c = -2; c <= 2; c++) {
      addBox(parts.aero, rackW * 0.94, 0.03, 0.04, mats.darkMetal, 0, rackY - 0.01, rackZ + (c / 2.2) * (rackL * 0.46));
    }
    addBox(parts.aero, rackW * 0.84, 0.065, 0.08, mats.secondary, 0, rackY + 0.03, rackZ + rackL * 0.5);
    addBox(parts.aero, rackW * 0.78, 0.04, 0.03, mats.headlight, 0, rackY + 0.03, rackZ + rackL * 0.5 + 0.035);
  }

  // Rear-Mounted Full-Size Spare Wheel on Off-Road Tailgates
  if ((spec.spareRearWheel || spec.visualDNA.rearStyle === 'spare-tire-tailgate') && !isPickup) {
    const spare = buildDetailedWheel(r * 0.92, ww * 0.9, mats, {
      isOffroad: true,
      spokeCount: 6,
      side: 1,
    });
    spare.pivot.rotation.y = Math.PI / 2;
    spare.pivot.position.set(0, Math.max(spec.dims.groundClearance + r * 1.44, H * 0.56) - 0.08, tailZ - ww * 0.52);
    parts.aero.add(spare.pivot);
  }

  buildSignaturePowertrain(ctx, { frontZ, rearZ, scale: 1.1 });
}
