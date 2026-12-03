import { buildFourWheelChassisAndSuspension, type BuilderContext } from './builderUtils';
import { buildSculptedCarBody } from '../features/BodySculptor';
import { buildSignaturePowertrain } from '../features/PowertrainXRayBuilder';

export function buildSedanCoupe(ctx: BuilderContext): void {
  const { spec } = ctx;
  const { width: W, wheelbase: WB, wheelWidth: ww } = spec.dims;

  const frontZ = WB * 0.5;
  const rearZ = -WB * 0.5;
  const track = W * 0.5 - ww * 0.46;

  buildFourWheelChassisAndSuspension(ctx, {
    trackFront: track,
    trackRear: track * 1.01,
    frontZ,
    rearZ,
    spokeCount: spec.subVariant === 'luxury' ? 10 : 5,
  });

  buildSculptedCarBody(ctx, {
    frontZ,
    rearZ,
    trackFront: track,
    trackRear: track * 1.01,
  });

  buildSignaturePowertrain(ctx, { frontZ, rearZ, scale: 1.0 });
}
