import type { BuilderContext } from '../builders/builderUtils';
import { buildDetailedInternals } from '../internals/DetailedPowertrainFactory';

/**
 * Delegates to `buildDetailedInternals` so every procedural vehicle receives authentic,
 * zero-box sculpted CAD engines (W16/V12/V8/Flat-6/Inline/EV), multi-module batteries,
 * cooling radiators, cabin buckets, and Tier 2/3 micro-node registrations.
 */
export function buildSignaturePowertrain(
  ctx: BuilderContext,
  opts: {
    frontZ: number;
    rearZ: number;
    scale?: number;
  }
): void {
  const isMoto =
    ctx.spec.wheelCount === 2 ||
    ctx.spec.bodyArchetype === 'sport_bike' ||
    ctx.spec.bodyArchetype === 'cruiser_retro_bike';

  const nodes = buildDetailedInternals({
    spec: ctx.spec,
    mats: ctx.mats,
    parts: ctx.parts,
    isMoto,
    frontZ: opts.frontZ,
    rearZ: opts.rearZ,
    scale: opts.scale ?? (isMoto ? 0.68 : 0.94),
    injectWheels: false,
    injectSuspension: false,
    injectCabinAndCooling: false,
    markInternalOnly: false,
  });

  if (ctx.microNodes) {
    ctx.microNodes.push(...nodes);
  }
}
