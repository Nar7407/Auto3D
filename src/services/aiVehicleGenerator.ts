import { ARCHETYPE_DEFAULT_DIMS } from '../data/vehicleCatalog';
import { resolveVisualDNA } from '../data/visualDnaResolver';
import type {
  AIProviderConfig,
  AIProviderType,
  BodyArchetype,
  EngineType,
  GrilleStyle,
  PaintOption,
  SubVariant,
  TrimOption,
  VehicleCategory,
  VehicleSpec,
  VehicleVisualDNA,
} from '../types/vehicle';

const STORAGE_KEY = 'atelier_motor_ai_config_v2';

export const PROVIDER_DEFAULTS: Record<AIProviderType, { baseUrl: string; model: string }> = {
  gemini: {
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    model: 'gemini-2.5-flash',
  },
  openai: {
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
  },
  anthropic: {
    baseUrl: 'https://api.anthropic.com/v1',
    model: 'claude-sonnet-4-6',
  },
};

export function loadAIConfig(): AIProviderConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AIProviderConfig>;
      const provider: AIProviderType =
        parsed.provider === 'openai' || parsed.provider === 'anthropic' ? parsed.provider : 'gemini';
      return {
        provider,
        baseUrl: parsed.baseUrl || PROVIDER_DEFAULTS[provider].baseUrl,
        model: parsed.model || PROVIDER_DEFAULTS[provider].model,
        apiKey: parsed.apiKey || '',
      };
    }
  } catch {
    // ignore localStorage errors in sandboxed iframes
  }
  return {
    provider: 'gemini',
    baseUrl: PROVIDER_DEFAULTS.gemini.baseUrl,
    model: PROVIDER_DEFAULTS.gemini.model,
    apiKey: '',
  };
}

export function saveAIConfig(cfg: AIProviderConfig): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    // ignore storage errors
  }
}

function hashStr(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function slugify(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'custom-vehicle'
  );
}

function titleCase(str: string): string {
  return str
    .trim()
    .split(/\s+/)
    .map((w) => (w.length <= 3 && /^[a-z0-9-]+$/i.test(w) ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1)))
    .join(' ');
}

export function classifyVehicleOffline(queryRaw: string): VehicleSpec {
  const q = queryRaw.trim();
  const ql = q.toLowerCase();
  const h = hashStr(ql);

  const isMoto =
    /(bike|moto|ducati|kawasaki|ninja|yamaha|harley|triumph|ktm|royal enfield|hayabusa|gsx|cbr|r1|r6|panigale|vespa|scooter|chopper|bobber|cruiser|streetfighter|mt-|z900|s1000|r1250|r1300|indian |aprilia|mv agusta|husqvarna|bajaj|pulsar|apache|bullet|meteor|himalayan|africa twin|goldwing|sportster|softail|fat boy|diavel|scrambler|dirt|motocross|crf|yz450|kx450)/i.test(
      ql
    );

  const isF1OrRace =
    /(formula|f1|indy|le mans|lmp|gt3|gt4|nascar|wrc|rally|bolide|valkyrie amr|track car|race car|monoposto|dallara|dtm)/i.test(
      ql
    );

  const isSuvOrTruck =
    /(suv|truck|pickup|4x4|off-road|offroad|jeep|wrangler|defender|land cruiser|raptor|f-150|f150|silverado|ram |tacoma|tundra|hilux|bronco|hummer|cybertruck|g-wagon|g63|g550|thar|fortuner|pajero|patrol|rivian|escalade|range rover|cayenne|urus|cullinan|bentayga|jimny|scorpio|bolero|xuv|safari|gladiator|titan|sierra)/i.test(
      ql
    );

  const isHypercar =
    /(hypercar|supercar|bugatti|ferrari|lamborghini|mclaren|koenigsegg|pagani|rimac|pininfarina|zenvo|hennessey|ssc|apollo|lotus evija|valkyrie|chiron|veyron|aventador|huracan|revuelto|laferrari|enzo|f40|f50|f8|488|458|296|sf90|720s|765lt|senna|p1|jesko|agera|regera|huayra|zonda|utopia|gt3 rs|carrera gt|918|ford gt|corvette|nsx|r8|amg one|mc20|maserati mc)/i.test(
      ql
    );

  const isElectric =
    /(tesla|ev|electric|taycan|rivian|lucid|rimac|polestar|ioniq|byd|cybertruck|nevera|evija|eqs|eqe|e-tron|model s|model 3|model x|model y|plaid|xiaomi su7|nio|xpeng|livewire|zero sr)/i.test(
      ql
    );

  const isHybrid =
    !isElectric && /(hybrid|phev|revuelto|sf90|p1|918|laferrari|artura|296|valkyrie|nsx|prius|e-performance|e-tech)/i.test(ql);

  let bodyArchetype: BodyArchetype = 'sedan_coupe';
  let subVariant: SubVariant = 'sedan';
  let category: Exclude<VehicleCategory, 'all'> = 'sports_sedan';
  let categoryLabel = 'Sports Sedan';
  let grilleStyle: GrilleStyle = isElectric ? 'ev_smooth' : 'mesh';
  let engineLayout: VehicleSpec['engineLayout'] = isElectric ? 'dual_motor' : 'front';
  let aeroWing: VehicleSpec['aeroWing'] = 'none';
  let roofRack = false;
  let spareRearWheel = false;
  let hp = 320 + (h % 260);
  let weight = 3550 + (h % 650);
  let top = 155 + (h % 38);
  let zero = +(4.8 - ((h % 14) * 0.1)).toFixed(1);
  let drivetrain = isElectric ? 'AWD' : 'RWD';
  let engineDesc = isElectric ? 'Dual-Motor 95 kWh EV' : '3.0L Twin-Turbo I6';

  if (isMoto) {
    category = 'motorcycle';
    engineLayout = 'mid';
    drivetrain = 'Chain RWD';
    const isCruiser = /(harley|cruiser|chopper|bobber|indian|fat boy|sportster|softail|goldwing|diavel|vulcan|rebel|meteor|avenger)/i.test(ql);
    const isRetro = /(royal enfield|classic|bullet|bonneville|triumph|scrambler|retro|cafe racer|z900rs|cb1100|w800|norton|bsa|jawa)/i.test(ql);
    const isDirt = /(dirt|motocross|sx-f|crf|yz450|kx450|enduro|exc|wr450|rm-z)/i.test(ql);
    const isAdventure = /(gs|adventure|africa twin|multistrada|tenere|tiger|himalayan|v-strom|versys|pan america)/i.test(ql);
    const isNaked = /(naked|mt-|duke|streetfighter|z900|z1000|monster|tuono|brutale|cb1000r|speed triple|street triple|pulsar|apache)/i.test(ql);

    if (isCruiser || isRetro) {
      bodyArchetype = 'cruiser_retro_bike';
      subVariant = isCruiser ? 'cruiser' : 'retro';
      categoryLabel = isCruiser ? 'Cruiser' : 'Retro Roadster';
      grilleStyle = 'bar';
      hp = isCruiser ? 88 + (h % 55) : 32 + (h % 65);
      weight = isCruiser ? 580 + (h % 150) : 420 + (h % 95);
      top = isCruiser ? 115 + (h % 28) : 95 + (h % 35);
      zero = +(isCruiser ? 4.2 : 5.4);
      engineDesc = isCruiser ? '1800cc Air-Cooled V-Twin' : '650cc Classic Parallel Twin';
    } else {
      bodyArchetype = 'sport_bike';
      subVariant = isDirt ? 'dirt' : isAdventure ? 'adventure' : isNaked ? 'naked' : 'superbike';
      categoryLabel = isDirt ? 'Dirt Bike' : isAdventure ? 'Adventure Bike' : isNaked ? 'Naked Streetfighter' : 'Superbike';
      grilleStyle = 'splitter';
      aeroWing = subVariant === 'superbike' ? 'active' : 'none';
      hp = isDirt ? 55 + (h % 15) : isAdventure ? 125 + (h % 40) : isNaked ? 120 + (h % 65) : 195 + (h % 65);
      weight = isDirt ? 225 + (h % 25) : isAdventure ? 495 + (h % 60) : 425 + (h % 45);
      top = isDirt ? 82 : isAdventure ? 138 : isNaked ? 158 : 186 + (h % 24);
      zero = +(isDirt ? 3.7 : isAdventure ? 3.4 : 2.7);
      engineDesc = isElectric
        ? '110 kW Direct-Drive E-Moto'
        : isDirt
          ? '450cc SOHC Single'
          : isAdventure
            ? '1250cc Adventure Twin'
            : '998cc DOHC Inline-4';
    }
  } else if (isF1OrRace) {
    bodyArchetype = 'formula_race';
    category = 'formula_race';
    const isF1 = /(f1|formula|indy|dallara|monoposto)/i.test(ql);
    const isRally = /(rally|wrc)/i.test(ql);
    const isGt = /(gt3|gt4|nascar|dtm)/i.test(ql);
    subVariant = isF1 ? 'f1' : isRally ? 'rally' : isGt ? 'gt3' : 'lmp';
    categoryLabel = isF1 ? 'Formula Racer' : isRally ? 'WRC Rally' : isGt ? 'GT3 Racer' : 'Le Mans Prototype';
    engineLayout = isRally ? 'front' : 'mid';
    aeroWing = isF1 ? 'f1' : 'gt';
    grilleStyle = 'splitter';
    drivetrain = isRally ? 'AWD' : 'RWD';
    hp = isF1 ? 980 : isRally ? 510 : 660;
    weight = isF1 ? 1760 : isRally ? 2780 : 2420;
    top = isF1 ? 228 : isRally ? 132 : 206;
    zero = isF1 ? 2.1 : 2.6;
    engineDesc = isF1 ? '1.6L V6 Turbo Hybrid' : isRally ? '1.6L Turbo Rally Hybrid' : '4.0L Motorsport V8';
  } else if (isSuvOrTruck) {
    bodyArchetype = 'suv_truck';
    category = 'suv_truck';
    const isPickup = /(truck|pickup|raptor|f-150|f150|silverado|ram |tacoma|tundra|hilux|cybertruck|rivian r1t|gladiator|titan|sierra)/i.test(ql);
    subVariant = isPickup ? 'pickup' : 'suv';
    categoryLabel = isPickup ? 'Off-Road Truck' : 'Off-Road SUV';
    grilleStyle = isElectric ? 'ev_smooth' : /(jeep|g63|thar)/i.test(ql) ? 'slats' : 'bar';
    roofRack = true;
    spareRearWheel = !isPickup && !/(urus|cayenne|escalade)/i.test(ql);
    drivetrain = '4WD';
    hp = isElectric ? 780 : 380 + (h % 280);
    weight = isPickup ? 5850 : 5150;
    top = 122 + (h % 32);
    zero = +(isElectric ? 3.1 : 5.4);
    engineDesc = isElectric ? 'Quad-Motor 135 kWh EV' : '4.0L Twin-Turbo V8';
  } else if (isHypercar) {
    bodyArchetype = 'hypercar';
    category = 'hypercar';
    subVariant = /(bugatti|koenigsegg|pagani|rimac|valkyrie|p1|918|laferrari|revuelto)/i.test(ql) ? 'hypercar' : 'supercar';
    categoryLabel = subVariant === 'hypercar' ? 'Hypercar' : 'Supercar';
    grilleStyle = /bugatti/i.test(ql) ? 'horseshoe' : isElectric ? 'ev_smooth' : 'splitter';
    engineLayout = isElectric ? 'dual_motor' : 'mid';
    aeroWing = subVariant === 'hypercar' ? 'active' : 'gt';
    drivetrain = /ferrari|mclaren|koenigsegg|pagani|gt3/i.test(ql) ? 'RWD' : 'AWD';
    hp = subVariant === 'hypercar' ? 980 + (h % 620) : 640 + (h % 260);
    weight = isElectric ? 4650 : 3220 + (h % 480);
    top = 205 + (h % 45);
    zero = +(2.6 - (h % 6) * 0.1).toFixed(1);
    engineDesc = isElectric ? 'Quad-Motor 120 kWh EV' : isHybrid ? '4.0L Twin-Turbo V8 Hybrid' : '6.0L Naturally Aspirated V12';
  } else {
    bodyArchetype = 'sedan_coupe';
    category = 'sports_sedan';
    const isMuscle = /(mustang|camaro|challenger|charger|hellcat|firebird|gto|chevelle|trans am)/i.test(ql);
    const isLux = /(rolls|bentley|maybach|s-class|s63|s580|7 series|phantom|ghost|flying spur|century)/i.test(ql);
    const isWagon = /(avant|wagon|touring|estate|shooting brake)/i.test(ql);
    const isCoupe = /(coupe|gt-r|gtr|supra|rx-7|rx7|silvia|350z|370z|400z|miata|mx-5|brz|gr86|m4|m2|911|cayman|boxster|amg gt|lfa|lc500|delorean|dmc)/i.test(ql);
    subVariant = isMuscle ? 'muscle' : isLux ? 'luxury' : isWagon ? 'wagon' : isCoupe ? 'coupe' : 'sedan';
    categoryLabel = isMuscle ? 'Muscle Car' : isLux ? 'Luxury Saloon' : isWagon ? 'Performance Wagon' : isCoupe ? 'Sports Coupe' : 'Sports Sedan';
    grilleStyle = /bmw/i.test(ql) ? 'kidney' : isLux ? 'slats' : isElectric ? 'ev_smooth' : isMuscle ? 'bar' : 'mesh';
    aeroWing = isCoupe || isMuscle ? 'ducktail' : 'none';
    hp = isElectric ? 670 : isMuscle ? 520 + (h % 220) : isLux ? 540 : 310 + (h % 240);
    weight = isLux ? 5250 : isMuscle ? 3950 : 3520;
    top = 158 + (h % 38);
    zero = +(isElectric ? 2.8 : 4.2);
    engineDesc = isElectric ? 'Dual-Motor 100 kWh EV' : isMuscle ? '5.0L Supercharged V8' : '3.0L Twin-Turbo I6';
  }

  const palettePool: PaintOption[][] = [
    [
      { name: 'Cobalt Metallic', hex: '#1d4ed8', metalness: 0.78, roughness: 0.18 },
      { name: 'Obsidian Carbon', hex: '#18181b', metalness: 0.72, roughness: 0.22 },
      { name: 'Glacier White', hex: '#f1f5f9', metalness: 0.55, roughness: 0.18 },
      { name: 'Crimson Corsa', hex: '#dc2626', metalness: 0.75, roughness: 0.19 },
      { name: 'Titanium Silver', hex: '#94a3b8', metalness: 0.84, roughness: 0.17 },
    ],
    [
      { name: 'Solaris Orange', hex: '#ea580c', metalness: 0.78, roughness: 0.18 },
      { name: 'Emerald Racing', hex: '#047857', metalness: 0.76, roughness: 0.20 },
      { name: 'Slate Graphite', hex: '#475569', metalness: 0.78, roughness: 0.21 },
      { name: 'Modena Yellow', hex: '#eab308', metalness: 0.70, roughness: 0.19 },
      { name: 'Pearl Frost', hex: '#f8fafc', metalness: 0.52, roughness: 0.18 },
    ],
    [
      { name: 'Rosso Scuderia', hex: '#dc2626', metalness: 0.76, roughness: 0.18 },
      { name: 'Sapphire Blue', hex: '#0284c7', metalness: 0.78, roughness: 0.18 },
      { name: 'Matte Gunmetal', hex: '#334155', metalness: 0.60, roughness: 0.36 },
      { name: 'Champagne Gold', hex: '#d4af37', metalness: 0.85, roughness: 0.18 },
      { name: 'Midnight Black', hex: '#111827', metalness: 0.74, roughness: 0.20 },
    ],
  ];

  const basePrice = isMoto
    ? subVariant === 'superbike'
      ? 24500
      : 14500
    : bodyArchetype === 'formula_race'
      ? 1850000
      : bodyArchetype === 'hypercar'
        ? 680000
        : bodyArchetype === 'suv_truck'
          ? 74000
          : 62000;

  const trims: TrimOption[] = [
    { name: 'Standard', price: basePrice, hpDelta: 0, zeroDelta: 0, weightDelta: 0, aeroLevel: 0 },
    { name: 'Sport Pack', price: Math.round(basePrice * 1.18), hpDelta: Math.round(hp * 0.08), zeroDelta: -0.15, weightDelta: -35, aeroLevel: 1 },
    { name: 'Track / Ultimate', price: Math.round(basePrice * 1.42), hpDelta: Math.round(hp * 0.18), zeroDelta: -0.3, weightDelta: -85, aeroLevel: 2 },
  ];

  const cleanName = titleCase(q);
  const make = cleanName.split(' ')[0] || 'Custom';

  const engineType: EngineType = isElectric ? 'electric' : isHybrid ? 'hybrid' : 'ice';
  const visualDNA = resolveVisualDNA({
    id: `custom-${slugify(q)}`,
    name: cleanName,
    make,
    bodyArchetype,
    subVariant,
    grilleStyle,
    engineType,
    engineLayout,
    engineDesc,
    aeroWing,
    spareRearWheel,
  });

  return {
    id: `custom-${slugify(q)}`,
    name: cleanName,
    make,
    category,
    categoryLabel,
    tagline: `Procedurally engineered ${categoryLabel.toLowerCase()} specification`,
    bodyArchetype,
    subVariant,
    grilleStyle,
    wheelCount: isMoto ? 2 : 4,
    engineType,
    engineLayout,
    engineDesc,
    drivetrain,
    aeroWing,
    roofRack,
    spareRearWheel,
    visualDNA,
    dims: { ...ARCHETYPE_DEFAULT_DIMS[subVariant] },
    specs: {
      hp,
      zeroToSixty: zero,
      topSpeedMph: top,
      weightLbs: weight,
    },
    paints: palettePool[h % palettePool.length],
    trims,
  };
}

const VALID_ARCHETYPES: BodyArchetype[] = [
  'hypercar',
  'sedan_coupe',
  'suv_truck',
  'formula_race',
  'sport_bike',
  'cruiser_retro_bike',
];

const VALID_VARIANTS: SubVariant[] = [
  'hypercar', 'supercar', 'coupe', 'muscle', 'sedan', 'luxury', 'wagon',
  'suv', 'pickup', 'f1', 'lmp', 'gt3', 'rally',
  'superbike', 'naked', 'adventure', 'dirt', 'cruiser', 'retro',
];

function extractJsonObject(text: string): Record<string, unknown> | null {
  const cleaned = text.replace(/```json\s*/gi, '').replace(/```\s*/g, '').trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    return JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function normalizeAIVehicle(raw: Record<string, unknown>, query: string): VehicleSpec {
  const fallback = classifyVehicleOffline(query);
  const archRaw = String(raw.bodyArchetype || '');
  const bodyArchetype: BodyArchetype = VALID_ARCHETYPES.includes(archRaw as BodyArchetype)
    ? (archRaw as BodyArchetype)
    : fallback.bodyArchetype;

  const isMoto = bodyArchetype === 'sport_bike' || bodyArchetype === 'cruiser_retro_bike' || Number(raw.wheelCount) === 2;
  const variantRaw = String(raw.subVariant || '');
  let subVariant: SubVariant = VALID_VARIANTS.includes(variantRaw as SubVariant)
    ? (variantRaw as SubVariant)
    : fallback.subVariant;

  if (isMoto && !['superbike', 'naked', 'adventure', 'dirt', 'cruiser', 'retro'].includes(subVariant)) {
    subVariant = bodyArchetype === 'cruiser_retro_bike' ? 'cruiser' : 'superbike';
  }
  if (!isMoto && ['superbike', 'naked', 'adventure', 'dirt', 'cruiser', 'retro'].includes(subVariant)) {
    subVariant = bodyArchetype === 'suv_truck' ? 'suv' : bodyArchetype === 'hypercar' ? 'supercar' : bodyArchetype === 'formula_race' ? 'f1' : 'sedan';
  }

  const category: Exclude<VehicleCategory, 'all'> = isMoto
    ? 'motorcycle'
    : bodyArchetype === 'hypercar'
      ? 'hypercar'
      : bodyArchetype === 'suv_truck'
        ? 'suv_truck'
        : bodyArchetype === 'formula_race'
          ? 'formula_race'
          : 'sports_sedan';

  const baseDims = ARCHETYPE_DEFAULT_DIMS[subVariant];
  const rawDims = (raw.dims as Record<string, unknown>) || {};
  const clampNum = (val: unknown, min: number, max: number, def: number) => {
    const n = Number(val);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
  };

  const rawPaints = Array.isArray(raw.paints) ? raw.paints : [];
  const paints: PaintOption[] = rawPaints
    .slice(0, 5)
    .map((item) => {
      const p = item as Record<string, unknown>;
      const hex = typeof p.hex === 'string' && /^#[0-9a-f]{6}$/i.test(p.hex) ? p.hex : '#3b82f6';
      return {
        name: String(p.name || 'Factory Finish').slice(0, 28),
        hex,
        metalness: 0.76,
        roughness: 0.19,
      };
    });
  while (paints.length < 5) {
    paints.push(fallback.paints[paints.length % fallback.paints.length]);
  }

  const rawTrims = Array.isArray(raw.trims) ? raw.trims : [];
  const trims: TrimOption[] = rawTrims.slice(0, 3).map((item, idx) => {
    const tr = item as Record<string, unknown>;
    return {
      name: String(tr.name || fallback.trims[idx]?.name || `Trim ${idx + 1}`).slice(0, 24),
      price: Math.round(clampNum(tr.price, 2000, 25000000, fallback.trims[idx]?.price || 55000)),
      hpDelta: Math.round(clampNum(tr.hpDelta, -100, 500, idx * 20)),
      zeroDelta: +(clampNum(tr.zeroDelta, -1.0, 1.0, idx * -0.15)).toFixed(2),
      weightDelta: Math.round(clampNum(tr.weightDelta, -300, 300, idx * -25)),
      aeroLevel: idx,
    };
  });
  while (trims.length < 3) {
    trims.push(fallback.trims[trims.length % fallback.trims.length]);
  }

  const engineTypeRaw = String(raw.engineType || '');
  const engineType: EngineType =
    engineTypeRaw === 'electric' || engineTypeRaw === 'hybrid' || engineTypeRaw === 'ice'
      ? engineTypeRaw
      : fallback.engineType;

  const grilleRaw = String(raw.grilleStyle || '');
  const validGrilles: GrilleStyle[] = ['horseshoe', 'splitter', 'kidney', 'mesh', 'bar', 'slats', 'ev_smooth'];
  const grilleStyle: GrilleStyle = validGrilles.includes(grilleRaw as GrilleStyle)
    ? (grilleRaw as GrilleStyle)
    : fallback.grilleStyle;

  const wingRaw = String(raw.aeroWing || '');
  const validWings: VehicleSpec['aeroWing'][] = ['none', 'ducktail', 'active', 'gt', 'f1'];
  const aeroWing: VehicleSpec['aeroWing'] = validWings.includes(wingRaw as VehicleSpec['aeroWing'])
    ? (wingRaw as VehicleSpec['aeroWing'])
    : fallback.aeroWing;

  const specsRaw = (raw.specs as Record<string, unknown>) || raw;
  const engineLayout: VehicleSpec['engineLayout'] =
    raw.engineLayout === 'front' || raw.engineLayout === 'mid' || raw.engineLayout === 'rear' || raw.engineLayout === 'dual_motor'
      ? raw.engineLayout
      : fallback.engineLayout;
  const spareRearWheel = typeof raw.spareRearWheel === 'boolean' ? raw.spareRearWheel : fallback.spareRearWheel;
  const nameStr = String(raw.name || fallback.name).slice(0, 44);
  const makeStr = String(raw.make || fallback.make).slice(0, 22);
  const engineDescStr = String(raw.engineDesc || fallback.engineDesc).slice(0, 32);

  const baseDna = resolveVisualDNA({
    id: `ai-${slugify(nameStr)}`,
    name: nameStr,
    make: makeStr,
    bodyArchetype,
    subVariant,
    grilleStyle,
    engineType,
    engineLayout,
    engineDesc: engineDescStr,
    aeroWing,
    spareRearWheel,
  });

  const rawDna = (raw.visualDNA as Record<string, unknown>) || {};
  const rawFront = (rawDna.frontDesign as Record<string, unknown>) || {};
  const rawSide = (rawDna.sideDesign as Record<string, unknown>) || {};
  const rawInternal = (rawDna.internalLayout as Record<string, unknown>) || {};

  const pick = <T extends string>(val: unknown, allowed: readonly T[], def: T): T =>
    typeof val === 'string' && (allowed as readonly string[]).includes(val) ? (val as T) : def;

  const visualDNA: VehicleVisualDNA = {
    noseSlope: pick(rawDna.noseSlope, ['flat-blunt', 'wedge-sharp', 'long-hood', 'cab-over'] as const, baseDna.noseSlope),
    cabinStyle: pick(
      rawDna.cabinStyle,
      ['teardrop-canopy', 'fastback-coupe', 'three-box-sedan', 'boxy-upright', 'open-cockpit-halo', 'pickup-crew-cab'] as const,
      baseDna.cabinStyle
    ),
    rearStyle: pick(
      rawDna.rearStyle,
      ['kammback-diffuser', 'ducktail', 'gt-swan-wing', 'spare-tire-tailgate', 'open-bed', 'twin-underglow-exhaust'] as const,
      baseDna.rearStyle
    ),
    frontDesign: {
      grilleShape: pick(
        rawFront.grilleShape,
        [
          'bugatti-horseshoe', 'bmw-twin-kidney', 'ferrari-wide-mouth', 'porsche-smooth-nose',
          'lamborghini-y-intakes', 'jeep-seven-slot', 'mercedes-panamericana', 'gtr-v-motion', 'none-ev',
        ] as const,
        baseDna.frontDesign.grilleShape
      ),
      headlightStyle: pick(
        rawFront.headlightStyle,
        ['quad-led-slits', 'round-halo', 'angular-drl-blade', 'pop-up', 'single-round-retro', 'twin-asymmetrical-bike'] as const,
        baseDna.frontDesign.headlightStyle
      ),
    },
    sideDesign: {
      sideIntake: pick(
        rawSide.sideIntake,
        ['bugatti-c-line', 'side-scallop-vent', 'exposed-carbon-blade', 'flat-door-cladding', 'open-tube-frame'] as const,
        baseDna.sideDesign.sideIntake
      ),
      fenderFlare: pick(
        rawSide.fenderFlare,
        ['widebody-bolted', 'sculpted-haunch', 'high-clearance-offroad', 'open-wheel-carbon'] as const,
        baseDna.sideDesign.fenderFlare
      ),
      exhaustLayout: pick(
        rawSide.exhaustLayout,
        ['quad-round', 'center-hex', 'side-exit', 'twin-underseat-bike', 'shorty-gp-pipe', 'none-ev'] as const,
        baseDna.sideDesign.exhaustLayout
      ),
    },
    internalLayout: {
      enginePosition: pick(
        rawInternal.enginePosition,
        ['mid-rear', 'front-longitudinal', 'rear-flat', 'under-tank-inline4', 'v-twin-exposed', 'l-twin-trellis', 'skateboard-ev-pack'] as const,
        baseDna.internalLayout.enginePosition
      ),
      cylinderCount: pick(
        rawInternal.cylinderCount,
        ['W16', 'V12', 'V10', 'V8', 'Flat-6', 'Inline-6', 'Inline-4', 'Inline-3', 'V-Twin', 'Single', 'Dual-Motor-EV'] as const,
        baseDna.internalLayout.cylinderCount
      ),
    },
  };

  return {
    id: `ai-${slugify(String(raw.name || query))}`,
    name: nameStr,
    make: makeStr,
    category,
    categoryLabel: String(raw.categoryLabel || fallback.categoryLabel).slice(0, 22),
    tagline: String(raw.tagline || fallback.tagline).slice(0, 90),
    bodyArchetype,
    subVariant,
    grilleStyle,
    wheelCount: isMoto ? 2 : 4,
    engineType,
    engineLayout,
    engineDesc: engineDescStr,
    drivetrain: String(raw.drivetrain || fallback.drivetrain).slice(0, 14),
    aeroWing,
    roofRack: typeof raw.roofRack === 'boolean' ? raw.roofRack : fallback.roofRack,
    spareRearWheel,
    visualDNA,
    dims: {
      length: clampNum(rawDims.length, isMoto ? 1.8 : 3.6, isMoto ? 2.7 : 6.1, baseDims.length),
      width: clampNum(rawDims.width, isMoto ? 0.65 : 1.65, isMoto ? 1.1 : 2.35, baseDims.width),
      height: clampNum(rawDims.height, isMoto ? 0.95 : 0.92, isMoto ? 1.55 : 2.25, baseDims.height),
      wheelbase: clampNum(rawDims.wheelbase, isMoto ? 1.25 : 2.2, isMoto ? 1.85 : 3.85, baseDims.wheelbase),
      groundClearance: clampNum(rawDims.groundClearance, 0.05, 0.42, baseDims.groundClearance),
      wheelRadius: clampNum(rawDims.wheelRadius, 0.27, 0.52, baseDims.wheelRadius),
      wheelWidth: clampNum(rawDims.wheelWidth, 0.11, 0.42, baseDims.wheelWidth),
    },
    specs: {
      hp: Math.round(clampNum(specsRaw.hp, 12, 2600, fallback.specs.hp)),
      zeroToSixty: +(clampNum(specsRaw.zeroToSixty, 1.5, 16.0, fallback.specs.zeroToSixty)).toFixed(2),
      topSpeedMph: Math.round(clampNum(specsRaw.topSpeedMph, 55, 340, fallback.specs.topSpeedMph)),
      weightLbs: Math.round(clampNum(specsRaw.weightLbs, 190, 9500, fallback.specs.weightLbs)),
    },
    paints,
    trims,
  };
}

const AI_PROMPT = (query: string) => `Return ONLY a valid JSON object (no markdown fences, no commentary) describing the real-world car or motorcycle "${query}" using this exact schema including accurate visualDNA:
{
  "name": "Full Model Name",
  "make": "Brand",
  "categoryLabel": "Short category (e.g. Supercar, Muscle Car, Off-Road SUV, Superbike, Cruiser)",
  "tagline": "Concise 8-12 word engineering summary",
  "bodyArchetype": "hypercar" | "sedan_coupe" | "suv_truck" | "formula_race" | "sport_bike" | "cruiser_retro_bike",
  "subVariant": "hypercar"|"supercar"|"coupe"|"muscle"|"sedan"|"luxury"|"wagon"|"suv"|"pickup"|"f1"|"lmp"|"gt3"|"rally"|"superbike"|"naked"|"adventure"|"dirt"|"cruiser"|"retro",
  "grilleStyle": "horseshoe"|"splitter"|"kidney"|"mesh"|"bar"|"slats"|"ev_smooth",
  "wheelCount": 2 or 4,
  "engineType": "ice"|"hybrid"|"electric",
  "engineLayout": "front"|"mid"|"rear"|"dual_motor",
  "engineDesc": "e.g. 8.0L Quad-Turbo W16 or 998cc I4",
  "drivetrain": "AWD"|"RWD"|"FWD"|"4WD"|"Chain RWD",
  "aeroWing": "none"|"ducktail"|"active"|"gt"|"f1",
  "roofRack": boolean,
  "spareRearWheel": boolean,
  "visualDNA": {
    "noseSlope": "flat-blunt"|"wedge-sharp"|"long-hood"|"cab-over",
    "cabinStyle": "teardrop-canopy"|"fastback-coupe"|"three-box-sedan"|"boxy-upright"|"open-cockpit-halo"|"pickup-crew-cab",
    "rearStyle": "kammback-diffuser"|"ducktail"|"gt-swan-wing"|"spare-tire-tailgate"|"open-bed"|"twin-underglow-exhaust",
    "frontDesign": {
      "grilleShape": "bugatti-horseshoe"|"bmw-twin-kidney"|"ferrari-wide-mouth"|"porsche-smooth-nose"|"lamborghini-y-intakes"|"jeep-seven-slot"|"mercedes-panamericana"|"gtr-v-motion"|"none-ev",
      "headlightStyle": "quad-led-slits"|"round-halo"|"angular-drl-blade"|"pop-up"|"single-round-retro"|"twin-asymmetrical-bike"
    },
    "sideDesign": {
      "sideIntake": "bugatti-c-line"|"side-scallop-vent"|"exposed-carbon-blade"|"flat-door-cladding"|"open-tube-frame",
      "fenderFlare": "widebody-bolted"|"sculpted-haunch"|"high-clearance-offroad"|"open-wheel-carbon",
      "exhaustLayout": "quad-round"|"center-hex"|"side-exit"|"twin-underseat-bike"|"shorty-gp-pipe"|"none-ev"
    },
    "internalLayout": {
      "enginePosition": "mid-rear"|"front-longitudinal"|"rear-flat"|"under-tank-inline4"|"v-twin-exposed"|"l-twin-trellis"|"skateboard-ev-pack",
      "cylinderCount": "W16"|"V12"|"V10"|"V8"|"Flat-6"|"Inline-6"|"Inline-4"|"Inline-3"|"V-Twin"|"Single"|"Dual-Motor-EV"
    }
  },
  "dims": { "length": meters, "width": meters, "height": meters, "wheelbase": meters, "groundClearance": meters, "wheelRadius": meters, "wheelWidth": meters },
  "specs": { "hp": number, "zeroToSixty": seconds, "topSpeedMph": number, "weightLbs": number },
  "paints": [ { "name": "Color Name", "hex": "#RRGGBB" } ] (exactly 5 factory paints),
  "trims": [ { "name": "Trim", "price": usdNumber, "hpDelta": 0, "zeroDelta": 0, "weightDelta": 0 } ] (exactly 3 trims)
}`;

export interface AILookupResult {
  vehicle: VehicleSpec;
  source: 'gemini' | 'openai' | 'anthropic' | 'classifier' | 'fallback';
  error?: string;
}

export async function generateVehicleSpec(
  query: string,
  config: AIProviderConfig
): Promise<AILookupResult> {
  const apiKey = config.apiKey.trim();
  if (!apiKey) {
    return { vehicle: classifyVehicleOffline(query), source: 'classifier' };
  }

  const prompt = AI_PROMPT(query);
  const baseUrl = (config.baseUrl || PROVIDER_DEFAULTS[config.provider].baseUrl).replace(/\/+$/, '');
  const model = config.model.trim() || PROVIDER_DEFAULTS[config.provider].model;

  try {
    let rawText = '';

    if (config.provider === 'gemini') {
      const endpoint = `${baseUrl}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: 'application/json', temperature: 0.2 },
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      rawText = json.candidates?.[0]?.content?.parts?.[0]?.text || '';
    } else if (config.provider === 'openai') {
      const endpoint = `${baseUrl}/chat/completions`;
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          temperature: 0.2,
          messages: [
            { role: 'system', content: 'You are an automotive engineering specification API. Output strict JSON only.' },
            { role: 'user', content: prompt },
          ],
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      rawText = json.choices?.[0]?.message?.content || '';
    } else {
      const endpoint = `${baseUrl}/messages`;
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
          'anthropic-dangerous-direct-browser-access': 'true',
        },
        body: JSON.stringify({
          model,
          max_tokens: 1200,
          temperature: 0.2,
          messages: [{ role: 'user', content: prompt }],
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as {
        content?: Array<{ text?: string }>;
      };
      rawText = json.content?.[0]?.text || '';
    }

    const parsed = extractJsonObject(rawText);
    if (!parsed) throw new Error('Invalid JSON response');

    return {
      vehicle: normalizeAIVehicle(parsed, query),
      source: config.provider,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Request failed';
    return {
      vehicle: classifyVehicleOffline(query),
      source: 'fallback',
      error: msg,
    };
  }
}
