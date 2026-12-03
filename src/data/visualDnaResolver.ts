import type {
  BodyArchetype,
  EngineType,
  GrilleStyle,
  SubVariant,
  VehicleVisualDNA,
} from '../types/vehicle';

interface DnaResolveInput {
  id?: string;
  name: string;
  make: string;
  bodyArchetype: BodyArchetype;
  subVariant: SubVariant;
  grilleStyle: GrilleStyle;
  engineType: EngineType;
  engineLayout: 'front' | 'mid' | 'rear' | 'dual_motor';
  engineDesc: string;
  aeroWing: 'none' | 'ducktail' | 'active' | 'gt' | 'f1';
  spareRearWheel: boolean;
}

/**
 * Resolves exact, authentic real-world visualDNA for every vehicle in the 54+ catalog
 * and any unlisted custom vehicle searched by the user.
 */
export function resolveVisualDNA(v: DnaResolveInput): VehicleVisualDNA {
  const n = `${v.make} ${v.name} ${v.id || ''}`.toLowerCase();
  const ed = v.engineDesc.toLowerCase();

  // 1. Cylinder Count / Powertrain Architecture
  let cylinderCount: VehicleVisualDNA['internalLayout']['cylinderCount'] = 'V8';
  if (v.engineType === 'electric' || /ev|electric|motor|kwh/i.test(ed)) cylinderCount = 'Dual-Motor-EV';
  else if (/w16/i.test(ed) || /chiron|veyron|bolide|mistral/i.test(n)) cylinderCount = 'W16';
  else if (/v12/i.test(ed)) cylinderCount = 'V12';
  else if (/v10/i.test(ed)) cylinderCount = 'V10';
  else if (/flat-?6|boxer/i.test(ed) || /911|cayman|gt3|boxster/i.test(n)) cylinderCount = 'Flat-6';
  else if (/v-?twin|l-?twin|desmo/i.test(ed) || /harley|indian|ducati|diavel|panigale v2/i.test(n)) cylinderCount = 'V-Twin';
  else if (/v8/i.test(ed)) cylinderCount = 'V8';
  else if (/i6|inline-?6|straight-?6|v6/i.test(ed)) cylinderCount = 'Inline-6';
  else if (/i3|triple|3-cyl/i.test(ed) || /mt-09|speed triple|street triple/i.test(n)) cylinderCount = 'Inline-3';
  else if (/single|450cc|350cc/i.test(ed) || /dirt|ktm 450|crf|classic 350/i.test(n)) cylinderCount = 'Single';
  else if (/i4|inline-?4|998|999|1000|600/i.test(ed)) cylinderCount = 'Inline-4';

  // 2. Engine Position
  let enginePosition: VehicleVisualDNA['internalLayout']['enginePosition'] = 'front-longitudinal';
  if (v.engineType === 'electric' || v.engineLayout === 'dual_motor') enginePosition = 'skateboard-ev-pack';
  else if (v.bodyArchetype === 'cruiser_retro_bike') enginePosition = 'v-twin-exposed';
  else if (v.bodyArchetype === 'sport_bike') {
    enginePosition = /ducati|ktm/i.test(n) ? 'l-twin-trellis' : 'under-tank-inline4';
  } else if (v.engineLayout === 'rear' || /911/i.test(n)) enginePosition = 'rear-flat';
  else if (v.engineLayout === 'mid' || v.bodyArchetype === 'hypercar' || v.bodyArchetype === 'formula_race') {
    enginePosition = 'mid-rear';
  }

  // 3. Front Grille Signature
  let grilleShape: VehicleVisualDNA['frontDesign']['grilleShape'] = 'ferrari-wide-mouth';
  if (v.engineType === 'electric' || v.grilleStyle === 'ev_smooth') grilleShape = 'none-ev';
  else if (/bugatti/i.test(n) || v.grilleStyle === 'horseshoe') grilleShape = 'bugatti-horseshoe';
  else if (/bmw/i.test(n) || v.grilleStyle === 'kidney') grilleShape = 'bmw-twin-kidney';
  else if (/porsche/i.test(n)) grilleShape = 'porsche-smooth-nose';
  else if (/lamborghini/i.test(n)) grilleShape = 'lamborghini-y-intakes';
  else if (/jeep|wrangler|thar|bronco|hummer/i.test(n) || v.grilleStyle === 'slats') grilleShape = 'jeep-seven-slot';
  else if (/mercedes|amg|g63|maybach|rolls/i.test(n)) grilleShape = 'mercedes-panamericana';
  else if (/nissan|gt-r|gtr|skyline|supra|subaru|civic|evo/i.test(n)) grilleShape = 'gtr-v-motion';
  else if (/ferrari|mclaren|pagani|koenigsegg|aston|maserati/i.test(n)) grilleShape = 'ferrari-wide-mouth';
  else if (v.bodyArchetype === 'suv_truck') grilleShape = 'mercedes-panamericana';
  else grilleShape = 'ferrari-wide-mouth';

  // 4. Headlight Signature
  let headlightStyle: VehicleVisualDNA['frontDesign']['headlightStyle'] = 'angular-drl-blade';
  if (v.bodyArchetype === 'cruiser_retro_bike') headlightStyle = 'single-round-retro';
  else if (v.bodyArchetype === 'sport_bike') headlightStyle = 'twin-asymmetrical-bike';
  else if (/bugatti|chiron|veyron|rimac/i.test(n)) headlightStyle = 'quad-led-slits';
  else if (/f40|miata|rx-7|rx7|nsx 199|countach|diablo|testarossa/i.test(n)) headlightStyle = 'pop-up';
  else if (/porsche|911|g63|g-wagon|wrangler|defender|bronco|thar|mini|challenger/i.test(n)) headlightStyle = 'round-halo';
  else headlightStyle = 'angular-drl-blade';

  // 5. Silhouette: Nose Slope, Cabin Style & Rear Style
  let noseSlope: VehicleVisualDNA['noseSlope'] = 'long-hood';
  if (v.bodyArchetype === 'hypercar' || v.bodyArchetype === 'formula_race') noseSlope = 'wedge-sharp';
  else if (v.bodyArchetype === 'suv_truck') noseSlope = /urus|cayenne/i.test(n) ? 'long-hood' : 'flat-blunt';
  else if (v.subVariant === 'muscle' || v.subVariant === 'coupe' || v.subVariant === 'luxury') noseSlope = 'long-hood';
  else if (/cybertruck|rivian/i.test(n)) noseSlope = 'wedge-sharp';

  let cabinStyle: VehicleVisualDNA['cabinStyle'] = 'fastback-coupe';
  if (v.subVariant === 'f1') cabinStyle = 'open-cockpit-halo';
  else if (v.subVariant === 'pickup') cabinStyle = 'pickup-crew-cab';
  else if (v.bodyArchetype === 'suv_truck') cabinStyle = /urus/i.test(n) ? 'fastback-coupe' : 'boxy-upright';
  else if (v.bodyArchetype === 'hypercar' || v.subVariant === 'lmp') cabinStyle = 'teardrop-canopy';
  else if (v.subVariant === 'sedan' || v.subVariant === 'luxury' || v.subVariant === 'wagon') cabinStyle = 'three-box-sedan';
  else cabinStyle = 'fastback-coupe';

  let rearStyle: VehicleVisualDNA['rearStyle'] = 'kammback-diffuser';
  if (v.subVariant === 'pickup') rearStyle = 'open-bed';
  else if (v.spareRearWheel) rearStyle = 'spare-tire-tailgate';
  else if (v.aeroWing === 'gt' || v.aeroWing === 'f1' || /gt3|senna|jesko|valkyrie|zonda r|f40/i.test(n)) {
    rearStyle = 'gt-swan-wing';
  } else if (v.aeroWing === 'ducktail' || v.subVariant === 'muscle' || v.subVariant === 'coupe') {
    rearStyle = 'ducktail';
  } else if (v.bodyArchetype === 'sport_bike' || v.bodyArchetype === 'cruiser_retro_bike') {
    rearStyle = 'twin-underglow-exhaust';
  }

  // 6. Side Profile, Fender Flares & Exhaust Layout
  let sideIntake: VehicleVisualDNA['sideDesign']['sideIntake'] = 'flat-door-cladding';
  if (/bugatti|chiron|veyron/i.test(n)) sideIntake = 'bugatti-c-line';
  else if (/audi r8|r8|mclaren|koenigsegg/i.test(n)) sideIntake = 'exposed-carbon-blade';
  else if (v.bodyArchetype === 'hypercar' || v.subVariant === 'lmp' || v.subVariant === 'gt3') sideIntake = 'side-scallop-vent';
  else if (v.bodyArchetype === 'sport_bike' || v.bodyArchetype === 'cruiser_retro_bike') sideIntake = 'open-tube-frame';

  let fenderFlare: VehicleVisualDNA['sideDesign']['fenderFlare'] = 'sculpted-haunch';
  if (v.subVariant === 'f1') fenderFlare = 'open-wheel-carbon';
  else if (v.bodyArchetype === 'suv_truck') fenderFlare = 'high-clearance-offroad';
  else if (/gt3|rally|raptor|hellcat|widebody|gt-r|gtr|lbwk|m3|m4/i.test(n)) fenderFlare = 'widebody-bolted';

  let exhaustLayout: VehicleVisualDNA['sideDesign']['exhaustLayout'] = 'quad-round';
  if (v.engineType === 'electric') exhaustLayout = 'none-ev';
  else if (v.bodyArchetype === 'cruiser_retro_bike') exhaustLayout = 'side-exit';
  else if (v.bodyArchetype === 'sport_bike') exhaustLayout = /ducati|panigale/i.test(n) ? 'twin-underseat-bike' : 'shorty-gp-pipe';
  else if (/g63|g-wagon|viper/i.test(n)) exhaustLayout = 'side-exit';
  else if (/lamborghini|pagani|mclaren|koenigsegg|porsche|911|gt3|corvette z06/i.test(n)) exhaustLayout = 'center-hex';
  else exhaustLayout = 'quad-round';

  return {
    noseSlope,
    cabinStyle,
    rearStyle,
    frontDesign: {
      grilleShape,
      headlightStyle,
    },
    sideDesign: {
      sideIntake,
      fenderFlare,
      exhaustLayout,
    },
    internalLayout: {
      enginePosition,
      cylinderCount,
    },
  };
}
