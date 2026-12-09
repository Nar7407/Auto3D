import { normalizeOfficialPaint } from './oemPaintLibrary';
import type {
  GunInternals,
  GunPartInfo,
  GunPlatform,
  GunSpec,
  OfficialPaintOption,
  PaintFinish,
  VehicleVisualDNA,
} from '../types/vehicle';

/**
 * Shared neutral visual-DNA so GunSpec can ride the existing catalog shape.
 * The dedicated GunShowroom below never consumes these vehicle-only fields.
 */
const GUN_VISUAL_DNA: VehicleVisualDNA = {
  noseSlope: 'flat-blunt',
  cabinStyle: 'boxy-upright',
  rearStyle: 'ducktail',
  frontDesign: { grilleShape: 'none-ev', headlightStyle: 'angular-drl-blade' },
  sideDesign: {
    sideIntake: 'flat-door-cladding',
    fenderFlare: 'sculpted-haunch',
    exhaustLayout: 'none-ev',
  },
  internalLayout: { enginePosition: 'front-longitudinal', cylinderCount: 'Inline-4' },
};

/** Mil-Spec / Cerakote finish set shared by every firearm. */
const FINISH_SEEDS: Array<{ name: string; hex: string; finish: PaintFinish; metalness: number; roughness: number }> = [
  { name: 'Nitride Black', hex: '#17191c', finish: 'Matte / Satin', metalness: 0.55, roughness: 0.46 },
  { name: 'FDE', hex: '#a08d70', finish: 'Matte / Satin', metalness: 0.18, roughness: 0.62 },
  { name: 'OD Green', hex: '#4a5340', finish: 'Matte / Satin', metalness: 0.2, roughness: 0.6 },
  { name: 'Brushed Stainless', hex: '#b9bcc1', finish: 'Metallic', metalness: 0.95, roughness: 0.24 },
  { name: 'TiN Gold', hex: '#c9a34a', finish: 'Metallic', metalness: 1.0, roughness: 0.16 },
  { name: 'Blued Steel & Walnut', hex: '#3b2a20', finish: 'Gloss', metalness: 0.62, roughness: 0.3 },
];

export function gunFinishes(make: string): OfficialPaintOption[] {
  return FINISH_SEEDS.map((seed, idx) =>
    normalizeOfficialPaint(
      { ...seed, paintCode: `CER-${idx + 1}`, manufacturer: make },
      make,
      idx
    )
  );
}

const part = (
  key: string,
  title: string,
  subsystem: string,
  material: string,
  weightG: number,
  spec: string,
  notes: string
): GunPartInfo => ({ key, title, subsystem, material, weightG, spec, notes });

function partsFor(platform: GunPlatform): GunPartInfo[] {
  if (platform === 'PISTOL') {
    return [
      part('upper', 'Slide', 'Upper Assembly', 'Nitrided 17-4 Stainless Steel', 320, '241 mm · Front & Rear Serrations', 'Cold-forged slide with milled optic cut and loaded-chamber indicator.'),
      part('lower', 'Polymer Frame', 'Lower Assembly', 'Glass-Filled Nylon Polymer', 180, '22° Grip Angle · 3-Pin Block', 'Short-frame polymer receiver with reversible magazine catch.'),
      part('barrel', 'Cold-Hammered Barrel', 'Barrel Assembly', '416R Stainless / Tenifer', 180, '114 mm · 1:9.84" Twist', 'Polygonal rifling reduces gas leakage and extends service life.'),
      part('handguard', 'Guide Rod Assembly', 'Recoil System', 'Captured Steel / Polymer', 45, 'Dual Captive Spring', 'Captured recoil spring keeps the slide on-axis during cycling.'),
      part('muzzle', 'Crown & Muzzle', 'Muzzle End', 'Nitrided Steel', 20, '11° Target Crown', 'Recessed crown protects the bore edge from impact damage.'),
      part('optic', 'Optic Cut & Iron Sights', 'Sighting', 'Aluminum Plate / Steel Sights', 30, 'MOS Footprint · 3-Dot', 'Direct-mount optic cut with co-witnessed three-dot irons.'),
      part('bcg', 'Striker Assembly', 'Fire Control', 'Nitrided Steel', 55, '5.5 lb Trigger Break', 'Pre-tensioned striker with drop-safety plunger.'),
      part('stock', 'Backstrap Module', 'Ergonomics', 'Interchangeable Polymer', 25, 'Beavertail · Medium', 'Swappable backstrap tunes reach and recoil impulse.'),
      part('magazine', 'Detachable Magazine', 'Feeding', 'Steel-Lined Polymer', 80, '17-Round · Double Stack', 'Staggered double-column magazine with witness holes.'),
    ];
  }

  if (platform === 'SHOTGUN') {
    return [
      part('upper', 'Receiver', 'Upper Assembly', 'Aircraft-Grade Aluminum', 420, 'Picatinny Top Rail', 'Anodized receiver with drilled-and-tapped optic mounting.'),
      part('lower', 'Trigger Group', 'Lower Assembly', 'Steel / Polymer Housing', 210, 'Combat Trigger · 5.5 lb', 'Self-regulating gas piston lives forward of the trigger group.'),
      part('barrel', 'Barrel', 'Barrel Assembly', 'Chrome-Lined Steel', 780, '470 mm · 18.5 in', 'Chrome-lined bore handles buckshot and slug loads.'),
      part('handguard', 'Forend', 'Support Hand', 'Glass-Reinforced Polymer', 120, 'M-LOK Slots', 'Short forend shrouds the dual gas pistons.'),
      part('muzzle', 'Choke & Muzzle', 'Muzzle End', 'Steel', 45, 'Modified Choke', 'Threaded choke constricts the shot column for tighter patterns.'),
      part('optic', 'Ghost Ring Sights', 'Sighting', 'Steel / Tritium', 40, 'Adjustable Ghost Ring', 'Fast-acquisition aperture rear with protected front post.'),
      part('bcg', 'Rotating Bolt', 'Action', 'Chrome-Plated Steel', 260, '3-Lug Rotating Head', 'Auto-regulating gas system cycles light and magnum loads.'),
      part('stock', 'Collapsible Stock', 'Shoulder Support', 'Polymer / Aluminum Tube', 320, '3-Position · Recoil Pad', 'Telescoping stock with a deformable recoil pad.'),
      part('magazine', 'Tubular Magazine', 'Feeding', 'Aluminum Tube / Steel Follower', 240, '6-Round · 2.75 in', 'Fixed tube magazine with a shell-follower and spring.'),
    ];
  }

  const arParts = [
    part('upper', 'Upper Receiver', 'Upper Assembly', '7075-T6 Forged Aluminum', 260, 'Mil-Spec 1913 Rail', 'Flat-top upper with a forward assist and ejection-port cover.'),
    part('lower', 'Lower Receiver', 'Lower Assembly', '7075-T6 Forged Aluminum', 290, 'Ambidextrous Controls', 'Serialized lower housing the fire-control group and magazine well.'),
    part('barrel', 'Barrel', 'Barrel Assembly', 'Cold-Hammer-Forged 4150 Steel', 640, '368 mm · 1:7" Twist', 'Chrome-lined bore with a mid-length gas port.'),
    part('handguard', 'Free-Float Handguard', 'Support Hand', 'Extruded 6061 Aluminum', 230, 'M-LOK · 13 in', 'Free-floating rail isolates the barrel for repeatable accuracy.'),
    part('muzzle', 'Muzzle Device', 'Muzzle End', 'Heat-Treated Steel', 90, '1/2×28 Thread · Flash Hider', 'Three-prong flash hider mitigates muzzle bloom.'),
    part('optic', 'Optical Sight', 'Sighting', 'Forged Aluminum / Glass', 310, '2 MOA Red Dot', 'Parallax-free red dot with a 50,000-hour battery life.'),
    part('bcg', 'Bolt Carrier Group', 'Fire Control', 'Phosphate Steel / Chrome Lined', 340, 'Direct Impingement', 'Carrier key, rotating bolt, and extractor ride inside the upper.'),
    part('stock', 'Collapsible Stock', 'Shoulder Support', 'Polymer / Mil-Spec Buffer Tube', 280, '6-Position', 'Adjustable stock houses the buffer and action spring.'),
    part('magazine', 'Detachable Magazine', 'Feeding', 'Aluminum / Polymer', 150, '30-Round STANAG', 'Curved double-column magazine with anti-tilt follower.'),
  ];

  if (platform === 'AK') {
    return arParts.map((p) =>
      p.key === 'bcg'
        ? part('bcg', 'Long-Stroke Piston & Bolt', 'Fire Control', 'Chromed Steel', 420, 'Long-Stroke Gas Piston', 'Piston is fixed to the carrier and rides above the barrel.')
        : p.key === 'magazine'
          ? part('magazine', 'Detachable Magazine', 'Feeding', 'Steel / Ribbed', 190, '30-Round · 7.62×39', 'Rock-and-lock steel magazine with heavy ribbing.')
          : p
    );
  }

  if (platform === 'BATTLE_RIFLE' || platform === 'ANTI_MATERIAL') {
    return arParts.map((p) =>
      p.key === 'bcg'
        ? part('bcg', 'Short-Stroke Piston & BCG', 'Fire Control', 'Chromed Steel', 520, 'Short-Stroke Gas Piston', 'Op-rod driven carrier keeps fouling out of the receiver.')
        : p.key === 'magazine'
          ? part('magazine', 'Detachable Magazine', 'Feeding', 'Steel', 260, platform === 'ANTI_MATERIAL' ? '10-Round · .50 BMG' : '20-Round · 7.62×51', 'Heavy steel magazine with a reinforced feed lip.')
          : p
    );
  }

  return arParts;
}

function internalsFor(platform: GunPlatform): GunInternals {
  if (platform === 'PISTOL') {
    return {
      bcg: 'Striker-fired slide with a nitrided striker channel',
      firingPin: 'Spring-loaded striker with drop-safety plunger',
      gasSystem: 'Short-recoil, locked-breech (Browning tilting barrel)',
      recoilSpring: 'Dual captive recoil spring on a polymer guide rod',
      magazineStack: 'Staggered 17-round double-column stack',
    };
  }
  if (platform === 'SHOTGUN') {
    return {
      bcg: 'Rotating 3-lug bolt with an auto-regulating gas piston',
      firingPin: 'Chrome-plated free-floating firing pin',
      gasSystem: 'Dual self-regulating gas pistons forward of the forend',
      recoilSpring: 'In-stock action spring behind the bolt carrier',
      magazineStack: '6-round tubular magazine with a steel follower',
    };
  }
  const ak = platform === 'AK';
  return {
    bcg: ak ? 'Long-stroke gas piston fixed to the bolt carrier' : 'Direct-impingement bolt carrier group',
    firingPin: 'Free-floating firing pin retained by the bolt cross-pin',
    gasSystem: ak ? 'Long-stroke gas piston above the barrel' : 'Mid-length direct-impingement gas tube',
    recoilSpring: 'In-stock action spring behind the buffer',
    magazineStack: ak ? '30-round ribbed steel rock-and-lock magazine' : '30-round curved STANAG magazine',
  };
}

interface GunSeed {
  id: string;
  name: string;
  make: string;
  platform: GunPlatform;
  caliber: string;
  fireRateRpm: number;
  muzzleVelocity: number;
  weightKg: number;
  action: string;
  barrelLength: string;
  capacity: number;
  effectiveRange: string;
  tagline: string;
}

function g(seed: GunSeed): GunSpec {
  const weightLbs = Math.round(seed.weightKg * 2.20462 * 10) / 10;
  return {
    kind: 'gun',
    id: seed.id,
    name: seed.name,
    make: seed.make,
    category: 'sports_sedan',
    categoryLabel: 'Firearm',
    tagline: seed.tagline,
    bodyArchetype: 'sedan_coupe',
    subVariant: 'coupe',
    grilleStyle: 'mesh',
    wheelCount: 4,
    engineType: 'ice',
    engineLayout: 'front',
    engineDesc: `${seed.caliber} · ${seed.action}`,
    drivetrain: seed.action,
    aeroWing: 'none',
    roofRack: false,
    spareRearWheel: false,
    visualDNA: GUN_VISUAL_DNA,
    dims: {
      length: 1.0,
      width: 0.12,
      height: 0.26,
      wheelbase: 0,
      groundClearance: 0,
      wheelRadius: 0,
      wheelWidth: 0,
    },
    specs: { hp: 0, zeroToSixty: 0, topSpeedMph: 0, weightLbs },
    paints: gunFinishes(seed.make),
    trims: [{ name: 'Factory Standard', price: 0 }],
    platform: seed.platform,
    caliber: seed.caliber,
    fireRateRpm: seed.fireRateRpm,
    muzzleVelocity: seed.muzzleVelocity,
    weightKg: seed.weightKg,
    action: seed.action,
    barrelLength: seed.barrelLength,
    capacity: seed.capacity,
    effectiveRange: seed.effectiveRange,
    parts: partsFor(seed.platform),
    internals: internalsFor(seed.platform),
  };
}

/** 8 procedural fallback firearms — real .glb variants override the preview. */
export const GUN_CATALOG: GunSpec[] = [
  g({
    id: 'gun-colt-m4a1',
    name: 'M4A1',
    make: 'Colt',
    platform: 'AR',
    caliber: '5.56×45mm NATO',
    fireRateRpm: 800,
    muzzleVelocity: 910,
    weightKg: 3.4,
    action: 'Gas-Operated Direct Impingement',
    barrelLength: '14.5 in (368 mm)',
    capacity: 30,
    effectiveRange: '500 m',
    tagline: 'The benchmark carbine — flat-shooting, modular, and endlessly adaptable.',
  }),
  g({
    id: 'gun-hk-hk416',
    name: 'HK416',
    make: 'Heckler & Koch',
    platform: 'AR',
    caliber: '5.56×45mm NATO',
    fireRateRpm: 850,
    muzzleVelocity: 917,
    weightKg: 3.85,
    action: 'Short-Stroke Gas Piston',
    barrelLength: '14.5 in (368 mm)',
    capacity: 30,
    effectiveRange: '500 m',
    tagline: 'Piston-driven reliability that keeps the receiver clean and cool.',
  }),
  g({
    id: 'gun-kalashnikov-ak47',
    name: 'AK-47',
    make: 'Kalashnikov',
    platform: 'AK',
    caliber: '7.62×39mm',
    fireRateRpm: 600,
    muzzleVelocity: 715,
    weightKg: 4.3,
    action: 'Long-Stroke Gas Piston',
    barrelLength: '16.3 in (415 mm)',
    capacity: 30,
    effectiveRange: '350 m',
    tagline: 'Heavy-hitting and battle-proven, engineered for abuse.',
  }),
  g({
    id: 'gun-fn-scar-h',
    name: 'SCAR-H',
    make: 'FN Herstal',
    platform: 'BATTLE_RIFLE',
    caliber: '7.62×51mm NATO',
    fireRateRpm: 625,
    muzzleVelocity: 870,
    weightKg: 4.5,
    action: 'Short-Stroke Gas Piston',
    barrelLength: '16.25 in (413 mm)',
    capacity: 20,
    effectiveRange: '600 m',
    tagline: 'A hard-hitting battle rifle with a folding stock and ambidextrous controls.',
  }),
  g({
    id: 'gun-sig-mcx',
    name: 'MCX Virtus',
    make: 'SIG Sauer',
    platform: 'AR',
    caliber: '5.56×45mm NATO',
    fireRateRpm: 850,
    muzzleVelocity: 880,
    weightKg: 3.5,
    action: 'Short-Stroke Gas Piston',
    barrelLength: '16 in (406 mm)',
    capacity: 30,
    effectiveRange: '500 m',
    tagline: 'Suppressor-ready piston carbine with a modular handguard.',
  }),
  g({
    id: 'gun-glock-17',
    name: 'G17 Gen5',
    make: 'Glock',
    platform: 'PISTOL',
    caliber: '9×19mm Parabellum',
    fireRateRpm: 400,
    muzzleVelocity: 375,
    weightKg: 0.71,
    action: 'Striker-Fired Short Recoil',
    barrelLength: '4.49 in (114 mm)',
    capacity: 17,
    effectiveRange: '50 m',
    tagline: 'The duty pistol standard: light, simple, and relentlessly reliable.',
  }),
  g({
    id: 'gun-barrett-m82a1',
    name: 'M82A1',
    make: 'Barrett',
    platform: 'ANTI_MATERIAL',
    caliber: '.50 BMG (12.7×99mm)',
    fireRateRpm: 550,
    muzzleVelocity: 853,
    weightKg: 14.0,
    action: 'Short-Recoil Semi-Automatic',
    barrelLength: '29 in (737 mm)',
    capacity: 10,
    effectiveRange: '1,800 m',
    tagline: 'Anti-materiel reach: a .50 BMG semi-auto built for extreme distance.',
  }),
  g({
    id: 'gun-benelli-m4',
    name: 'M4 Tactical',
    make: 'Benelli',
    platform: 'SHOTGUN',
    caliber: '12 Gauge',
    fireRateRpm: 300,
    muzzleVelocity: 480,
    weightKg: 3.6,
    action: 'Auto-Regulating Gas Piston',
    barrelLength: '18.5 in (470 mm)',
    capacity: 6,
    effectiveRange: '50 m',
    tagline: 'A combat shotgun with a rotating bolt and soft-shooting gas action.',
  }),
];

export function findGun(id: string): GunSpec {
  return GUN_CATALOG.find((gun) => gun.id === id) || GUN_CATALOG[0];
}

export function gunByMake(make: string): GunSpec {
  return GUN_CATALOG.find((gun) => gun.make === make) || GUN_CATALOG[0];
}
