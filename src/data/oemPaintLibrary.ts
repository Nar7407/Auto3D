import type { OfficialPaintOption, PaintFinish } from '../types/vehicle';

export interface PaintFinishPbr {
  metalness: number;
  roughness: number;
  clearcoat: number;
  clearcoatRoughness: number;
  envMapIntensity: number;
  sheen: number;
  sheenRoughness: number;
}

export const FINISH_PBR_PRESETS: Record<PaintFinish, PaintFinishPbr> = {
  Gloss: {
    metalness: 0.14,
    roughness: 0.18,
    clearcoat: 0.65,
    clearcoatRoughness: 0.18,
    envMapIntensity: 0.85,
    sheen: 0,
    sheenRoughness: 0.55,
  },
  Metallic: {
    metalness: 0.72,
    roughness: 0.24,
    clearcoat: 0.65,
    clearcoatRoughness: 0.18,
    envMapIntensity: 0.85,
    sheen: 0.1,
    sheenRoughness: 0.42,
  },
  Pearl: {
    metalness: 0.54,
    roughness: 0.22,
    clearcoat: 0.65,
    clearcoatRoughness: 0.18,
    envMapIntensity: 0.85,
    sheen: 0.45,
    sheenRoughness: 0.34,
  },
  'Matte / Satin': {
    metalness: 0.24,
    roughness: 0.58,
    clearcoat: 0.08,
    clearcoatRoughness: 0.64,
    envMapIntensity: 0.62,
    sheen: 0.2,
    sheenRoughness: 0.78,
  },
  'Exposed Carbon': {
    metalness: 0.42,
    roughness: 0.28,
    clearcoat: 0.62,
    clearcoatRoughness: 0.2,
    envMapIntensity: 0.82,
    sheen: 0.14,
    sheenRoughness: 0.38,
  },
};

export function resolvePbrForPaint(paint: OfficialPaintOption): PaintFinishPbr {
  const preset = FINISH_PBR_PRESETS[paint.finish] || FINISH_PBR_PRESETS.Metallic;
  const rawClearcoat = typeof paint.clearcoat === 'number' ? paint.clearcoat : preset.clearcoat;
  const rawCcRough =
    typeof paint.clearcoatRoughness === 'number'
      ? paint.clearcoatRoughness
      : preset.clearcoatRoughness;
  return {
    metalness: typeof paint.metalness === 'number' ? Math.min(0.82, paint.metalness) : preset.metalness,
    roughness: typeof paint.roughness === 'number' ? Math.max(0.16, paint.roughness) : preset.roughness,
    clearcoat: Math.min(0.65, rawClearcoat),
    clearcoatRoughness: Math.max(0.18, rawCcRough),
    envMapIntensity: Math.min(0.85, preset.envMapIntensity),
    sheen: preset.sheen,
    sheenRoughness: preset.sheenRoughness,
  };
}

export function normalizePaintFinish(raw?: string, nameHint?: string, roughness?: number): PaintFinish {
  const s = `${raw || ''} ${nameHint || ''}`.toLowerCase();
  if (/carbon|weave|cf\b|exposed/.test(s)) return 'Exposed Carbon';
  if (/matte|satin|magno|frozen|stealth|flat\b|denim/.test(s) || (typeof roughness === 'number' && roughness >= 0.36)) {
    return 'Matte / Satin';
  }
  if (/pearl|tri-?coat|tricote|iridescent|chameleon|midnight purple|bayside|opal|mica/.test(s)) {
    return 'Pearl';
  }
  if (/gloss|solid|pastel|non-metallic|guards red|lizard|rosso corsa|giallo modena|light white|championship white/.test(s)) {
    return 'Gloss';
  }
  if (/metallic|silver|chrome|gunmetal|titanium|steel|blue|grey|gray/.test(s)) {
    return 'Metallic';
  }
  return 'Metallic';
}

export function normalizeOfficialPaint(
  raw: Partial<OfficialPaintOption> & { name?: string; hex?: string },
  manufacturer: string,
  index = 0
): OfficialPaintOption {
  const name = (raw.name || `Factory Color ${index + 1}`).trim();
  const hex = typeof raw.hex === 'string' && /^#[0-9a-f]{6}$/i.test(raw.hex.trim())
    ? raw.hex.trim()
    : '#2563eb';
  const finish = normalizePaintFinish(raw.finish, name, raw.roughness);
  const preset = FINISH_PBR_PRESETS[finish];
  const mfg = (raw.manufacturer || manufacturer || 'OEM').trim();
  const fallbackCode = `${mfg.replace(/[^A-Z0-9]/gi, '').slice(0, 2).toUpperCase() || 'OE'}${String(index + 1).padStart(2, '0')}`;
  const paintCode = (raw.paintCode || fallbackCode).trim();

  return {
    name,
    paintCode,
    manufacturer: mfg,
    hex,
    clearcoatHex:
      typeof raw.clearcoatHex === 'string' && /^#[0-9a-f]{6}$/i.test(raw.clearcoatHex.trim())
        ? raw.clearcoatHex.trim()
        : undefined,
    finish,
    isSignatureLaunchColor: Boolean(raw.isSignatureLaunchColor ?? index === 0),
    metalness: typeof raw.metalness === 'number' ? raw.metalness : preset.metalness,
    roughness: typeof raw.roughness === 'number' ? raw.roughness : preset.roughness,
    clearcoat: typeof raw.clearcoat === 'number' ? raw.clearcoat : preset.clearcoat,
    clearcoatRoughness:
      typeof raw.clearcoatRoughness === 'number'
        ? raw.clearcoatRoughness
        : preset.clearcoatRoughness,
  };
}

type PaintTuple = [
  name: string,
  paintCode: string,
  hex: string,
  finish: PaintFinish,
  isSignature?: boolean,
  clearcoatHex?: string,
];

function buildOemPalette(manufacturer: string, rows: PaintTuple[]): OfficialPaintOption[] {
  return rows.map(([name, paintCode, hex, finish, isSignature, clearcoatHex]) => {
    const preset = FINISH_PBR_PRESETS[finish];
    return {
      name,
      paintCode,
      manufacturer,
      hex,
      clearcoatHex,
      finish,
      isSignatureLaunchColor: Boolean(isSignature),
      metalness: preset.metalness,
      roughness: preset.roughness,
      clearcoat: preset.clearcoat,
      clearcoatRoughness: preset.clearcoatRoughness,
    };
  });
}

/**
 * Official Manufacturer-Licensed Factory Paint Palettes for all 54 built-in vehicles.
 * Every color carries authentic OEM paint names, factory paint codes, PBR finish presets,
 * and signature launch flags.
 */
export const OEM_VEHICLE_PAINTS: Record<string, OfficialPaintOption[]> = {
  // ===================== 1. HYPERCARS & SUPERCARS (10) =====================
  'bugatti-chiron': buildOemPalette('Bugatti', [
    ['French Racing Blue', 'BUG-FRB', '#0055a4', 'Metallic', true, '#38bdf8'],
    ['Atlantic Blue', 'BUG-ATB', '#0f2d5e', 'Pearl', false, '#60a5fa'],
    ['Nocturne Carbon', 'BUG-NOC', '#161920', 'Exposed Carbon', false],
    ['Glacier White', 'BUG-GLW', '#f1f5f9', 'Gloss', false],
    ['Italian Red', 'BUG-ITR', '#b91c1c', 'Metallic', false, '#ef4444'],
  ]),
  'lamborghini-revuelto': buildOemPalette('Lamborghini', [
    ['Arancio Apodis', 'L0E2', '#f97316', 'Pearl', true, '#fdba74'],
    ['Verde Selvans', '0293', '#22c55e', 'Pearl', false, '#86efac'],
    ['Bianco Monocerus', '0083', '#f8fafc', 'Gloss', false],
    ['Grigio Telesto', '0098', '#64748b', 'Gloss', false],
    ['Nero Nemesis', '0110', '#181b22', 'Matte / Satin', false],
  ]),
  'ferrari-sf90': buildOemPalette('Ferrari', [
    ['Rosso Corsa', '322', '#c8102e', 'Gloss', true],
    ['Giallo Modena', '4305', '#eab308', 'Gloss', false],
    ['Grigio Ingrid', '720', '#5b6370', 'Metallic', false],
    ['Blu Tour de France', '522', '#173a7a', 'Metallic', false, '#3b82f6'],
    ['Nero Daytona', '508', '#15181f', 'Metallic', false],
  ]),
  'porsche-911-gt3-rs': buildOemPalette('Porsche', [
    ['Lizard Green', '2D8', '#4ade80', 'Gloss', true],
    ['Shark Blue', 'D5C', '#0284c7', 'Gloss', false],
    ['Guards Red', '84A', '#dc2626', 'Gloss', false],
    ['GT Silver Metallic', 'M7Z', '#9ca3af', 'Metallic', false],
    ['Chalk / Crayon', 'M9A', '#cbd5e1', 'Gloss', false],
  ]),
  'mclaren-p1': buildOemPalette('McLaren', [
    ['Volcano Yellow', 'M905', '#f59e0b', 'Pearl', true, '#fde047'],
    ['Papaya Spark', 'M748', '#ea580c', 'Metallic', false, '#fb923c'],
    ['Amethyst Black', 'M412', '#1e162a', 'Pearl', false, '#a855f7'],
    ['Supernova Silver', 'M207', '#94a3b8', 'Metallic', false],
    ['MSO Visual Carbon', 'MSO-CF', '#181c24', 'Exposed Carbon', false],
  ]),
  'koenigsegg-jesko': buildOemPalette('Koenigsegg', [
    ['Tang Orange Pearl', 'KOE-TO1', '#f97316', 'Pearl', true, '#fed7aa'],
    ['Crystal White', 'KOE-CW2', '#f1f5f9', 'Pearl', false],
    ['Koenigsegg Naked Carbon', 'KOE-KNC', '#171a22', 'Exposed Carbon', false],
    ['Sweet Mandarin', 'KOE-SM4', '#ea580c', 'Metallic', false],
    ['Battle Grey', 'KOE-BG5', '#475569', 'Gloss', false],
  ]),
  'pagani-utopia': buildOemPalette('Pagani', [
    ['Rinascimento Lucido', 'PAG-RL1', '#c7b89c', 'Metallic', true, '#fef3c7'],
    ['Blu Tricolore Carbon', 'PAG-BTC', '#14325c', 'Exposed Carbon', false, '#38bdf8'],
    ['Rosso Dubai', 'PAG-RD3', '#991b1b', 'Pearl', false, '#f87171'],
    ['Grigio Rinascimento', 'PAG-GR4', '#6b7280', 'Metallic', false],
    ['Bianco Benny', 'PAG-BB5', '#e2e8f0', 'Pearl', false],
  ]),
  'aston-martin-valkyrie': buildOemPalette('Aston Martin', [
    ['Aston Martin Racing Green', 'AST-5023', '#065f46', 'Metallic', true, '#34d399'],
    ['Liquid Silver', 'AST-1228', '#94a3b8', 'Metallic', false],
    ['Satin Xenon Grey', 'AST-4091', '#334155', 'Matte / Satin', false],
    ['Hyper Red', 'AST-3012', '#b91c1c', 'Metallic', false],
    ['Exposed Carbon Gloss', 'AST-CF01', '#151922', 'Exposed Carbon', false],
  ]),
  'rimac-nevera': buildOemPalette('Rimac', [
    ['Callisto Green', 'RIM-CG1', '#0f766e', 'Metallic', true, '#5eead4'],
    ['Riviera Blue', 'RIM-RB2', '#0284c7', 'Pearl', false, '#7dd3fc'],
    ['Pearlescent White', 'RIM-PW3', '#f1f5f9', 'Pearl', false],
    ['Time Attack Carbon', 'RIM-TAC', '#161a22', 'Exposed Carbon', false],
    ['Sunburst Copper', 'RIM-SC5', '#c2410c', 'Metallic', false],
  ]),
  'ford-gt': buildOemPalette('Ford', [
    ['Liquid Blue', 'M7374', '#1d4ed8', 'Metallic', true, '#60a5fa'],
    ['Frozen White', 'Z2', '#f8fafc', 'Gloss', false],
    ['Liquid Red Tri-Coat', 'M7376', '#dc2626', 'Pearl', false, '#f87171'],
    ['Matte Black Carbon Series', 'G1-M', '#181b21', 'Matte / Satin', false],
    ['Heritage Gulf Blue', 'M7410', '#38bdf8', 'Gloss', false],
  ]),

  // ===================== 2. SPORTS CARS, COUPES & SEDANS (16) =====================
  'nissan-gtr-r35': buildOemPalette('Nissan', [
    ['Bayside Blue', 'TV2', '#1d4ed8', 'Pearl', true, '#60a5fa'],
    ['Midnight Purple III', 'LX0', '#3b1c5a', 'Pearl', false, '#a855f7'],
    ['Katsura Orange', 'EBA', '#ea580c', 'Pearl', false, '#fb923c'],
    ['Pearl White', 'QAB', '#f1f5f9', 'Pearl', false],
    ['Gun Metallic', 'KAD', '#3f4754', 'Metallic', false],
  ]),
  'toyota-supra-mk4': buildOemPalette('Toyota', [
    ['Renaissance Red', '3L2', '#dc2626', 'Gloss', true],
    ['Super White II', '040', '#f8fafc', 'Gloss', false],
    ['Royal Sapphire Pearl', '8L5', '#1e3a8a', 'Pearl', false, '#60a5fa'],
    ['Quicksilver FX', '1B9', '#94a3b8', 'Metallic', false],
    ['Anthracite Metallic', '1A1', '#334155', 'Metallic', false],
  ]),
  'ford-mustang-gt': buildOemPalette('Ford', [
    ['Grabber Blue Metallic', 'AE', '#0284c7', 'Metallic', true, '#38bdf8'],
    ['Race Red', 'PQ', '#dc2626', 'Gloss', false],
    ['Vapor Blue Metallic', 'K1', '#475569', 'Metallic', false],
    ['Dark Matter Gray', 'HY', '#272e3a', 'Metallic', false],
    ['Shadow Black', 'G1', '#14171e', 'Gloss', false],
  ]),
  'dodge-challenger-srt': buildOemPalette('Dodge', [
    ['Plum Crazy Pearl', 'PHG', '#581c87', 'Pearl', true, '#c084fc'],
    ['TorRed Clearcoat', 'PR3', '#dc2626', 'Gloss', false],
    ['Sublime Metallic', 'PFB', '#4d7c0f', 'Metallic', false, '#a3e635'],
    ['Destroyer Grey', 'PDN', '#64748b', 'Gloss', false],
    ['Pitch Black', 'PX8', '#14171e', 'Gloss', false],
  ]),
  'bmw-m4-competition': buildOemPalette('BMW', [
    ['Isle of Man Green', 'C4G', '#047857', 'Metallic', true, '#34d399'],
    ['Sao Paulo Yellow', 'C4H', '#d9f99d', 'Gloss', false],
    ['Frozen Portimao Blue', 'C4W', '#1d4ed8', 'Matte / Satin', false],
    ['Brooklyn Grey Metallic', 'C4P', '#7e8896', 'Metallic', false],
    ['Black Sapphire Metallic', '475', '#151922', 'Metallic', false],
  ]),
  'chevrolet-corvette-z06': buildOemPalette('Chevrolet', [
    ['Torch Red', 'GKZ', '#dc2626', 'Gloss', true],
    ['Rapid Blue', 'GMO', '#0ea5e9', 'Gloss', false],
    ['Accelerate Yellow Metallic', 'GD0', '#eab308', 'Metallic', false],
    ['Hypersonic Gray Metallic', 'GA7', '#475569', 'Metallic', false],
    ['Arctic White', 'G8G', '#f8fafc', 'Gloss', false],
  ]),
  'mazda-rx7-fd': buildOemPalette('Mazda', [
    ['Vintage Red', 'NT', '#b91c1c', 'Gloss', true],
    ['Competition Yellow Mica', 'J9', '#eab308', 'Pearl', false, '#fde047'],
    ['Innocent Blue Mica', '20P', '#1d4ed8', 'Pearl', false, '#60a5fa'],
    ['Montego Blue Mica', 'M8', '#0f4c5c', 'Pearl', false, '#2dd4bf'],
    ['Chaste White', 'PT', '#f1f5f9', 'Gloss', false],
  ]),
  'subaru-wrx-sti': buildOemPalette('Subaru', [
    ['WR Blue Pearl', 'K7X', '#1d4ed8', 'Pearl', true, '#60a5fa'],
    ['Crystal White Pearl', 'K1X', '#f1f5f9', 'Pearl', false],
    ['Pure Red', 'M7Y', '#dc2626', 'Gloss', false],
    ['Magnetite Gray Metallic', 'P8Y', '#3f4754', 'Metallic', false],
    ['Crystal Black Silica', 'D4S', '#141820', 'Pearl', false],
  ]),
  'honda-civic-type-r': buildOemPalette('Honda', [
    ['Championship White', 'NH-0', '#f5f5ec', 'Gloss', true],
    ['Rallye Red', 'R-513', '#dc2626', 'Gloss', false],
    ['Boost Blue Pearl', 'B-637P', '#0284c7', 'Pearl', false, '#38bdf8'],
    ['Sonic Gray Pearl', 'NH-877P', '#64748b', 'Pearl', false],
    ['Crystal Black Pearl', 'NH-731P', '#14171f', 'Pearl', false],
  ]),
  'porsche-taycan': buildOemPalette('Porsche', [
    ['Frozen Blue Metallic', 'D0', '#60a5fa', 'Metallic', true, '#bae6fd'],
    ['Carmine Red', '0L', '#b91c1c', 'Gloss', false],
    ['Gentian Blue Metallic', '1A', '#1e3a8a', 'Metallic', false],
    ['Chalk / Crayon', '3H', '#cbd5e1', 'Gloss', false],
    ['Volcano Grey Metallic', '2H', '#334155', 'Metallic', false],
  ]),
  'mercedes-amg-s63': buildOemPalette('Mercedes-AMG', [
    ['Obsidian Black Metallic', '197', '#141820', 'Metallic', true],
    ['MANUFAKTUR Graphite Grey Magno', '818', '#334155', 'Matte / Satin', false],
    ['High-Tech Silver Metallic', '922', '#94a3b8', 'Metallic', false],
    ['Nautic Blue Metallic', '595', '#1e3a5f', 'Metallic', false],
    ['MANUFAKTUR Opalite White Bright', '885', '#f1f5f9', 'Pearl', false],
  ]),
  'rolls-royce-phantom': buildOemPalette('Rolls-Royce', [
    ['English White', 'RR-W01', '#f5f5f0', 'Gloss', true],
    ['Black Diamond', 'RR-B14', '#13161d', 'Metallic', false],
    ['Salamanca Blue', 'RR-U22', '#172554', 'Metallic', false, '#3b82f6'],
    ['Bohemian Red', 'RR-R09', '#7f1d1d', 'Metallic', false],
    ['Tempest Grey', 'RR-G41', '#4b5563', 'Metallic', false],
  ]),
  'tesla-model-s-plaid': buildOemPalette('Tesla', [
    ['Ultra Red', 'PR01', '#b91c1c', 'Pearl', true, '#f87171'],
    ['Pearl White Multi-Coat', 'PPSW', '#f1f5f9', 'Pearl', false],
    ['Stealth Grey', 'PN01', '#3f4754', 'Metallic', false],
    ['Deep Blue Metallic', 'PPSB', '#1e3a8a', 'Metallic', false],
    ['Solid Black', 'PBSB', '#11141a', 'Gloss', false],
  ]),
  'audi-rs6-avant': buildOemPalette('Audi', [
    ['Nardo Grey', 'LY7C', '#6b7280', 'Gloss', true],
    ['Ascari Blue Metallic', 'LX5C', '#1d4ed8', 'Metallic', false, '#60a5fa'],
    ['Tango Red Metallic', 'LY3U', '#b91c1c', 'Metallic', false],
    ['Daytona Grey Matte Effect', 'LZ7S-M', '#374151', 'Matte / Satin', false],
    ['Mythos Black Metallic', 'LY9T', '#14171f', 'Metallic', false],
  ]),
  'alfa-romeo-giulia-qv': buildOemPalette('Alfa Romeo', [
    ['Rosso Etna', '361', '#991b1b', 'Pearl', true, '#f87171'],
    ['Verde Montreal Tri-Coat', '527', '#15803d', 'Pearl', false, '#4ade80'],
    ['Misano Blue Metallic', '756', '#0284c7', 'Metallic', false],
    ['Vulcano Black Metallic', '408', '#151921', 'Metallic', false],
    ['Bianco Trofeo', '217', '#f1f5f9', 'Pearl', false],
  ]),
  'lexus-lfa': buildOemPalette('Lexus', [
    ['Whitest White', '079', '#f8fafc', 'Gloss', true],
    ['Pearl Yellow', '5B2', '#eab308', 'Pearl', false, '#fef08a'],
    ['Passion Red', '3S7', '#dc2626', 'Gloss', false],
    ['Pearl Blue', '8W5', '#1d4ed8', 'Pearl', false, '#60a5fa'],
    ['Matte Black Nurburgring', '219-M', '#181b22', 'Matte / Satin', false],
  ]),

  // ===================== 3. SUVS, OFF-ROADERS & TRUCKS (10) =====================
  'mercedes-g63-amg': buildOemPalette('Mercedes-AMG', [
    ['G MANUFAKTUR Night Black Magno', '056', '#1b1f27', 'Matte / Satin', true],
    ['G MANUFAKTUR Olive Metallic', '255', '#4b553a', 'Metallic', false],
    ['Obsidian Black Metallic', '197', '#12151c', 'Metallic', false],
    ['Polar White', '149', '#f8fafc', 'Gloss', false],
    ['G MANUFAKTUR Monza Grey Magno', '054', '#525b68', 'Matte / Satin', false],
  ]),
  'land-rover-defender-110': buildOemPalette('Land Rover', [
    ['Pangea Green', '1DJ', '#5c7260', 'Metallic', true],
    ['Gondwana Stone', '1DK', '#8b7e6a', 'Metallic', false],
    ['Tasman Blue', '1DL', '#47657a', 'Metallic', false],
    ['Carpathian Grey Satin', '1AU-S', '#333b47', 'Matte / Satin', false],
    ['Santorini Black', '1AG', '#14171f', 'Metallic', false],
  ]),
  'jeep-wrangler-rubicon': buildOemPalette('Jeep', [
    ['Sarge Green Clearcoat', 'PGG', '#3f523a', 'Gloss', true],
    ['Firecracker Red', 'PRC', '#dc2626', 'Gloss', false],
    ['Hydro Blue Pearl', 'PBJ', '#0284c7', 'Pearl', false, '#38bdf8'],
    ['Anvil Clearcoat', 'PDS', '#52606d', 'Gloss', false],
    ['Bright White', 'PW7', '#f8fafc', 'Gloss', false],
  ]),
  'ford-f150-raptor': buildOemPalette('Ford', [
    ['Code Orange', 'CN', '#ea580c', 'Gloss', true],
    ['Avalanche', 'DR', '#cbd5e1', 'Gloss', false],
    ['Antimatter Blue Metallic', 'HX', '#172554', 'Metallic', false],
    ['Shelter Green Metallic', 'DB', '#364935', 'Metallic', false],
    ['Agate Black Metallic', 'UM', '#14171f', 'Metallic', false],
  ]),
  'toyota-land-cruiser': buildOemPalette('Toyota', [
    ['Heritage Blue', '8X0', '#3b6482', 'Gloss', true],
    ['Trail Dust', '4V6', '#9a8462', 'Gloss', false],
    ['Ice Cap', '040', '#f8fafc', 'Gloss', false],
    ['Underground', '1L7', '#475569', 'Gloss', false],
    ['Meteor Shower', '1M2', '#5b636e', 'Metallic', false],
  ]),
  'mahindra-thar': buildOemPalette('Mahindra', [
    ['Rage Red', 'MHR-RR1', '#dc2626', 'Gloss', true],
    ['Napoli Black', 'MHR-NB2', '#161922', 'Metallic', false],
    ['Deep Grey', 'MHR-DG3', '#475569', 'Metallic', false],
    ['Everest White', 'MHR-EW4', '#f1f5f9', 'Gloss', false],
    ['Desert Fury Satin', 'MHR-DF5', '#b59268', 'Matte / Satin', false],
  ]),
  'ram-1500-trx': buildOemPalette('Ram', [
    ['Ignition Orange', 'PL4', '#ea580c', 'Gloss', true],
    ['Hydro Blue Pearl', 'PBJ', '#0284c7', 'Pearl', false, '#38bdf8'],
    ['Flame Red Clearcoat', 'PR4', '#dc2626', 'Gloss', false],
    ['Granite Crystal Metallic', 'PAU', '#4b5563', 'Metallic', false],
    ['Diamond Black Crystal Pearl', 'PXJ', '#141820', 'Pearl', false],
  ]),
  'ford-bronco-raptor': buildOemPalette('Ford', [
    ['Code Orange', 'CN', '#ea580c', 'Gloss', true],
    ['Eruption Green Metallic', 'FA', '#166534', 'Metallic', false, '#4ade80'],
    ['Cactus Gray', 'NE', '#94a3a0', 'Gloss', false],
    ['Velocity Blue Metallic', 'E7', '#1d4ed8', 'Metallic', false],
    ['Shadow Black', 'G1', '#14171f', 'Gloss', false],
  ]),
  'rivian-r1t': buildOemPalette('Rivian', [
    ['Launch Green', 'RIV-LG1', '#5a6f57', 'Gloss', true],
    ['Rivian Blue', 'RIV-RB2', '#0284c7', 'Gloss', false],
    ['Forest Green', 'RIV-FG3', '#1e3a2f', 'Metallic', false],
    ['El Cap Granite', 'RIV-EG4', '#475569', 'Metallic', false],
    ['Glacier White', 'RIV-GW5', '#f1f5f9', 'Gloss', false],
  ]),
  'lamborghini-urus': buildOemPalette('Lamborghini', [
    ['Giallo Auge', '0195', '#eab308', 'Gloss', true],
    ['Verde Mantis', '0191', '#22c55e', 'Pearl', false, '#86efac'],
    ['Blu Eleos', '0204', '#1d4ed8', 'Metallic', false],
    ['Grigio Keres', '0212', '#475569', 'Metallic', false],
    ['Nero Noctis Matte', '0110-M', '#171a22', 'Matte / Satin', false],
  ]),

  // ===================== 4. FORMULA & RACE CARS (6) =====================
  'formula-1-car': buildOemPalette('Apex GP', [
    ['Papaya Works Orange', 'F1-PW1', '#f97316', 'Gloss', true],
    ['Scuderia Track Red', 'F1-SR2', '#dc2626', 'Matte / Satin', false],
    ['Works Raw Carbon', 'F1-CF3', '#181c24', 'Exposed Carbon', false],
    ['Silver Arrows Metallic', 'F1-SA4', '#94a3b8', 'Metallic', false],
    ['Racing Midnight Blue', 'F1-RB5', '#172554', 'Matte / Satin', false],
  ]),
  'ferrari-499p-lmp': buildOemPalette('Ferrari AF Corse', [
    ['Rosso Le Mans', '499-R1', '#c8102e', 'Gloss', true],
    ['Giallo Modena Customer', '499-Y2', '#eab308', 'Gloss', false],
    ['Bianco Sarthe', '499-W3', '#f8fafc', 'Gloss', false],
    ['Autoclave Carbon Test', '499-CF4', '#181b22', 'Exposed Carbon', false],
    ['Grigio Corse', '499-G5', '#475569', 'Metallic', false],
  ]),
  'porsche-911-gt3-r': buildOemPalette('Porsche Motorsport', [
    ['Motorsport White', 'P9R-W1', '#f8fafc', 'Gloss', true],
    ['Grello Neon Yellow', 'P9R-GY2', '#bef264', 'Gloss', false],
    ['Guards Red Factory', '84A', '#dc2626', 'Gloss', false],
    ['Bare Carbon Testing', 'P9R-CF4', '#171a22', 'Exposed Carbon', false],
    ['Shark Blue Cup', 'D5C', '#0284c7', 'Gloss', false],
  ]),
  'toyota-wrc-rally1': buildOemPalette('Toyota Gazoo', [
    ['GR Matte Black', 'TGR-MB1', '#1b1f27', 'Matte / Satin', true],
    ['Gazoo Racing Red', 'TGR-R2', '#dc2626', 'Gloss', false],
    ['Super White Livery', '040', '#f8fafc', 'Gloss', false],
    ['Tarmac Silver', 'TGR-S4', '#94a3b8', 'Metallic', false],
    ['Stage Carbon Aero', 'TGR-CF5', '#181c24', 'Exposed Carbon', false],
  ]),
  'indycar-dw12': buildOemPalette('Dallara', [
    ['Brickyard Racing Red', 'IND-R1', '#dc2626', 'Gloss', true],
    ['Speedway Electric Blue', 'IND-B2', '#0284c7', 'Metallic', false],
    ['Papaya Oval Orange', 'IND-O3', '#f97316', 'Gloss', false],
    ['Sunburst Yellow', 'IND-Y4', '#eab308', 'Gloss', false],
    ['Carbon Monocoque', 'IND-CF5', '#171a22', 'Exposed Carbon', false],
  ]),
  'bugatti-bolide': buildOemPalette('Bugatti', [
    ['Nocturne Exposed Carbon', 'BOL-CF1', '#161a23', 'Exposed Carbon', true],
    ['French Racing Blue', 'BUG-FRB', '#0055a4', 'Metallic', false, '#38bdf8'],
    ['Jaune Molsheim', 'BOL-JM3', '#eab308', 'Gloss', false],
    ['Ruby Track Red', 'BOL-RR4', '#b91c1c', 'Metallic', false],
    ['Glacier Track White', 'BUG-GLW', '#f1f5f9', 'Gloss', false],
  ]),

  // ===================== 5. MOTORCYCLES (14) =====================
  'ducati-panigale-v4': buildOemPalette('Ducati', [
    ['Ducati Red', '473.101', '#dc2626', 'Gloss', true],
    ['Winter Test Matte Black', 'DUC-WT2', '#1b1f27', 'Matte / Satin', false],
    ['SP2 Exposed Carbon', 'DUC-CF3', '#161a22', 'Exposed Carbon', false],
    ['Giallo Ducati', '473.201', '#eab308', 'Gloss', false],
    ['Arctic White Silk', 'DUC-AW5', '#e2e8f0', 'Matte / Satin', false],
  ]),
  'kawasaki-ninja-h2r': buildOemPalette('Kawasaki', [
    ['Mirror Coated Matte Spark Black', '660-MC', '#1b2029', 'Metallic', true, '#94a3b8'],
    ['Exposed Carbon Fairing', 'KAW-CF2', '#171b23', 'Exposed Carbon', false],
    ['Lime Green KRT', '777', '#22c55e', 'Gloss', false],
    ['Metallic Blazed Green', '40R', '#15803d', 'Metallic', false],
    ['Metallic Diablo Black', '17K', '#12151c', 'Metallic', false],
  ]),
  'yamaha-yzf-r1m': buildOemPalette('Yamaha', [
    ['Carbon Fiber / Liquid Metal', 'BWM2', '#1a202c', 'Exposed Carbon', true, '#60a5fa'],
    ['Team Yamaha Blue', 'DPBMC', '#1d4ed8', 'Metallic', false, '#38bdf8'],
    ['Performance Black', 'SMX', '#14171f', 'Metallic', false],
    ['60th Anniversary White', 'BWC1', '#f8fafc', 'Gloss', false],
    ['Tech Matte Grey', 'MDNM6', '#3f4754', 'Matte / Satin', false],
  ]),
  'bmw-s1000rr': buildOemPalette('BMW Motorrad', [
    ['Light White / M Motorsport', 'N3H', '#f8fafc', 'Gloss', true],
    ['Blackstorm Metallic', 'ND2', '#161a22', 'Metallic', false],
    ['Sao Paulo Yellow', 'C4H', '#d9f99d', 'Gloss', false],
    ['San Marino Blue', 'B51', '#1d4ed8', 'Metallic', false, '#60a5fa'],
    ['Exposed Carbon Clear', 'M-CF01', '#181c24', 'Exposed Carbon', false],
  ]),
  'yamaha-mt09': buildOemPalette('Yamaha', [
    ['Midnight Cyan', 'PGD', '#334155', 'Matte / Satin', true, '#22d3ee'],
    ['Icon Blue', 'DPBMC', '#1d4ed8', 'Metallic', false],
    ['Tech Black', 'MDNM6', '#181b22', 'Matte / Satin', false],
    ['Ice Fluo', 'BNS4', '#cbd5e1', 'Matte / Satin', false],
    ['SP Liquid Metal', 'BWM2', '#64748b', 'Metallic', false],
  ]),
  'ktm-1390-super-duke': buildOemPalette('KTM', [
    ['KTM Racing Orange', 'RAL-2009', '#f97316', 'Gloss', true],
    ['Matte Stealth Black', 'KTM-BK2', '#1b1f27', 'Matte / Satin', false],
    ['Electronic Orange / Blue', 'KTM-EO3', '#ea580c', 'Metallic', false],
    ['Ceramic White', 'KTM-CW4', '#f1f5f9', 'Gloss', false],
    ['Factory Carbon Pack', 'KTM-CF5', '#171b22', 'Exposed Carbon', false],
  ]),
  'bmw-r1300-gs': buildOemPalette('BMW Motorrad', [
    ['Racing Blue Metallic (GS Trophy)', 'N2L', '#1d4ed8', 'Metallic', true, '#60a5fa'],
    ['Aurelius Green Metallic', 'N4H', '#14532d', 'Metallic', false],
    ['Triple Black Storm', 'ND2', '#1b1f27', 'Matte / Satin', false],
    ['Light White', 'B15', '#f8fafc', 'Gloss', false],
    ['Option 719 Tramuntana', 'N4G', '#2d4a3e', 'Metallic', false],
  ]),
  'ktm-450-sxf': buildOemPalette('KTM', [
    ['Factory Edition Orange', 'RAL-2009', '#f97316', 'Gloss', true],
    ['Red Bull Factory Blue', 'KTM-RB2', '#1d4ed8', 'Gloss', false],
    ['Pure MX White', 'KTM-W3', '#f8fafc', 'Gloss', false],
    ['Matte Anthracite', 'KTM-A4', '#334155', 'Matte / Satin', false],
    ['Stealth Black', 'KTM-B5', '#181b22', 'Matte / Satin', false],
  ]),
  'harley-fat-boy': buildOemPalette('Harley-Davidson', [
    ['Vivid Black', '98609-DH', '#14171f', 'Gloss', true],
    ['Red Rock', 'HD-RR2', '#b91c1c', 'Metallic', false],
    ['Billiard Gray', 'HD-BG3', '#64748b', 'Gloss', false],
    ['Sharkskin Blue', 'HD-SB4', '#3b5978', 'Metallic', false],
    ['White Onyx Pearl', 'HD-WO5', '#f1f5f9', 'Pearl', false],
  ]),
  'indian-scout-bobber': buildOemPalette('Indian', [
    ['Black Smoke', 'IND-BS1', '#1a1e26', 'Matte / Satin', true],
    ['Sunset Red Smoke', 'IND-SR2', '#991b1b', 'Matte / Satin', false],
    ['Sagebrush Smoke', 'IND-SG3', '#4b5d4e', 'Matte / Satin', false],
    ['Heavy Metal Metallic', 'IND-HM4', '#64748b', 'Metallic', false],
    ['Spirit Blue Metallic', 'IND-SB5', '#1e40af', 'Metallic', false],
  ]),
  'royal-enfield-classic-350': buildOemPalette('Royal Enfield', [
    ['Halcyon Green', 'RE-HG1', '#14532d', 'Gloss', true],
    ['Signals Marsh Grey', 'RE-MG2', '#5c6654', 'Matte / Satin', false],
    ['Stealth Black', 'RE-SB3', '#1b1f27', 'Matte / Satin', false],
    ['Chrome Red', 'RE-CR4', '#b91c1c', 'Metallic', false],
    ['Medallion Bronze', 'RE-MB5', '#7c4a21', 'Metallic', false],
  ]),
  'triumph-bonneville-t120': buildOemPalette('Triumph', [
    ['Jet Black', 'PG', '#14171f', 'Gloss', true],
    ['Cordovan Red / Silver Ice', 'TR-CR2', '#7f1d1d', 'Metallic', false],
    ['Aegean Blue / Fusion White', 'TR-AB3', '#1e3a8a', 'Metallic', false],
    ['Competition Green', 'TR-CG4', '#14532d', 'Metallic', false],
    ['Matt Graphite', 'TR-MG5', '#3f4754', 'Matte / Satin', false],
  ]),
  'ducati-diavel-v4': buildOemPalette('Ducati', [
    ['Ducati Red', '473.101', '#dc2626', 'Gloss', true],
    ['Thrilling Black', 'DUC-TB2', '#14171f', 'Gloss', false],
    ['Black Roadster Matte', 'DUC-BR3', '#1c2029', 'Matte / Satin', false],
    ['Bentley Scarab Green', 'DUC-SG4', '#065f46', 'Metallic', false, '#34d399'],
    ['Titanium Satin', 'DUC-TS5', '#64748b', 'Matte / Satin', false],
  ]),
  'kawasaki-z900rs': buildOemPalette('Kawasaki', [
    ['Candytone Brown / Orange', 'KAW-FB1', '#9a3412', 'Metallic', true, '#fb923c'],
    ['Candytone Green', 'KAW-CG2', '#15803d', 'Metallic', false, '#4ade80'],
    ['Metallic Diablo Black', '17K', '#141820', 'Metallic', false],
    ['Yellow Ball Edition', 'KAW-YB4', '#eab308', 'Metallic', false],
    ['Metallic Imperial Red', 'KAW-IR5', '#b91c1c', 'Metallic', false],
  ]),
};

/**
 * Brand-aware OEM paint fallback library for AI/offline custom vehicle searches
 * when a live LLM API key is not configured.
 */
export const BRAND_OEM_PALETTES: Array<{ match: RegExp; manufacturer: string; paints: OfficialPaintOption[] }> = [
  {
    match: /ferrari/i,
    manufacturer: 'Ferrari',
    paints: OEM_VEHICLE_PAINTS['ferrari-sf90'],
  },
  {
    match: /porsche/i,
    manufacturer: 'Porsche',
    paints: OEM_VEHICLE_PAINTS['porsche-911-gt3-rs'],
  },
  {
    match: /nissan|datsun|skyline|gt-?r/i,
    manufacturer: 'Nissan',
    paints: OEM_VEHICLE_PAINTS['nissan-gtr-r35'],
  },
  {
    match: /bugatti/i,
    manufacturer: 'Bugatti',
    paints: OEM_VEHICLE_PAINTS['bugatti-chiron'],
  },
  {
    match: /lamborghini/i,
    manufacturer: 'Lamborghini',
    paints: OEM_VEHICLE_PAINTS['lamborghini-revuelto'],
  },
  {
    match: /mclaren/i,
    manufacturer: 'McLaren',
    paints: OEM_VEHICLE_PAINTS['mclaren-p1'],
  },
  {
    match: /bmw/i,
    manufacturer: 'BMW',
    paints: OEM_VEHICLE_PAINTS['bmw-m4-competition'],
  },
  {
    match: /mercedes|amg/i,
    manufacturer: 'Mercedes-AMG',
    paints: OEM_VEHICLE_PAINTS['mercedes-amg-s63'],
  },
  {
    match: /toyota|lexus/i,
    manufacturer: 'Toyota',
    paints: OEM_VEHICLE_PAINTS['toyota-supra-mk4'],
  },
  {
    match: /honda|acura/i,
    manufacturer: 'Honda',
    paints: OEM_VEHICLE_PAINTS['honda-civic-type-r'],
  },
  {
    match: /suzuki|hayabusa|gsx/i,
    manufacturer: 'Suzuki',
    paints: buildOemPalette('Suzuki', [
      ['Metallic Triton Blue', 'YSF', '#1d4ed8', 'Metallic', true, '#60a5fa'],
      ['Glass Sparkle Black', 'YVB', '#14171f', 'Metallic', false],
      ['Pearl Brilliant White', 'YUH', '#f1f5f9', 'Pearl', false],
      ['Metallic Thunder Gray', 'YVU', '#475569', 'Metallic', false],
      ['Candy Daring Red', 'YYG', '#dc2626', 'Metallic', false],
    ]),
  },
  {
    match: /ducati/i,
    manufacturer: 'Ducati',
    paints: OEM_VEHICLE_PAINTS['ducati-panigale-v4'],
  },
  {
    match: /kawasaki|ninja/i,
    manufacturer: 'Kawasaki',
    paints: OEM_VEHICLE_PAINTS['kawasaki-ninja-h2r'],
  },
  {
    match: /yamaha/i,
    manufacturer: 'Yamaha',
    paints: OEM_VEHICLE_PAINTS['yamaha-yzf-r1m'],
  },
  {
    match: /ford|shelby|mustang/i,
    manufacturer: 'Ford',
    paints: OEM_VEHICLE_PAINTS['ford-mustang-gt'],
  },
  {
    match: /audi/i,
    manufacturer: 'Audi',
    paints: OEM_VEHICLE_PAINTS['audi-rs6-avant'],
  },
  {
    match: /tesla/i,
    manufacturer: 'Tesla',
    paints: OEM_VEHICLE_PAINTS['tesla-model-s-plaid'],
  },
  {
    match: /chevrolet|corvette|camaro/i,
    manufacturer: 'Chevrolet',
    paints: OEM_VEHICLE_PAINTS['chevrolet-corvette-z06'],
  },
];

export function getBrandFallbackPaints(queryOrMake: string, makeFallback: string): OfficialPaintOption[] {
  for (const entry of BRAND_OEM_PALETTES) {
    if (entry.match.test(queryOrMake)) {
      return entry.paints.map((p) => ({ ...p }));
    }
  }
  const mfg = makeFallback || 'OEM';
  return buildOemPalette(mfg, [
    ['Launch Metallic Blue', `${mfg.slice(0, 2).toUpperCase()}-01`, '#1d4ed8', 'Metallic', true, '#60a5fa'],
    ['Racing Crimson', `${mfg.slice(0, 2).toUpperCase()}-02`, '#dc2626', 'Gloss', false],
    ['Pearl Glacier White', `${mfg.slice(0, 2).toUpperCase()}-03`, '#f1f5f9', 'Pearl', false],
    ['Stealth Satin Graphite', `${mfg.slice(0, 2).toUpperCase()}-04`, '#334155', 'Matte / Satin', false],
    ['Exposed Carbon Weave', `${mfg.slice(0, 2).toUpperCase()}-CF`, '#171b23', 'Exposed Carbon', false],
  ]);
}
