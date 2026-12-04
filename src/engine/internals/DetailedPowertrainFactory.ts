import * as THREE from 'three';
import type {
  ExplodedMicroNode,
  SubAssemblyKey,
  VehicleMaterialSet,
  VehicleSpec,
} from '../../types/vehicle';
import { makeHelixGeometry, makeTube } from '../builders/builderUtils';

export interface DetailedInternalsOptions {
  spec: VehicleSpec;
  mats: VehicleMaterialSet;
  parts: Record<SubAssemblyKey, THREE.Group>;
  isMoto: boolean;
  frontZ?: number;
  rearZ?: number;
  scale?: number;
  injectWheels?: boolean;
  injectSuspension?: boolean;
  injectCabinAndCooling?: boolean;
  markInternalOnly?: boolean;
}

/**
 * Creates a rounded, beveled CAD casing using ExtrudeGeometry (zero raw BoxGeometry slabs).
 */
function makeSculptedCasing(
  w: number,
  h: number,
  l: number,
  radius = 0.02,
  bevel = 0.012
): THREE.ExtrudeGeometry {
  const hw = Math.max(0.01, w * 0.5 - bevel);
  const hh = Math.max(0.01, h * 0.5 - bevel);
  const r = Math.min(radius, hw * 0.85, hh * 0.85);

  const shape = new THREE.Shape();
  shape.moveTo(-hw + r, -hh);
  shape.lineTo(hw - r, -hh);
  shape.quadraticCurveTo(hw, -hh, hw, -hh + r);
  shape.lineTo(hw, hh - r);
  shape.quadraticCurveTo(hw, hh, hw - r, hh);
  shape.lineTo(-hw + r, hh);
  shape.quadraticCurveTo(-hw, hh, -hw, hh - r);
  shape.lineTo(-hw, -hh + r);
  shape.quadraticCurveTo(-hw, -hh, -hw + r, -hh);

  const depth = Math.max(0.01, l - bevel * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 6,
  });
  geo.translate(0, 0, -depth * 0.5);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Cross-drilled ventilated brake rotor via ExtrudeGeometry with circular cutout & radial vent holes.
 */
function makeDrilledRotorGeometry(outerR: number, thickness: number): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.absarc(0, 0, outerR, 0, Math.PI * 2, false);

  const innerHole = new THREE.Path();
  innerHole.absarc(0, 0, outerR * 0.44, 0, Math.PI * 2, true);
  shape.holes.push(innerHole);

  // 12 radial cross-drilled cooling vents
  const holeR = outerR * 0.042;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const radial = outerR * (i % 2 === 0 ? 0.66 : 0.80);
    const h = new THREE.Path();
    h.absarc(Math.cos(a) * radial, Math.sin(a) * radial, holeR, 0, Math.PI * 2, true);
    shape.holes.push(h);
  }

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: 0.003,
    bevelSize: 0.003,
    bevelSegments: 1,
    curveSegments: 20,
  });
  geo.translate(0, 0, -thickness * 0.5);
  geo.rotateY(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Sculpted curved 6-piston monobloc brake caliper profile.
 */
function makeCaliperGeometry(rotorR: number, thickness: number): THREE.ExtrudeGeometry {
  const rIn = rotorR * 0.72;
  const rOut = rotorR * 1.14;
  const a0 = -0.58;
  const a1 = 0.58;
  const shape = new THREE.Shape();
  shape.absarc(0, 0, rOut, a0, a1, false);
  shape.absarc(0, 0, rIn, a1, a0, true);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.007,
    bevelSegments: 2,
    curveSegments: 12,
  });
  geo.translate(0, 0, -thickness * 0.5);
  geo.rotateY(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Sculpted automotive tire profile via LatheGeometry (curved sidewalls + crowned tread).
 */
function makeProfiledTireGeometry(radius: number, width: number, isMoto: boolean): THREE.LatheGeometry {
  const rimR = radius * (isMoto ? 0.70 : 0.66);
  const hw = width * 0.5;
  const crown = isMoto ? radius * 0.04 : radius * 0.015;
  const pts = [
    new THREE.Vector2(rimR, -hw * 0.78),
    new THREE.Vector2(rimR + (radius - rimR) * 0.42, -hw * 0.98),
    new THREE.Vector2(radius - crown, -hw * 0.88),
    new THREE.Vector2(radius, -hw * 0.35),
    new THREE.Vector2(radius + crown * 0.35, 0),
    new THREE.Vector2(radius, hw * 0.35),
    new THREE.Vector2(radius - crown, hw * 0.88),
    new THREE.Vector2(rimR + (radius - rimR) * 0.42, hw * 0.98),
    new THREE.Vector2(rimR, hw * 0.78),
    new THREE.Vector2(rimR, -hw * 0.78),
  ];
  const geo = new THREE.LatheGeometry(pts, 28);
  geo.rotateZ(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Snail-shell turbocharger (Torus volute + Lathe inlet bellmouth + center cartridge).
 */
function buildTurboSnail(
  scale: number,
  mats: VehicleMaterialSet
): THREE.Group {
  const g = new THREE.Group();
  const compHousing = new THREE.Mesh(
    new THREE.TorusGeometry(0.068 * scale, 0.032 * scale, 12, 20),
    mats.alloy
  );
  compHousing.position.z = 0.032 * scale;
  g.add(compHousing);

  const turbHousing = new THREE.Mesh(
    new THREE.TorusGeometry(0.062 * scale, 0.028 * scale, 12, 20),
    mats.darkMetal
  );
  turbHousing.position.z = -0.032 * scale;
  g.add(turbHousing);

  const cartridge = new THREE.Mesh(
    new THREE.CylinderGeometry(0.036 * scale, 0.036 * scale, 0.072 * scale, 14),
    mats.engineBlock
  );
  cartridge.rotation.x = Math.PI / 2;
  g.add(cartridge);

  // Bellmouth compressor inlet via LatheGeometry
  const bellPts = [
    new THREE.Vector2(0.022 * scale, 0),
    new THREE.Vector2(0.028 * scale, 0.028 * scale),
    new THREE.Vector2(0.044 * scale, 0.046 * scale),
  ];
  const bell = new THREE.Mesh(new THREE.LatheGeometry(bellPts, 14), mats.chrome);
  bell.rotation.x = Math.PI / 2;
  bell.position.z = 0.048 * scale;
  g.add(bell);

  return g;
}

/**
 * Tapered titanium GP exhaust silencer via LatheGeometry.
 */
function buildTaperedMuffler(scale: number, mats: VehicleMaterialSet): THREE.Group {
  const g = new THREE.Group();
  const pts = [
    new THREE.Vector2(0.026 * scale, 0),
    new THREE.Vector2(0.048 * scale, 0.14 * scale),
    new THREE.Vector2(0.064 * scale, 0.42 * scale),
    new THREE.Vector2(0.056 * scale, 0.48 * scale),
    new THREE.Vector2(0.038 * scale, 0.48 * scale),
  ];
  const body = new THREE.Mesh(new THREE.LatheGeometry(pts, 18), mats.chrome);
  body.rotation.x = -Math.PI / 2;
  g.add(body);

  const endCap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.044 * scale, 0.058 * scale, 0.06 * scale, 16),
    mats.carbon
  );
  endCap.rotation.x = Math.PI / 2;
  endCap.position.z = -0.49 * scale;
  g.add(endCap);
  return g;
}

/**
 * Helper to register a group as a Tier 1/2/3 micro-node with automatic `internalOnly` tagging.
 */
function registerMicroNode(
  microNodes: ExplodedMicroNode[],
  parent: THREE.Object3D,
  obj: THREE.Object3D,
  opts: {
    id: string;
    tier: 1 | 2 | 3;
    parentPartKey: SubAssemblyKey;
    explodeOffset: [number, number, number];
    title: string;
    parentSystem: string;
    material: string;
    weightKg: number;
    operatingSpec: string;
    notes: string;
    markInternalOnly: boolean;
  }
): void {
  obj.name = opts.id;
  obj.userData.microId = opts.id;
  obj.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      child.castShadow = !opts.markInternalOnly;
      child.receiveShadow = true;
      child.userData.microId = opts.id;
      if (opts.markInternalOnly) {
        child.userData.internalOnly = true;
      }
    }
  });
  parent.add(obj);

  microNodes.push({
    id: opts.id,
    tier: opts.tier,
    object: obj,
    parentPartKey: opts.parentPartKey,
    restPos: [obj.position.x, obj.position.y, obj.position.z],
    explodeOffset: opts.explodeOffset,
    title: opts.title,
    parentSystem: opts.parentSystem,
    material: opts.material,
    weightKg: opts.weightKg,
    operatingSpec: opts.operatingSpec,
    notes: opts.notes,
  });
}

/**
 * Builds sculpted, zero-box CAD internal assemblies (Powertrain, Battery/Fuel, Cooling,
 * Cabin Buckets, Active Aero Actuators, and Nested Corner Wheel/Brake/Suspension Sub-Assemblies)
 * and registers 25+ Tier 2 & Tier 3 `ExplodedMicroNode` entries for zoom-driven teardown.
 */
export function buildDetailedInternals(options: DetailedInternalsOptions): ExplodedMicroNode[] {
  const {
    spec,
    mats,
    parts,
    isMoto,
    scale = isMoto ? 0.68 : 0.94,
    injectWheels = false,
    injectSuspension = false,
    injectCabinAndCooling = true,
    markInternalOnly = false,
  } = options;

  const frontZ = options.frontZ ?? spec.dims.wheelbase * 0.5;
  const rearZ = options.rearZ ?? -spec.dims.wheelbase * 0.5;
  const { groundClearance: gc, width: W, wheelbase: WB, wheelRadius: r, wheelWidth: ww } = spec.dims;
  const { enginePosition, cylinderCount } = spec.visualDNA.internalLayout;
  const isEV = spec.engineType === 'electric' || cylinderCount === 'Dual-Motor-EV' || enginePosition === 'skateboard-ev-pack';
  const microNodes: ExplodedMicroNode[] = [];

  // Copper busbar & machined aluminum accent materials (lightweight, shared locally)
  const copperMat = new THREE.MeshStandardMaterial({
    color: 0xd97706,
    metalness: 0.88,
    roughness: 0.24,
  });
  const hvOrangeMat = new THREE.MeshStandardMaterial({
    color: 0xf97316,
    metalness: 0.15,
    roughness: 0.42,
    emissive: 0x7c2d12,
    emissiveIntensity: 0.22,
  });
  const siliconeBlueMat = new THREE.MeshStandardMaterial({
    color: 0x0284c7,
    metalness: 0.12,
    roughness: 0.36,
  });

  // =========================================================================
  // 1. POWERTRAIN & ENERGY STORAGE (ZERO BOX SLABS)
  // =========================================================================
  if (isMoto) {
    const ey = gc + 0.24;
    const ez = 0.04;

    if (isEV) {
      // Sculpted cylindrical brushless e-motor + ribbed inverter + prismatic frame battery
      const motorGrp = new THREE.Group();
      motorGrp.position.set(0, ey, ez - 0.12);
      const stator = new THREE.Mesh(
        new THREE.CylinderGeometry(0.13 * scale, 0.13 * scale, 0.34 * scale, 22),
        mats.engineBlock
      );
      stator.rotation.z = Math.PI / 2;
      motorGrp.add(stator);
      for (let i = -3; i <= 3; i++) {
        const fin = new THREE.Mesh(
          new THREE.TorusGeometry(0.134 * scale, 0.008 * scale, 6, 20),
          mats.alloy
        );
        fin.rotation.y = Math.PI / 2;
        fin.position.x = i * 0.042 * scale;
        motorGrp.add(fin);
      }
      registerMicroNode(microNodes, parts.engine, motorGrp, {
        id: 'moto_emotor_core',
        tier: 2,
        parentPartKey: 'engine',
        explodeOffset: [0.42, -0.05, 0],
        title: 'Axial-Flux Brushless E-Motor',
        parentSystem: 'Electric Powertrain',
        material: 'Liquid-Cooled Aluminum Stator / Neodymium Rotor',
        weightKg: 19,
        operatingSpec: '14,000 RPM · 96% Efficiency · 400V',
        notes: 'Finned cylindrical stator delivers instant peak torque directly to the countershaft.',
        markInternalOnly,
      });

      const batGrp = new THREE.Group();
      batGrp.position.set(0, ey + 0.16, ez + 0.06);
      const packCase = new THREE.Mesh(makeSculptedCasing(0.28, 0.34, 0.44, 0.04, 0.015), mats.batteryPack);
      batGrp.add(packCase);
      for (let i = -2; i <= 2; i++) {
        const bus = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.38, 8), copperMat);
        bus.rotation.x = Math.PI / 2;
        bus.position.set(i * 0.048, 0.18, 0);
        batGrp.add(bus);
      }
      registerMicroNode(microNodes, parts.battery, batGrp, {
        id: 'moto_hv_pack',
        tier: 2,
        parentPartKey: 'battery',
        explodeOffset: [0, 0.48, 0.18],
        title: '400V Lithium-Ion Cell Array',
        parentSystem: 'Energy Storage',
        material: '21700 Cylindrical Cells / Copper Busbars',
        weightKg: 48,
        operatingSpec: '18.5 kWh · 45°C Active Liquid Cool',
        notes: 'Centralized structural battery module acts as stressed chassis core.',
        markInternalOnly,
      });
    } else {
      // Sculpted ICE motorcycle engine: finned crankcase, angled/inline cylinders, swept headers, tapered GP pipe, clutch & InstancedMesh chain
      const crankGrp = new THREE.Group();
      crankGrp.position.set(0, ey, ez);
      const caseBody = new THREE.Mesh(
        new THREE.CylinderGeometry(0.14 * scale, 0.13 * scale, 0.36 * scale, 18),
        mats.engineBlock
      );
      caseBody.rotation.z = Math.PI / 2;
      crankGrp.add(caseBody);
      const sump = new THREE.Mesh(makeSculptedCasing(0.26 * scale, 0.11 * scale, 0.32 * scale, 0.025, 0.01), mats.darkMetal);
      sump.position.set(0, -0.11 * scale, -0.02);
      crankGrp.add(sump);
      registerMicroNode(microNodes, parts.engine, crankGrp, {
        id: 'moto_crankcase',
        tier: 2,
        parentPartKey: 'engine',
        explodeOffset: [0.38, -0.10, 0],
        title: 'Split Aluminum Crankcase & Gearbox',
        parentSystem: 'Powertrain Core',
        material: 'Sand-Cast A356-T6 Aluminum',
        weightKg: 28,
        operatingSpec: '6-Speed Cassette · 3.8 Bar Oil Pressure',
        notes: 'Houses forged counter-rotating crankshaft and close-ratio racing cassette transmission.',
        markInternalOnly,
      });

      // Finned Cylinder Head & Barrels
      const headGrp = new THREE.Group();
      headGrp.position.set(0, ey + 0.18 * scale, ez + 0.04 * scale);
      const isVTwin = cylinderCount === 'V-Twin';
      const cylCount = isVTwin ? 2 : cylinderCount === 'Single' ? 1 : 4;
      for (let i = 0; i < cylCount; i++) {
        const cyl = new THREE.Group();
        const barrel = new THREE.Mesh(
          new THREE.CylinderGeometry(0.056 * scale, 0.052 * scale, 0.22 * scale, 16),
          mats.darkMetal
        );
        cyl.add(barrel);
        for (let f = -2; f <= 2; f++) {
          const fin = new THREE.Mesh(
            new THREE.CylinderGeometry(0.072 * scale, 0.072 * scale, 0.008 * scale, 16),
            mats.alloy
          );
          fin.position.y = f * 0.036 * scale;
          cyl.add(fin);
        }
        const valveCap = new THREE.Mesh(makeSculptedCasing(0.11 * scale, 0.045 * scale, 0.11 * scale, 0.02, 0.008), mats.caliper);
        valveCap.position.y = 0.125 * scale;
        cyl.add(valveCap);
        if (isVTwin) {
          cyl.rotation.x = i === 0 ? 0.44 : -0.44;
          cyl.position.z = i === 0 ? 0.08 * scale : -0.08 * scale;
        } else {
          cyl.position.x = (i - (cylCount - 1) * 0.5) * 0.092 * scale;
          cyl.rotation.x = 0.32;
        }
        headGrp.add(cyl);
      }
      registerMicroNode(microNodes, parts.engine, headGrp, {
        id: 'moto_cylinder_head',
        tier: 3,
        parentPartKey: 'engine',
        explodeOffset: [0.44, 0.36, 0.12],
        title: `${cylinderCount} Finned Cylinders & Desmo/DOHC Head`,
        parentSystem: 'Top-End Valvetrain',
        material: 'Nikasil-Plated Alloy / Titanium Valves',
        weightKg: 14,
        operatingSpec: '13.8:1 Compression · 14,500 RPM',
        notes: 'High-flow ported cylinder head with finger-follower titanium intake and exhaust valves.',
        markInternalOnly,
      });

      // Exposed Dry Clutch Basket on Right Side
      const clutchGrp = new THREE.Group();
      clutchGrp.position.set(0.21 * scale, ey - 0.02, ez - 0.08 * scale);
      const basket = new THREE.Mesh(new THREE.CylinderGeometry(0.088 * scale, 0.088 * scale, 0.045 * scale, 20), mats.alloy);
      basket.rotation.z = Math.PI / 2;
      clutchGrp.add(basket);
      const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.068 * scale, 0.068 * scale, 0.056 * scale, 16), mats.caliper);
      plate.rotation.z = Math.PI / 2;
      clutchGrp.add(plate);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.011 * scale, 0.011 * scale, 0.068 * scale, 8), mats.goldFork);
        cap.rotation.z = Math.PI / 2;
        cap.position.set(0.01, Math.cos(a) * 0.045 * scale, Math.sin(a) * 0.045 * scale);
        clutchGrp.add(cap);
      }
      registerMicroNode(microNodes, parts.engine, clutchGrp, {
        id: 'moto_dry_clutch',
        tier: 3,
        parentPartKey: 'engine',
        explodeOffset: [0.68, -0.04, -0.06],
        title: 'Multi-Plate Slipper Clutch Assembly',
        parentSystem: 'Primary Transmission',
        material: 'CNC Billet Basket / Sintered Friction Plates',
        weightKg: 4,
        operatingSpec: 'Back-Torque Limiter · 6-Spring Pressure Plate',
        notes: 'Prevents rear wheel hop under aggressive track downshifts while keeping rotational inertia low.',
        markInternalOnly,
      });

      // Swept Titanium Exhaust Headers + Tapered GP Muffler
      const exhGrp = new THREE.Group();
      for (let i = 0; i < Math.min(2, cylCount); i++) {
        const sx = (i === 0 ? -0.05 : 0.05) * scale;
        exhGrp.add(
          makeTube(
            [
              [sx, ey + 0.16 * scale, ez + 0.16 * scale],
              [sx * 1.4, ey - 0.14 * scale, ez + 0.18 * scale],
              [0.14 * scale, ey - 0.16 * scale, ez - 0.18 * scale],
              [0.18 * scale, ey - 0.04 * scale, rearZ + 0.24],
            ],
            0.022 * scale,
            mats.chrome,
            16
          )
        );
      }
      const muffler = buildTaperedMuffler(scale * 1.05, mats);
      muffler.position.set(0.19 * scale, ey - 0.02 * scale, rearZ + 0.24);
      muffler.rotation.x = 0.26;
      exhGrp.add(muffler);
      registerMicroNode(microNodes, parts.engine, exhGrp, {
        id: 'moto_titanium_exhaust',
        tier: 2,
        parentPartKey: 'engine',
        explodeOffset: [0.58, -0.24, -0.34],
        title: 'Titanium Swept Headers & GP Muffler',
        parentSystem: 'Exhaust System',
        material: 'Grade-5 Hydroformed Titanium / Carbon End-Cap',
        weightKg: 5,
        operatingSpec: '880°C Peak EGT · 104 dB Track Resonance',
        notes: 'Equal-length hydroformed headers merge into a low-backpressure conical titanium silencer.',
        markInternalOnly,
      });

      // InstancedMesh 525 Roller Drive Chain + Rear Sprocket
      const chainGrp = new THREE.Group();
      const sprocket = new THREE.Mesh(new THREE.TorusGeometry(0.11 * scale, 0.012 * scale, 8, 24), mats.goldFork);
      sprocket.rotation.y = Math.PI / 2;
      sprocket.position.set(-0.14 * scale, r, rearZ);
      chainGrp.add(sprocket);

      const linkCount = 26;
      const linkGeo = new THREE.CylinderGeometry(0.008, 0.008, 0.022, 6);
      linkGeo.rotateZ(Math.PI / 2);
      const chainMesh = new THREE.InstancedMesh(linkGeo, mats.goldFork, linkCount);
      const dummy = new THREE.Object3D();
      const startZ = ez - 0.16;
      const endZ = rearZ;
      for (let i = 0; i < linkCount; i++) {
        const top = i < linkCount / 2;
        const t = top ? i / (linkCount / 2 - 1) : (i - linkCount / 2) / (linkCount / 2 - 1);
        const z = THREE.MathUtils.lerp(startZ, endZ, t);
        const y = THREE.MathUtils.lerp(ey - 0.02, r, t) + (top ? 0.075 * scale : -0.075 * scale);
        dummy.position.set(-0.14 * scale, y, z);
        dummy.updateMatrix();
        chainMesh.setMatrixAt(i, dummy.matrix);
      }
      chainMesh.instanceMatrix.needsUpdate = true;
      chainGrp.add(chainMesh);
      registerMicroNode(microNodes, parts.axles, chainGrp, {
        id: 'moto_drive_chain',
        tier: 3,
        parentPartKey: 'axles',
        explodeOffset: [-0.52, -0.08, -0.22],
        title: '525 X-Ring Roller Chain & Rear Sprocket',
        parentSystem: 'Final Drive',
        material: 'Hard-Anodized 7075-T6 Alloy / Gold Roller Links',
        weightKg: 3,
        operatingSpec: '16/42 Tooth Ratio · 42 kN Tensile Load',
        notes: 'Low-friction sealed X-ring chain transfers rear-wheel torque across the swingarm pivot.',
        markInternalOnly,
      });

      // Sculpted Fuel Cell & Trellis Subframe
      const tankGrp = new THREE.Group();
      tankGrp.position.set(0, ey + 0.34, ez + 0.12);
      const cell = new THREE.Mesh(makeSculptedCasing(0.32, 0.22, 0.48, 0.06, 0.022), mats.batteryPack);
      tankGrp.add(cell);
      registerMicroNode(microNodes, parts.battery, tankGrp, {
        id: 'moto_fuel_cell',
        tier: 2,
        parentPartKey: 'battery',
        explodeOffset: [0, 0.56, 0.16],
        title: 'Hydroformed Aluminum Fuel Cell',
        parentSystem: 'Fuel & Energy',
        material: '5052 Hydroformed Aluminum / Baffled Foam',
        weightKg: 6,
        operatingSpec: '17.0 L Capacity · 3.5 Bar In-Tank Pump',
        notes: 'Extends beneath the rider saddle to keep fuel mass centered near the bike center of gravity.',
        markInternalOnly,
      });
    }
  } else {
    // =========================================================================
    // 4-WHEEL AUTOMOTIVE POWERTRAIN (EV / W16 / V12 / V10 / V8 / Flat-6 / Inline)
    // =========================================================================
    let ez = frontZ - 0.22;
    let ey = gc + 0.34;
    let bz = rearZ + 0.42;
    let by = gc + 0.16;

    if (enginePosition === 'mid-rear') {
      ez = rearZ + 0.56;
      ey = gc + 0.33;
      bz = 0.22;
      by = gc + 0.16;
    } else if (enginePosition === 'rear-flat') {
      ez = rearZ - 0.08;
      ey = gc + 0.30;
      bz = frontZ - 0.16;
      by = gc + 0.18;
    } else if (enginePosition === 'skateboard-ev-pack') {
      ez = rearZ + 0.16;
      ey = gc + 0.25;
      bz = 0;
      by = gc + 0.13;
    }

    if (isEV) {
      // Front & Rear Ribbed Cylindrical Electric Drive Units + Beveled SiC Inverters
      const axlesSpec: Array<{ id: string; label: string; z: number; expZ: number }> = [
        { id: 'ev_front_eaxle', label: 'Front Permanent-Magnet E-Axle', z: frontZ - 0.06, expZ: 0.58 },
        { id: 'ev_rear_eaxle', label: 'Rear Dual-Rotor Torque-Vectoring E-Axle', z: rearZ + 0.08, expZ: -0.62 },
      ];
      for (const ax of axlesSpec) {
        const unitGrp = new THREE.Group();
        unitGrp.position.set(0, gc + 0.26, ax.z);

        // Ribbed cylindrical motor housing
        const motorCore = new THREE.Mesh(
          new THREE.CylinderGeometry(0.17 * scale, 0.17 * scale, 0.58 * scale, 22),
          mats.engineBlock
        );
        motorCore.rotation.z = Math.PI / 2;
        unitGrp.add(motorCore);

        for (let f = -4; f <= 4; f++) {
          const rib = new THREE.Mesh(
            new THREE.TorusGeometry(0.176 * scale, 0.008 * scale, 6, 20),
            mats.alloy
          );
          rib.rotation.y = Math.PI / 2;
          rib.position.x = f * 0.056 * scale;
          unitGrp.add(rib);
        }

        // Helical reduction gearbox housing on right end
        const gearHousing = new THREE.Mesh(
          new THREE.CylinderGeometry(0.14 * scale, 0.19 * scale, 0.18 * scale, 18),
          mats.darkMetal
        );
        gearHousing.rotation.z = Math.PI / 2;
        gearHousing.position.x = 0.34 * scale;
        unitGrp.add(gearHousing);

        // Output half-shaft flanges
        for (const s of [-1, 1]) {
          const flange = new THREE.Mesh(
            new THREE.CylinderGeometry(0.065 * scale, 0.065 * scale, 0.08 * scale, 12),
            mats.chrome
          );
          flange.rotation.z = Math.PI / 2;
          flange.position.x = s * 0.44 * scale;
          unitGrp.add(flange);
        }

        registerMicroNode(microNodes, parts.engine, unitGrp, {
          id: ax.id,
          tier: 2,
          parentPartKey: 'engine',
          explodeOffset: [0, 0.22, ax.expZ],
          title: ax.label,
          parentSystem: 'Electric Drive Unit',
          material: 'Hairpin Copper Stator / Helical Steel Gearset',
          weightKg: 64,
          operatingSpec: '20,000 RPM · 97% Peak Efficiency · Oil-Cooled',
          notes: 'Integrated hairpin-wound motor with single-speed helical reduction gearbox and active torque vectoring.',
          markInternalOnly,
        });

        // Tier-3 Silicon-Carbide Inverter stacked on top of the E-Axle
        const invGrp = new THREE.Group();
        invGrp.position.set(0, gc + 0.46, ax.z);
        const invBody = new THREE.Mesh(
          makeSculptedCasing(0.42 * scale, 0.11 * scale, 0.32 * scale, 0.025, 0.01),
          mats.darkMetal
        );
        invGrp.add(invBody);
        const invCap = new THREE.Mesh(
          makeSculptedCasing(0.34 * scale, 0.024 * scale, 0.24 * scale, 0.018, 0.005),
          mats.carbon
        );
        invCap.position.y = 0.06 * scale;
        invGrp.add(invCap);
        registerMicroNode(microNodes, parts.engine, invGrp, {
          id: `${ax.id}_inverter`,
          tier: 3,
          parentPartKey: 'engine',
          explodeOffset: [0, 0.56, ax.expZ * 1.15],
          title: '800V Silicon-Carbide (SiC) Pulse Inverter',
          parentSystem: 'Power Electronics',
          material: 'SiC MOSFET Modules / Pin-Fin Cold Plate',
          weightKg: 11,
          operatingSpec: '800V DC · 900A Phase Current · 20 kHz PWM',
          notes: 'Converts high-voltage DC battery bus into 3-phase AC drive current with sub-millisecond torque response.',
          markInternalOnly,
        });
      }

      // Multi-Module Prismatic Battery Array + Copper Busbars + Cooling Tubes + Orange HV Cables
      const packW = Math.min(W * 0.64, 1.32);
      const packL = WB * 0.66;
      const trayGrp = new THREE.Group();
      trayGrp.position.set(0, by, 0);
      const trayBase = new THREE.Mesh(
        makeSculptedCasing(packW, 0.045, packL, 0.05, 0.012),
        mats.darkMetal
      );
      trayBase.position.y = -0.04;
      trayGrp.add(trayBase);

      // 8 sculpted prismatic cell modules inside the skateboard tray
      const modCols = 2;
      const modRows = 4;
      const modW = (packW * 0.84) / modCols;
      const modL = (packL * 0.84) / modRows;
      const modGeo = makeSculptedCasing(modW * 0.88, 0.10, modL * 0.84, 0.018, 0.008);
      for (let rIdx = 0; rIdx < modRows; rIdx++) {
        for (let cIdx = 0; cIdx < modCols; cIdx++) {
          const mx = (cIdx === 0 ? -1 : 1) * (modW * 0.52);
          const mz = ((rIdx / (modRows - 1)) - 0.5) * (packL * 0.72);
          const cellMod = new THREE.Mesh(modGeo, mats.batteryPack);
          cellMod.position.set(mx, 0.03, mz);
          trayGrp.add(cellMod);
        }
      }
      registerMicroNode(microNodes, parts.battery, trayGrp, {
        id: 'ev_prismatic_cells',
        tier: 2,
        parentPartKey: 'battery',
        explodeOffset: [0, -0.42, 0],
        title: '800V Structural Prismatic Cell-to-Pack Array',
        parentSystem: 'High-Voltage Battery',
        material: 'NMC-811 Prismatic Cells / Extruded Aluminum Armor',
        weightKg: 495,
        operatingSpec: '105 kWh · 800V Nominal · 350 kW Fast Charge',
        notes: 'Eight modular prismatic cell blocks mounted inside an armored aluminum underfloor structural tray.',
        markInternalOnly,
      });

      // Tier-3 Copper Busbars & Liquid Cooling Plate Manifold
      const busGrp = new THREE.Group();
      busGrp.position.set(0, by + 0.10, 0);
      for (const sx of [-packW * 0.24, 0, packW * 0.24]) {
        const bar = new THREE.Mesh(
          makeSculptedCasing(0.032, 0.014, packL * 0.82, 0.005, 0.002),
          copperMat
        );
        bar.position.set(sx, 0, 0);
        busGrp.add(bar);
      }
      for (const sx of [-0.15, 0.15]) {
        busGrp.add(
          makeTube(
            [
              [sx, 0.02, packL * 0.44],
              [sx, 0.16, frontZ - 0.06],
            ],
            0.018,
            hvOrangeMat,
            10
          )
        );
        busGrp.add(
          makeTube(
            [
              [sx, 0.02, -packL * 0.44],
              [sx, 0.16, rearZ + 0.08],
            ],
            0.018,
            hvOrangeMat,
            10
          )
        );
      }
      registerMicroNode(microNodes, parts.battery, busGrp, {
        id: 'ev_copper_busbars',
        tier: 3,
        parentPartKey: 'battery',
        explodeOffset: [0, -0.18, 0.12],
        title: 'Copper High-Voltage Busbars & Shielded Conduits',
        parentSystem: 'HV Distribution & Thermal',
        material: 'Oxygen-Free C10100 Copper / Braided EMI Shielding',
        weightKg: 14,
        operatingSpec: '1,200A Continuous · 38°C Glycol Ribbon Cool',
        notes: 'Low-impedance copper busbars equalize cell module voltage and route 800V power to both SiC inverters.',
        markInternalOnly,
      });
    } else {
      // =====================================================================
      // SCULPTED INTERNAL COMBUSTION / HYBRID POWERTRAIN (ZERO RAW BOXES)
      // =====================================================================
      const isW16 = cylinderCount === 'W16';
      const isFlat6 = cylinderCount === 'Flat-6';
      const isV = cylinderCount === 'V12' || cylinderCount === 'V10' || cylinderCount === 'V8';
      const cylPerBank = isW16
        ? 4
        : cylinderCount === 'V12'
          ? 6
          : cylinderCount === 'V10'
            ? 5
            : cylinderCount === 'V8'
              ? 4
              : isFlat6
                ? 3
                : cylinderCount === 'Inline-6'
                  ? 6
                  : 4;
      const blkL = (0.44 + cylPerBank * 0.068) * scale;

      // 1) Ribbed Aluminum Crankcase + Finned Oil Pan
      const crankGrp = new THREE.Group();
      crankGrp.position.set(0, ey, ez);
      const crankcase = new THREE.Mesh(
        makeSculptedCasing(0.36 * scale, 0.24 * scale, blkL, 0.045 * scale, 0.014 * scale),
        mats.engineBlock
      );
      crankGrp.add(crankcase);

      const oilPan = new THREE.Mesh(
        makeSculptedCasing(0.32 * scale, 0.09 * scale, blkL * 0.90, 0.03 * scale, 0.01 * scale),
        mats.darkMetal
      );
      oilPan.position.y = -0.145 * scale;
      crankGrp.add(oilPan);

      // Crankshaft harmonic balancer & serpentine belt pulleys on front face
      const pulleyOffsets: Array<[number, number, number]> = [
        [0, -0.02 * scale, 0.072 * scale],
        [0.12 * scale, 0.07 * scale, 0.042 * scale],
        [-0.12 * scale, 0.07 * scale, 0.042 * scale],
      ];
      for (const [px, py, pr] of pulleyOffsets) {
        const pul = new THREE.Mesh(
          new THREE.CylinderGeometry(pr, pr, 0.036 * scale, 16),
          mats.alloy
        );
        pul.rotation.x = Math.PI / 2;
        pul.position.set(px, py, blkL * 0.52);
        crankGrp.add(pul);
      }
      const beltLoop = new THREE.Mesh(
        new THREE.TorusGeometry(0.11 * scale, 0.011 * scale, 6, 20),
        mats.rubber
      );
      beltLoop.position.set(0, 0.03 * scale, blkL * 0.525);
      beltLoop.scale.set(1.25, 0.85, 1);
      crankGrp.add(beltLoop);

      registerMicroNode(microNodes, parts.engine, crankGrp, {
        id: 'ice_crankcase_block',
        tier: 2,
        parentPartKey: 'engine',
        explodeOffset: [0, -0.06, 0.14],
        title: `${cylinderCount} Dry-Sump Crankcase & Accessory Drive`,
        parentSystem: 'Engine Short-Block',
        material: 'Gravity-Cast AlSi7Mg Alloy / Forged Billet Crank',
        weightKg: isW16 ? 115 : isV ? 88 : 64,
        operatingSpec: '5.5 Bar Dry-Sump · 8,800 RPM Balance',
        notes: 'Reinforced deep-skirt aluminum crankcase with finned dry-sump pan and front serpentine pulley drive.',
        markInternalOnly,
      });

      // 2) Sculpted Angled Cylinder Banks + Individual Cylinder Sleeves + Valve Covers + Velocity Stacks
      const banksConfig: Array<{
        id: string;
        side: number;
        xOff: number;
        yOff: number;
        rotZ: number;
        label: string;
      }> = isW16
        ? [
            { id: 'bank_left_inner', side: 1, xOff: 0.14, yOff: 0.17, rotZ: -0.24, label: 'Left Inner W16 Cylinder Bank' },
            { id: 'bank_left_outer', side: 1, xOff: 0.28, yOff: 0.11, rotZ: -0.62, label: 'Left Outer W16 Cylinder Bank' },
            { id: 'bank_right_inner', side: -1, xOff: -0.14, yOff: 0.17, rotZ: 0.24, label: 'Right Inner W16 Cylinder Bank' },
            { id: 'bank_right_outer', side: -1, xOff: -0.28, yOff: 0.11, rotZ: 0.62, label: 'Right Outer W16 Cylinder Bank' },
          ]
        : isFlat6
          ? [
              { id: 'bank_left', side: 1, xOff: 0.28, yOff: 0.02, rotZ: -Math.PI * 0.48, label: 'Left Horizontally-Opposed Boxer Bank' },
              { id: 'bank_right', side: -1, xOff: -0.28, yOff: 0.02, rotZ: Math.PI * 0.48, label: 'Right Horizontally-Opposed Boxer Bank' },
            ]
          : isV
            ? [
                { id: 'bank_left', side: 1, xOff: 0.20, yOff: 0.14, rotZ: -0.52, label: `Left ${cylinderCount} Cylinder Bank & Cam Tower` },
                { id: 'bank_right', side: -1, xOff: -0.20, yOff: 0.14, rotZ: 0.52, label: `Right ${cylinderCount} Cylinder Bank & Cam Tower` },
              ]
            : [{ id: 'bank_inline', side: 0, xOff: 0, yOff: 0.19, rotZ: 0, label: `${cylinderCount} DOHC Cylinder Head & Barrels` }];

      const stackPts = [
        new THREE.Vector2(0.014 * scale, 0),
        new THREE.Vector2(0.017 * scale, 0.036 * scale),
        new THREE.Vector2(0.029 * scale, 0.056 * scale),
      ];
      const stackGeo = new THREE.LatheGeometry(stackPts, 12);

      for (const b of banksConfig) {
        const bankGrp = new THREE.Group();
        bankGrp.position.set(b.xOff * scale, ey + b.yOff * scale, ez);
        bankGrp.rotation.z = b.rotZ;

        // Individual sculpted cylindrical sleeves inside the bank
        for (let c = 0; c < cylPerBank; c++) {
          const cz = ((c / Math.max(1, cylPerBank - 1)) - 0.5) * (blkL * 0.74);
          const sleeve = new THREE.Mesh(
            new THREE.CylinderGeometry(0.048 * scale, 0.046 * scale, 0.18 * scale, 14),
            mats.darkMetal
          );
          sleeve.position.set(0, 0, cz);
          bankGrp.add(sleeve);
        }

        // Sculpted cylinder head casting over sleeves
        const headCasting = new THREE.Mesh(
          makeSculptedCasing(0.15 * scale, 0.08 * scale, blkL * 0.90, 0.02 * scale, 0.009 * scale),
          mats.alloy
        );
        headCasting.position.y = 0.08 * scale;
        bankGrp.add(headCasting);

        registerMicroNode(microNodes, parts.engine, bankGrp, {
          id: `ice_${b.id}`,
          tier: 2,
          parentPartKey: 'engine',
          explodeOffset: [b.side * 0.42, 0.24, 0.08],
          title: b.label,
          parentSystem: 'Cylinder Assembly',
          material: 'Nikasil-Lined Aluminum / Titanium Con-Rods',
          weightKg: 26,
          operatingSpec: '11.8:1 CR · 4 Valves/Cyl · Direct Injection',
          notes: 'Individual high-flow combustion chambers with plasma-transferred wire arc bore coatings.',
          markInternalOnly,
        });

        // Tier-3 Painted Valve Cover + Machined Velocity Stacks (lift off cylinder bank!)
        const vcGrp = new THREE.Group();
        vcGrp.position.set(b.xOff * scale * 1.18, ey + (b.yOff + 0.13) * scale, ez);
        vcGrp.rotation.z = b.rotZ;

        const valveCover = new THREE.Mesh(
          makeSculptedCasing(0.14 * scale, 0.048 * scale, blkL * 0.88, 0.022 * scale, 0.008 * scale),
          mats.caliper
        );
        vcGrp.add(valveCover);

        // Velocity stack trumpets perched along intake port side
        for (let c = 0; c < cylPerBank; c++) {
          const cz = ((c / Math.max(1, cylPerBank - 1)) - 0.5) * (blkL * 0.72);
          const trumpet = new THREE.Mesh(stackGeo, mats.chrome);
          trumpet.position.set(-b.side * 0.04 * scale, 0.025 * scale, cz);
          vcGrp.add(trumpet);
        }

        registerMicroNode(microNodes, parts.engine, vcGrp, {
          id: `ice_${b.id}_valvecover`,
          tier: 3,
          parentPartKey: 'engine',
          explodeOffset: [b.side * 0.64, 0.52, 0.10],
          title: 'Cam Valve Cover & Individual Velocity Stacks',
          parentSystem: 'Valvetrain & Induction',
          material: 'Magnesium Crinkle-Coat / CNC Billet Trumpets',
          weightKg: 5,
          operatingSpec: 'Variable Cam Timing · 12.4 mm Lift',
          notes: 'Lightweight magnesium cam cover paired with bellmouth velocity stacks for resonant intake charging.',
          markInternalOnly,
        });
      }

      // 3) Sculpted Carbon-Fiber Intake Plenum (lifts vertically at Tier 2)
      const plenumGrp = new THREE.Group();
      plenumGrp.position.set(0, ey + (isFlat6 ? 0.25 : 0.34) * scale, ez);
      const plenumBody = new THREE.Mesh(
        makeSculptedCasing(0.32 * scale, 0.095 * scale, blkL * 0.82, 0.038 * scale, 0.014 * scale),
        mats.carbon
      );
      plenumGrp.add(plenumBody);
      for (const s of [-0.09, 0.09]) {
        const throttle = new THREE.Mesh(
          new THREE.CylinderGeometry(0.042 * scale, 0.048 * scale, 0.09 * scale, 14),
          mats.alloy
        );
        throttle.rotation.x = Math.PI / 2;
        throttle.position.set(s * scale, 0, blkL * 0.44);
        plenumGrp.add(throttle);
      }
      registerMicroNode(microNodes, parts.engine, plenumGrp, {
        id: 'ice_carbon_plenum',
        tier: 2,
        parentPartKey: 'engine',
        explodeOffset: [0, 0.66, 0.06],
        title: 'Autoclave Carbon-Fiber Intake Plenum',
        parentSystem: 'Induction System',
        material: 'Pre-Preg Twill Carbon / Dual 78mm Throttle Bodies',
        weightKg: 4,
        operatingSpec: '2.1 Bar Boost Rated · Equalized Runner Flow',
        notes: 'High-volume acoustic carbon airbox equalizes cylinder-to-cylinder mass airflow at peak RPM.',
        markInternalOnly,
      });

      // 4) Swept Tubular Inconel Exhaust Headers + Twin (or Quad) Snail-Shell Turbos
      for (const s of [-1, 1]) {
        const hdrGrp = new THREE.Group();
        const sideSign = s;
        // Multiple primary runners merging into collector
        const runnerCount = Math.min(4, cylPerBank);
        for (let rIdx = 0; rIdx < runnerCount; rIdx++) {
          const rz = ez + ((rIdx / Math.max(1, runnerCount - 1)) - 0.5) * (blkL * 0.68);
          hdrGrp.add(
            makeTube(
              [
                [sideSign * 0.28 * scale, ey + 0.08 * scale, rz],
                [sideSign * 0.40 * scale, ey + 0.02 * scale, rz - 0.08 * scale],
                [sideSign * 0.38 * scale, ey - 0.06 * scale, ez - blkL * 0.42],
              ],
              0.017 * scale,
              mats.chrome,
              10
            )
          );
        }
        // Main tailpipe sweeping rearward
        hdrGrp.add(
          makeTube(
            [
              [sideSign * 0.38 * scale, ey - 0.06 * scale, ez - blkL * 0.42],
              [sideSign * 0.30 * scale, ey - 0.14 * scale, ez - blkL * 0.85],
              [sideSign * 0.22 * scale, gc + 0.20, rearZ - 0.35],
            ],
            0.028 * scale,
            mats.chrome,
            14
          )
        );
        registerMicroNode(microNodes, parts.engine, hdrGrp, {
          id: `ice_headers_${s > 0 ? 'left' : 'right'}`,
          tier: 2,
          parentPartKey: 'engine',
          explodeOffset: [sideSign * 0.58, -0.18, -0.16],
          title: `${s > 0 ? 'Left' : 'Right'} Equal-Length Inconel Headers`,
          parentSystem: 'Exhaust Manifold',
          material: 'Inconel 625 Thin-Wall Tubing (0.9mm)',
          weightKg: 8,
          operatingSpec: '960°C Peak EGT · Scavenging 4-into-1 Collector',
          notes: 'Hydroformed equal-length primary tubes tune exhaust pressure pulses for maximum top-end scavenging.',
          markInternalOnly,
        });

        // Twin / Quad Snail-Shell Turbochargers (Tier 3!)
        const turboGrp = new THREE.Group();
        turboGrp.position.set(sideSign * 0.40 * scale, ey + 0.06 * scale, ez - blkL * 0.34);
        const mainTurbo = buildTurboSnail(scale * 1.05, mats);
        turboGrp.add(mainTurbo);
        if (isW16) {
          const secondTurbo = buildTurboSnail(scale * 0.92, mats);
          secondTurbo.position.set(0, 0.04 * scale, blkL * 0.52);
          turboGrp.add(secondTurbo);
        }
        registerMicroNode(microNodes, parts.engine, turboGrp, {
          id: `ice_turbo_${s > 0 ? 'left' : 'right'}`,
          tier: 3,
          parentPartKey: 'engine',
          explodeOffset: [sideSign * 0.78, 0.20, -0.26],
          title: isW16
            ? `${s > 0 ? 'Left' : 'Right'} Twin-Stage Ball-Bearing Turbos`
            : `${s > 0 ? 'Left' : 'Right'} Twin-Scroll Snail Turbocharger`,
          parentSystem: 'Forced Induction',
          material: 'Billet Titanium Compressor / Ceramic Ball Bearings',
          weightKg: isW16 ? 14 : 7,
          operatingSpec: '145,000 RPM Shaft · 1.85 Bar Peak Boost',
          notes: 'Low-inertia variable-geometry turbocharger with machined bellmouth inlet and titanium wastegate.',
          markInternalOnly,
        });
      }

      // 5) Finned Dual-Clutch Transmission + Carbon Driveshaft
      const transGrp = new THREE.Group();
      const transZ = enginePosition === 'front-longitudinal' ? ez - blkL * 0.68 : ez - blkL * 0.64;
      transGrp.position.set(0, ey - 0.06 * scale, transZ);
      const bellPts = [
        new THREE.Vector2(0.16 * scale, 0),
        new THREE.Vector2(0.15 * scale, 0.14 * scale),
        new THREE.Vector2(0.11 * scale, 0.36 * scale),
        new THREE.Vector2(0.08 * scale, 0.48 * scale),
      ];
      const gearCase = new THREE.Mesh(new THREE.LatheGeometry(bellPts, 16), mats.alloy);
      gearCase.rotation.x = -Math.PI / 2;
      gearCase.position.z = 0.22 * scale;
      transGrp.add(gearCase);
      for (let f = 0; f < 5; f++) {
        const rib = new THREE.Mesh(
          new THREE.TorusGeometry((0.14 - f * 0.011) * scale, 0.008 * scale, 6, 16),
          mats.darkMetal
        );
        rib.position.z = (0.12 - f * 0.07) * scale;
        transGrp.add(rib);
      }
      registerMicroNode(microNodes, parts.engine, transGrp, {
        id: 'ice_dct_gearbox',
        tier: 2,
        parentPartKey: 'engine',
        explodeOffset: [0, -0.22, -0.58],
        title: '7/8-Speed Dual-Clutch Transaxle (DCT)',
        parentSystem: 'Transmission',
        material: 'Magnesium Die-Cast Case / Helical Billet Gears',
        weightKg: 76,
        operatingSpec: '35 ms Shift Time · E-Diff Torque Vectoring',
        notes: 'Finned magnesium gearcase housing wet dual-clutch packs and active electronic limited-slip differential.',
        markInternalOnly,
      });

      // 6) Sculpted Kevlar Fuel Cell / Hybrid Pack
      const fuelGrp = new THREE.Group();
      fuelGrp.position.set(0, by, bz);
      const tankW = Math.min(W * 0.44, 0.82);
      const fuelBody = new THREE.Mesh(
        makeSculptedCasing(tankW, 0.19 * scale, 0.52 * scale, 0.045, 0.016),
        mats.batteryPack
      );
      fuelGrp.add(fuelBody);
      if (spec.engineType === 'hybrid') {
        const hvTop = new THREE.Mesh(
          makeSculptedCasing(tankW * 0.72, 0.09 * scale, 0.42 * scale, 0.025, 0.01),
          hvOrangeMat
        );
        hvTop.position.y = 0.14 * scale;
        fuelGrp.add(hvTop);
      }
      registerMicroNode(microNodes, parts.battery, fuelGrp, {
        id: 'ice_fuel_cell',
        tier: 2,
        parentPartKey: 'battery',
        explodeOffset: [0, -0.34, -0.36],
        title: spec.engineType === 'hybrid' ? 'FIA Fuel Cell & Hybrid Boost Pack' : 'FIA Kevlar Safety Fuel Cell',
        parentSystem: 'Fuel & Energy Storage',
        material: 'Kevlar-Reinforced Bladder / Aluminum Surge Pot',
        weightKg: spec.engineType === 'hybrid' ? 58 : 24,
        operatingSpec: spec.engineType === 'hybrid' ? '75 L + 7.5 kWh 400V Boost' : '78 L Baffled · Twin High-Flow Pumps',
        notes: 'Anti-slosh baffled safety cell positioned ahead of rear axle for stable weight balance.',
        markInternalOnly,
      });
    }
  }

  // =========================================================================
  // 2. COOLING RADIATOR / INTERCOOLER, CABIN BUCKETS & ACTIVE AERO ACTUATORS
  // =========================================================================
  if (injectCabinAndCooling && !isMoto) {
    // Front Aluminum Radiator + Dual Electric Fans + Silicone Coolant Hoses
    const radGrp = new THREE.Group();
    radGrp.position.set(0, gc + 0.28, frontZ + 0.28);
    const radW = Math.min(W * 0.52, 0.88);
    const radCore = new THREE.Mesh(makeSculptedCasing(radW, 0.30 * scale, 0.055, 0.015, 0.008), mats.alloy);
    radGrp.add(radCore);
    // End tanks
    for (const s of [-1, 1]) {
      const endTank = new THREE.Mesh(
        new THREE.CylinderGeometry(0.036, 0.036, 0.31 * scale, 12),
        mats.darkMetal
      );
      endTank.position.x = s * (radW * 0.52);
      radGrp.add(endTank);
      // Shrouded cooling fan rings
      const fanRing = new THREE.Mesh(new THREE.TorusGeometry(0.11 * scale, 0.012, 8, 18), mats.carbon);
      fanRing.position.set(s * radW * 0.24, 0, -0.04);
      radGrp.add(fanRing);
      const fanHub = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.03, 12), mats.darkMetal);
      fanHub.rotation.x = Math.PI / 2;
      fanHub.position.set(s * radW * 0.24, 0, -0.04);
      radGrp.add(fanHub);
    }
    registerMicroNode(microNodes, parts.battery, radGrp, {
      id: 'cooling_radiator_fans',
      tier: 2,
      parentPartKey: 'battery',
      explodeOffset: [0, 0.14, 0.68],
      title: 'Dual-Core Aluminum Radiator & Shrouded Fans',
      parentSystem: 'Thermal Management',
      material: 'Brazed 6061 Aluminum Fin Core / Brushless Twin Fans',
      weightKg: 11,
      operatingSpec: '1.6 Bar Pressure · 92°C Thermostat · 2,400 CFM',
      notes: 'Angled high-efficiency crossflow core with dual brushless fans and low-drag ducting.',
      markInternalOnly,
    });

    // Tier-3 Silicone Intercooler / Coolant Piping
    const pipeGrp = new THREE.Group();
    for (const s of [-1, 1]) {
      pipeGrp.add(
        makeTube(
          [
            [s * radW * 0.45, gc + 0.36, frontZ + 0.24],
            [s * radW * 0.42, gc + 0.32, frontZ - 0.18],
            [s * 0.26, gc + 0.34, frontZ - 0.42],
          ],
          0.022,
          siliconeBlueMat,
          10
        )
      );
    }
    registerMicroNode(microNodes, parts.battery, pipeGrp, {
      id: 'cooling_silicone_hoses',
      tier: 3,
      parentPartKey: 'battery',
      explodeOffset: [0, 0.38, 0.84],
      title: '5-Ply Silicone Intercooler & Coolant Piping',
      parentSystem: 'Thermal Plumbing',
      material: 'Aramid-Reinforced Silicone / Mandrel-Bent Alloy',
      weightKg: 4,
      operatingSpec: '4.5 Bar Burst Rating · -40°C to 180°C',
      notes: 'High-flow charge-air and glycol coolant conduits linking front heat exchangers to engine/inverters.',
      markInternalOnly,
    });

    // Sculpted Carbon Racing Bucket Seats + Steering Column & Paddle Wheel
    const cabinGrp = new THREE.Group();
    const seatSpread = Math.min(W * 0.22, 0.38);
    const seatY = gc + 0.24;
    for (const s of [-1, 1]) {
      const seat = new THREE.Group();
      seat.position.set(s * seatSpread, seatY, -0.08);
      const cushion = new THREE.Mesh(makeSculptedCasing(0.36, 0.08, 0.42, 0.035, 0.015), mats.interior);
      seat.add(cushion);
      const backrest = new THREE.Mesh(makeSculptedCasing(0.35, 0.56, 0.08, 0.04, 0.016), mats.carbon);
      backrest.position.set(0, 0.28, -0.19);
      backrest.rotation.x = -0.22;
      seat.add(backrest);
      const headrest = new THREE.Mesh(makeSculptedCasing(0.20, 0.16, 0.07, 0.03, 0.012), mats.interior);
      headrest.position.set(0, 0.60, -0.25);
      headrest.rotation.x = -0.15;
      seat.add(headrest);
      cabinGrp.add(seat);
    }
    // Steering column + flat-bottom wheel
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.42, 10), mats.darkMetal);
    col.rotation.x = Math.PI / 2 - 0.34;
    col.position.set(seatSpread, seatY + 0.40, 0.44);
    cabinGrp.add(col);
    const wheelRim = new THREE.Mesh(new THREE.TorusGeometry(0.145, 0.018, 10, 22), mats.carbon);
    wheelRim.position.set(seatSpread, seatY + 0.46, 0.26);
    wheelRim.rotation.x = -0.34;
    cabinGrp.add(wheelRim);

    registerMicroNode(microNodes, parts.cabin, cabinGrp, {
      id: 'cabin_carbon_buckets',
      tier: 2,
      parentPartKey: 'cabin',
      explodeOffset: [0, 0.54, 0.08],
      title: 'Carbon Monocoque Buckets & Paddle-Shift Column',
      parentSystem: 'Driver Cockpit',
      material: 'Autoclave Carbon Shell / Alcantara Bolsters',
      weightKg: 19,
      operatingSpec: 'FIA 8862-2009 Rated · Carbon Shift Paddles',
      notes: 'Lightweight bolstered racing shells paired with collapsible steering column and motorsport rim.',
      markInternalOnly,
    });

    // Active Rear Aero Hydraulic Actuator Struts (when car has aero wing)
    if (spec.aeroWing !== 'none') {
      const aeroActGrp = new THREE.Group();
      aeroActGrp.position.set(0, gc + 0.62, rearZ - 0.38);
      for (const s of [-0.28, 0.28]) {
        const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.28, 10), mats.darkMetal);
        cyl.position.set(s, 0, 0);
        aeroActGrp.add(cyl);
        const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.22, 10), mats.chrome);
        rod.position.set(s, 0.18, 0);
        aeroActGrp.add(rod);
      }
      registerMicroNode(microNodes, parts.aero, aeroActGrp, {
        id: 'aero_hydraulic_actuators',
        tier: 3,
        parentPartKey: 'aero',
        explodeOffset: [0, 0.46, -0.68],
        title: 'Active DRS / Airbrake Hydraulic Actuators',
        parentSystem: 'Active Aerodynamics',
        material: 'Hard-Chrome Titanium Rods / Billet Pistons',
        weightKg: 4,
        operatingSpec: '120 Bar Hydraulic · 0.18s Deployment · 650 kg Load',
        notes: 'High-speed dual hydraulic struts tilt the rear airfoil for DRS drag reduction and airbrake stability.',
        markInternalOnly,
      });
    }
  }

  // =========================================================================
  // 3. NESTED WHEEL, BRAKE & SUSPENSION ASSEMBLIES (4-CORNER OR 2-CORNER)
  // =========================================================================
  if (injectWheels || injectSuspension) {
    const track = isMoto ? 0 : Math.max(0.55, W * 0.42);
    const corners: Array<{
      cid: string;
      label: string;
      x: number;
      z: number;
      side: number;
      front: boolean;
    }> = isMoto
      ? [
          { cid: 'front', label: 'Front', x: 0, z: frontZ, side: 1, front: true },
          { cid: 'rear', label: 'Rear', x: 0, z: rearZ, side: -1, front: false },
        ]
      : [
          { cid: 'fl', label: 'Front-Left', x: track, z: frontZ, side: 1, front: true },
          { cid: 'fr', label: 'Front-Right', x: -track, z: frontZ, side: -1, front: true },
          { cid: 'rl', label: 'Rear-Left', x: track, z: rearZ, side: 1, front: false },
          { cid: 'rr', label: 'Rear-Right', x: -track, z: rearZ, side: -1, front: false },
        ];

    const tireGeo = makeProfiledTireGeometry(r, ww, isMoto);
    const rimR = r * (isMoto ? 0.70 : 0.66);
    const rotorR = rimR * 0.78;
    const rotorGeo = makeDrilledRotorGeometry(rotorR, 0.026);
    const caliperGeo = makeCaliperGeometry(rotorR, 0.068);

    for (const c of corners) {
      const latSign = isMoto ? (c.front ? 1 : -1) : c.side;

      if (injectWheels) {
        // A) Profiled Tire (LatheGeometry) — explodes furthest laterally
        const tireGrp = new THREE.Group();
        tireGrp.position.set(c.x, r, c.z);
        tireGrp.add(new THREE.Mesh(tireGeo, mats.rubber));
        registerMicroNode(microNodes, parts.wheels, tireGrp, {
          id: `wheel_tire_${c.cid}`,
          tier: 2,
          parentPartKey: 'wheels',
          explodeOffset: [latSign * (isMoto ? 0.56 : 0.88), 0, c.front ? 0.14 : -0.14],
          title: `${c.label} Ultra-High-Performance Tire`,
          parentSystem: 'Rolling Contact Patch',
          material: 'Dual-Compound Silica Rubber / Kevlar Belt Carcass',
          weightKg: isMoto ? 5 : 11,
          operatingSpec: '2.2 Bar Cold · 88°C Optimal Tread Temp',
          notes: 'Asymmetric tread compound engineered for peak lateral grip and rapid water evacuation.',
          markInternalOnly,
        });

        // B) Multi-Spoke Forged Rim — explodes mid-outward
        const rimGrp = new THREE.Group();
        rimGrp.position.set(c.x, r, c.z);
        const barrel = new THREE.Mesh(
          new THREE.CylinderGeometry(rimR, rimR, ww * 0.76, 22, 1, true),
          mats.darkMetal
        );
        barrel.rotation.z = Math.PI / 2;
        rimGrp.add(barrel);
        const lip = new THREE.Mesh(new THREE.TorusGeometry(rimR * 0.96, 0.017, 8, 26), mats.alloy);
        lip.rotation.y = Math.PI / 2;
        lip.position.x = isMoto ? 0 : c.side * ww * 0.34;
        rimGrp.add(lip);
        // 5 Y-spokes (10 tapered cylindrical struts — zero boxes!)
        const spokeGeo = new THREE.CylinderGeometry(0.012, 0.018, rimR * 0.84, 8);
        for (let i = 0; i < 5; i++) {
          const baseAng = (i / 5) * Math.PI * 2;
          for (const spread of [-0.14, 0.14]) {
            const ang = baseAng + spread;
            const sp = new THREE.Mesh(spokeGeo, mats.alloy);
            sp.position.set(
              isMoto ? 0 : c.side * ww * 0.24,
              Math.cos(ang) * rimR * 0.44,
              Math.sin(ang) * rimR * 0.44
            );
            sp.rotation.x = ang;
            rimGrp.add(sp);
          }
        }
        const centerLock = new THREE.Mesh(
          new THREE.CylinderGeometry(rimR * 0.18, rimR * 0.21, 0.06, 6),
          mats.caliper
        );
        centerLock.rotation.z = Math.PI / 2;
        centerLock.position.x = isMoto ? 0 : c.side * ww * 0.30;
        rimGrp.add(centerLock);
        registerMicroNode(microNodes, parts.wheels, rimGrp, {
          id: `wheel_rim_${c.cid}`,
          tier: 2,
          parentPartKey: 'wheels',
          explodeOffset: [latSign * (isMoto ? 0.34 : 0.56), 0, c.front ? 0.10 : -0.10],
          title: `${c.label} Forged Y-Spoke Alloy Rim`,
          parentSystem: 'Wheel & Hub',
          material: '6061-T6 Forged Monobloc Aluminum / Center-Lock Nut',
          weightKg: isMoto ? 4 : 9,
          operatingSpec: '600 Nm Center-Lock · 10,000-Ton Forged',
          notes: 'Split Y-spoke machined architecture minimizes unsprung rotational inertia while venting brake heat.',
          markInternalOnly,
        });

        // C) Cross-Drilled Ventilated Brake Rotor
        const rotorGrp = new THREE.Group();
        rotorGrp.position.set(c.x - (isMoto ? 0 : c.side * ww * 0.10), r, c.z);
        rotorGrp.add(new THREE.Mesh(rotorGeo, mats.chrome));
        const hat = new THREE.Mesh(
          new THREE.CylinderGeometry(rotorR * 0.46, rotorR * 0.48, 0.055, 16),
          mats.darkMetal
        );
        hat.rotation.z = Math.PI / 2;
        rotorGrp.add(hat);
        registerMicroNode(microNodes, parts.wheels, rotorGrp, {
          id: `brake_rotor_${c.cid}`,
          tier: 2,
          parentPartKey: 'wheels',
          explodeOffset: [latSign * (isMoto ? 0.18 : 0.30), 0, c.front ? 0.05 : -0.05],
          title: `${c.label} Cross-Drilled Carbon-Ceramic Rotor`,
          parentSystem: 'Braking System',
          material: 'Carbon-Silicon-Carbide (C/SiC) / Billet Alloy Hat',
          weightKg: isMoto ? 2 : 6,
          operatingSpec: '410mm Diameter · 900°C Zero-Fade Rating',
          notes: 'Floating two-piece cross-drilled disc dissipates repeated 300-to-0 km/h braking energy without warp.',
          markInternalOnly,
        });

        // D) 6-Piston Monobloc Caliper
        const calGrp = new THREE.Group();
        calGrp.position.set(c.x - (isMoto ? 0 : c.side * ww * 0.09), r, c.z);
        const calMesh = new THREE.Mesh(caliperGeo, mats.caliper);
        calMesh.rotation.x = c.front ? -0.45 : 0.45;
        calGrp.add(calMesh);
        registerMicroNode(microNodes, parts.wheels, calGrp, {
          id: `brake_caliper_${c.cid}`,
          tier: 2,
          parentPartKey: 'wheels',
          explodeOffset: [latSign * (isMoto ? 0.24 : 0.36), 0.24, c.front ? 0.16 : -0.16],
          title: `${c.label} 6-Piston Monobloc Brake Caliper`,
          parentSystem: 'Braking System',
          material: 'CNC Billet Aluminum Monobloc / Titanium Pistons',
          weightKg: 3,
          operatingSpec: '140 Bar Line Pressure · 6 Opposed Pistons',
          notes: 'One-piece forged caliper eliminates bridge flex for crisp pedal modulation under threshold braking.',
          markInternalOnly,
        });

        // E) Tier-3 Ceramic Brake Pads (separate cleanly from caliper at close zoom!)
        const padGrp = new THREE.Group();
        padGrp.position.set(c.x - (isMoto ? 0 : c.side * ww * 0.09), r + rotorR * 0.12, c.z - (c.front ? rotorR * 0.72 : -rotorR * 0.72));
        for (const px of [-0.024, 0.024]) {
          const pad = new THREE.Mesh(makeSculptedCasing(0.014, rotorR * 0.34, rotorR * 0.26, 0.004, 0.002), copperMat);
          pad.position.x = px;
          padGrp.add(pad);
        }
        registerMicroNode(microNodes, parts.wheels, padGrp, {
          id: `brake_pads_${c.cid}`,
          tier: 3,
          parentPartKey: 'wheels',
          explodeOffset: [latSign * (isMoto ? 0.36 : 0.50), 0.40, c.front ? 0.24 : -0.24],
          title: `${c.label} Sintered Ceramic Friction Pads`,
          parentSystem: 'Brake Hardware',
          material: 'Carbon-Ceramic Friction Compound / Copper Backplate',
          weightKg: 1,
          operatingSpec: '0.58 μ Friction Coeff · 820°C Peak Bite',
          notes: 'High-bite endurance pad pair engineered with thermal barrier shims to protect brake fluid from boiling.',
          markInternalOnly,
        });
      }

      if (injectSuspension) {
        // F) Upper & Lower Tubular Wishbones + Upright Knuckle (or Moto Fork/Swingarm)
        const suspGrp = new THREE.Group();
        if (isMoto) {
          if (c.front) {
            for (const fx of [-0.09, 0.09]) {
              suspGrp.add(
                makeTube(
                  [
                    [fx, r, frontZ],
                    [fx, spec.dims.height * 0.76, frontZ - 0.26],
                  ],
                  0.022,
                  mats.goldFork,
                  10
                )
              );
            }
          } else {
            for (const sx of [-0.11, 0.11]) {
              suspGrp.add(
                makeTube(
                  [
                    [sx, r, rearZ],
                    [sx * 0.9, r + 0.08, -0.06],
                  ],
                  0.024,
                  mats.alloy,
                  10
                )
              );
            }
          }
          registerMicroNode(microNodes, parts.suspension, suspGrp, {
            id: `moto_susp_${c.cid}`,
            tier: 2,
            parentPartKey: 'suspension',
            explodeOffset: [0, 0.16, c.front ? 0.42 : -0.38],
            title: c.front ? '43mm Öhlins Inverted USD Front Forks' : 'CNC Cast Aluminum Rear Swingarm',
            parentSystem: 'Chassis Articulation',
            material: c.front ? 'TiN-Coated 7075 Fork Tubes' : 'Hollow-Cast 6061 Aluminum',
            weightKg: c.front ? 8 : 7,
            operatingSpec: '120mm Stroke · Pressurized NIX30 Cartridge',
            notes: 'High-rigidity suspension linkage maximizes front-end feel at 60-degree lean angles.',
            markInternalOnly,
          });
        } else {
          const innerX = c.side * track * 0.42;
          const outerX = c.x - c.side * (ww * 0.42);
          for (const dy of [-0.07, 0.09]) {
            suspGrp.add(
              makeTube(
                [
                  [innerX, r + dy, c.z + 0.16],
                  [outerX, r + dy * 0.65, c.z],
                  [innerX, r + dy, c.z - 0.16],
                ],
                0.019,
                mats.alloy,
                8
              )
            );
          }
          // Upright Hub & Steering Knuckle
          const knuckle = new THREE.Mesh(
            makeSculptedCasing(0.06, 0.22, 0.14, 0.02, 0.008),
            mats.darkMetal
          );
          knuckle.position.set(outerX, r, c.z);
          suspGrp.add(knuckle);

          registerMicroNode(microNodes, parts.suspension, suspGrp, {
            id: `susp_wishbones_${c.cid}`,
            tier: 2,
            parentPartKey: 'suspension',
            explodeOffset: [c.side * 0.24, -0.06, c.front ? 0.12 : -0.12],
            title: `${c.label} Double-Wishbones & Billet Knuckle`,
            parentSystem: 'Suspension Kinematics',
            material: 'Forged 7075-T6 Aluminum / Spherical Uniballs',
            weightKg: 7,
            operatingSpec: '-2.1° Static Camber · Zero-Compliance Bushings',
            notes: 'Unequal-length double wishbone arms maintain tire contact patch geometry through full bump travel.',
            markInternalOnly,
          });

          // G) Tier-3 Helical Coilover Spring + Telescoping Damper
          const coilGrp = new THREE.Group();
          const coilH = spec.category === 'suv_truck' ? 0.40 : 0.28;
          const coilX = THREE.MathUtils.lerp(innerX, outerX, 0.58);
          const coilY = r + coilH * 0.56;
          coilGrp.position.set(coilX, coilY, c.z);
          coilGrp.rotation.z = c.side * 0.22;

          const damper = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, coilH, 10), mats.chrome);
          coilGrp.add(damper);
          const spring = new THREE.Mesh(makeHelixGeometry(0.044, coilH * 0.78, 6, 0.0095), mats.spring);
          coilGrp.add(spring);
          const topHat = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.048, 0.026, 12), mats.alloy);
          topHat.position.y = coilH * 0.44;
          coilGrp.add(topHat);

          registerMicroNode(microNodes, parts.suspension, coilGrp, {
            id: `susp_coilover_${c.cid}`,
            tier: 3,
            parentPartKey: 'suspension',
            explodeOffset: [c.side * 0.34, 0.36, c.front ? 0.14 : -0.14],
            title: `${c.label} Magnetorheological Coilover Damper`,
            parentSystem: 'Active Damping',
            material: 'Chrome-Silicon Spring / Billet Monotube Reservoir',
            weightKg: 4,
            operatingSpec: '1,000 Hz Damping Valve · 115 N/mm Rate',
            notes: 'Continuously variable electro-magnetic fluid damper adapts compression and rebound every millisecond.',
            markInternalOnly,
          });
        }
      }
    }

    // Add Carbon Driveshaft & Front/Rear Axles when `parts.axles` is empty
    if (!isMoto && parts.axles.children.length === 0) {
      const drivelineGrp = new THREE.Group();
      for (const zPos of [frontZ, rearZ]) {
        const halfShaft = new THREE.Mesh(
          new THREE.CylinderGeometry(0.026, 0.026, track * 1.66, 12),
          mats.darkMetal
        );
        halfShaft.rotation.z = Math.PI / 2;
        halfShaft.position.set(0, r, zPos);
        drivelineGrp.add(halfShaft);

        const diff = new THREE.Mesh(new THREE.SphereGeometry(0.095, 14, 12), mats.alloy);
        diff.position.set(0, r, zPos);
        drivelineGrp.add(diff);
      }
      const shaft = new THREE.Mesh(
        new THREE.CylinderGeometry(0.034, 0.034, Math.abs(frontZ - rearZ) * 0.88, 12),
        mats.carbon
      );
      shaft.rotation.x = Math.PI / 2;
      shaft.position.set(0, Math.max(r * 0.82, gc + 0.14), 0);
      drivelineGrp.add(shaft);

      registerMicroNode(microNodes, parts.axles, drivelineGrp, {
        id: 'driveline_carbon_shaft',
        tier: 2,
        parentPartKey: 'axles',
        explodeOffset: [0, -0.34, 0],
        title: 'Filament-Wound Carbon Driveshaft & E-Diffs',
        parentSystem: 'Drivetrain',
        material: 'Filament-Wound Carbon Tube / Forged CV Half-Shafts',
        weightKg: 18,
        operatingSpec: '1,400 Nm Torque Limit · Active Torque Split',
        notes: 'Ultra-low inertia carbon propshaft links transmission output to active electronic differentials.',
        markInternalOnly,
      });
    }
  }

  return microNodes;
}
