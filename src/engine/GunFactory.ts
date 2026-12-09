import * as THREE from 'three';
import type { GunPartInfo, GunSpec, OfficialPaintOption } from '../types/vehicle';

export interface BuiltGun {
  root: THREE.Group;
  parts: Record<string, THREE.Group>;
  /** Internal cutaway pieces revealed by X-Ray. */
  internals: Record<string, THREE.Object3D>;
  /** Surfaces that receive the Cerakote finish. */
  finishMaterials: THREE.MeshPhysicalMaterial[];
  /** Reveal order used for the exploded view. */
  partOrder: string[];
}

const PLATFORM_SCALE: Record<string, number> = {
  AR: 1,
  AK: 1.02,
  BATTLE_RIFLE: 1.08,
  PISTOL: 0.62,
  ANTI_MATERIAL: 1.55,
  SHOTGUN: 1.08,
};

function box(
  size: [number, number, number],
  pos: [number, number, number],
  mat: THREE.Material,
  name: string
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(size[0], size[1], size[2]), mat);
  mesh.position.set(pos[0], pos[1], pos[2]);
  mesh.name = name;
  return mesh;
}

function cyl(
  radius: number,
  length: number,
  pos: [number, number, number],
  mat: THREE.Material,
  name: string,
  axis: 'z' | 'y' = 'z'
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, length, 20), mat);
  if (axis === 'z') mesh.rotation.x = Math.PI / 2;
  mesh.position.set(pos[0], pos[1], pos[2]);
  mesh.name = name;
  return mesh;
}

/**
 * Builds the procedural fallback firearm from primitives. Every moving group is
 * its own THREE.Group so X-Ray and Exploded teardown can isolate it by key.
 */
export function buildGun(spec: GunSpec, finish: OfficialPaintOption): BuiltGun {
  const s = PLATFORM_SCALE[spec.platform] ?? 1;
  const isPistol = spec.platform === 'PISTOL';
  const isShotgun = spec.platform === 'SHOTGUN';
  const isAnti = spec.platform === 'ANTI_MATERIAL';

  const finishMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(finish.hex),
    metalness: finish.metalness ?? 0.5,
    roughness: finish.roughness ?? 0.4,
    clearcoat: finish.clearcoat ?? 0.25,
    clearcoatRoughness: finish.clearcoatRoughness ?? 0.3,
  });
  const steel = new THREE.MeshStandardMaterial({ color: 0x2a2d31, metalness: 0.9, roughness: 0.32 });
  const polymer = new THREE.MeshStandardMaterial({ color: 0x1b1d20, metalness: 0.1, roughness: 0.78 });
  const glass = new THREE.MeshPhysicalMaterial({
    color: 0x3fb6ff,
    metalness: 0.1,
    roughness: 0.05,
    transmission: 0.85,
    transparent: true,
    opacity: 0.7,
    emissive: new THREE.Color(0x1b6f9e),
    emissiveIntensity: 0.6,
  });
  const internalMat = new THREE.MeshStandardMaterial({
    color: 0x7dd3fc,
    metalness: 0.6,
    roughness: 0.25,
    emissive: new THREE.Color(0x0ea5e9),
    emissiveIntensity: 1.1,
  });

  const root = new THREE.Group();
  root.name = `gun-${spec.id}`;
  const parts: Record<string, THREE.Group> = {};
  const internals: Record<string, THREE.Object3D> = {};

  const group = (key: string): THREE.Group => {
    const g = new THREE.Group();
    g.name = key;
    parts[key] = g;
    root.add(g);
    return g;
  };

  // Upper / lower receivers
  const upper = group('upper');
  upper.add(box([0.115, 0.075, 0.5 * s], [0, 0.125, 0.02], finishMat, 'upper-receiver'));
  upper.add(box([0.1, 0.05, 0.24 * s], [0, 0.185, 0.0], steel, 'rail'));

  const lower = group('lower');
  lower.add(box([0.1, 0.16, 0.42 * s], [0, 0.0, -0.04 * s], finishMat, 'lower-receiver'));
  lower.add(box([0.06, 0.12, 0.09], [0, -0.12, -0.16 * s], polymer, 'grip'));
  const guard = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.012, 8, 18), steel);
  guard.position.set(0, -0.09, -0.02 * s);
  guard.rotation.x = Math.PI / 2;
  lower.add(guard);

  // Barrel
  const barrel = group('barrel');
  barrel.add(cyl(0.022 * s, 0.62 * s, [0, 0.06, 0.56 * s], steel, 'barrel', 'z'));

  // Handguard
  const handguard = group('handguard');
  handguard.add(box([0.095, 0.095, 0.34 * s], [0, 0.06, 0.4 * s], finishMat, 'handguard'));
  handguard.add(box([0.1, 0.02, 0.34 * s], [0, -0.01, 0.4 * s], steel, 'm-lok'));

  // Muzzle device
  const muzzle = group('muzzle');
  muzzle.add(cyl(0.034 * s, 0.13 * s, [0, 0.06, 0.9 * s], steel, 'muzzle', 'z'));

  // Optic
  const optic = group('optic');
  if (!isShotgun) {
    optic.add(box([0.075, 0.06, 0.2 * s], [0, 0.225, 0.02], steel, 'optic-body'));
    optic.add(cyl(0.034, 0.06, [0, 0.225, 0.13 * s], glass, 'lens', 'z'));
  } else {
    optic.add(box([0.05, 0.05, 0.03], [0, 0.2, -0.02], steel, 'ghost-ring'));
  }

  // Stock
  const stock = group('stock');
  if (isPistol) {
    stock.add(box([0.095, 0.12, 0.09], [0, -0.1, -0.24], polymer, 'backstrap'));
  } else if (isShotgun) {
    stock.add(box([0.09, 0.15, 0.36 * s], [0, 0.0, -0.36 * s], finishMat, 'stock'));
  } else if (isAnti) {
    stock.add(box([0.11, 0.17, 0.42 * s], [0, 0.0, -0.44 * s], finishMat, 'stock'));
    stock.add(box([0.03, 0.2, 0.03], [0, -0.12, -0.3], steel, 'monopod'));
  } else {
    stock.add(box([0.085, 0.13, 0.3 * s], [0, 0.0, -0.34 * s], finishMat, 'stock'));
  }

  // Magazine
  const magazine = group('magazine');
  const mag = box(
    isShotgun ? [0.06, 0.11, 0.42 * s] : [0.07, 0.22 * s, 0.13 * s],
    isShotgun ? [0, -0.08, 0.35 * s] : [0, -0.18 * s, 0.04 * s],
    polymer,
    'magazine'
  );
  if (!isShotgun) mag.rotation.x = -0.16;
  magazine.add(mag);

  // X-Ray internals
  const bcg = cyl(0.028 * s, 0.42 * s, [0, 0.11, 0.06 * s], internalMat, 'bcg', 'z');
  internals.bcg = bcg;
  const firingPin = cyl(0.007, 0.34 * s, [0, 0.11, 0.06 * s], internalMat, 'firing-pin', 'z');
  internals.firingPin = firingPin;
  const gasSystem = cyl(0.012 * s, 0.5 * s, [0, 0.165, 0.32 * s], internalMat, 'gas-tube', 'z');
  internals.gasSystem = gasSystem;
  const recoilSpring = cyl(0.02, 0.24 * s, [0, 0.11, -0.26 * s], internalMat, 'recoil-spring', 'z');
  internals.recoilSpring = recoilSpring;
  const magStack = new THREE.Group();
  const rounds = isPistol ? 6 : 8;
  for (let i = 0; i < rounds; i++) {
    const r = cyl(
      0.008,
      0.05,
      [0, -0.18 * s + i * 0.025 * s, 0.04 * s + (isShotgun ? i * 0.03 : 0)],
      internalMat,
      `round-${i}`,
      'z'
    );
    magStack.add(r);
  }
  internals.magazineStack = magStack;

  // Internals live on the root, hidden until X-Ray.
  for (const key of Object.keys(internals)) {
    internals[key].userData.internal = true;
    internals[key].visible = false;
    root.add(internals[key]);
  }
  magStack.userData.internal = true;
  magStack.visible = false;
  root.add(magStack);

  root.position.set(0, 0, 0);
  return {
    root,
    parts,
    internals,
    finishMaterials: [finishMat],
    partOrder: ['upper', 'lower', 'barrel', 'handguard', 'muzzle', 'optic', 'bcg', 'stock', 'magazine'],
  };
}

/** Offset used by the exploded view for each part. */
export function gunExplodeOffset(key: string): [number, number, number] {
  switch (key) {
    case 'upper':
      return [0, 0.35, 0];
    case 'lower':
      return [0, -0.32, 0];
    case 'barrel':
      return [0, 0.18, 0.32];
    case 'handguard':
      return [0, -0.12, 0.28];
    case 'muzzle':
      return [0, 0.06, 0.5];
    case 'optic':
      return [0, 0.42, 0];
    case 'bcg':
      return [0, 0.16, -0.18];
    case 'stock':
      return [0, 0, -0.36];
    case 'magazine':
      return [0, -0.42, 0.08];
    default:
      return [0, 0, 0];
  }
}

/** Maps a part key to its armorer metadata entry. */
export function gunPartInfo(spec: GunSpec, key: string): GunPartInfo | undefined {
  return spec.parts.find((p) => p.key === key);
}
