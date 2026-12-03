import { buildFourWheelChassisAndSuspension, addBox, type BuilderContext } from './builderUtils';
import { buildSculptedCarBody } from '../features/BodySculptor';
import { buildSignaturePowertrain } from '../features/PowertrainXRayBuilder';

export function buildHypercar(ctx: BuilderContext): void {
  const { spec, mats, parts } = ctx;
  const { width: W, height: H, wheelbase: WB, wheelWidth: ww } = spec.dims;

  const frontZ = WB * 0.51;
  const rearZ = -WB * 0.49;
  const trackF = W * 0.5 - ww * 0.45;
  const trackR = W * 0.5 - ww * 0.42;

  buildFourWheelChassisAndSuspension(ctx, {
    trackFront: trackF,
    trackRear: trackR,
    frontZ,
    rearZ,
    spokeCount: 7,
  });

  // Smooth Spline-Lofted Wedge Body + Open Carved Wheel Wells + Signature Front Face & Side Intakes
  buildSculptedCarBody(ctx, {
    frontZ,
    rearZ,
    trackFront: trackF,
    trackRear: trackR,
  });

  // Rear glass engine-bay deck louvers exposing the W16 / V12 / V8 powertrain underneath
  const deckY = Math.max(H * 0.64, spec.dims.groundClearance + spec.dims.wheelRadius * 1.76);
  for (let i = 0; i < 4; i++) {
    addBox(parts.cabin, W * 0.40, 0.018, 0.14, mats.glass, 0, deckY + 0.05 - i * 0.015, rearZ + 0.62 - i * 0.22, -0.16, 0, 0);
  }

  // Authentic visualDNA Powertrain (W16 quad-turbo, V12, Flat-6, V8, or Dual-Motor EV)
  buildSignaturePowertrain(ctx, { frontZ, rearZ, scale: 1.0 });
}
