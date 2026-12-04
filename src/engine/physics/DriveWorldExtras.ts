import * as THREE from 'three';
import type { DriveWeatherId, MinimapBlip, SpeedTrapFlash } from '../../types/vehicle';

export interface TrafficAgent {
  mesh: THREE.Group;
  theta: number;
  laneOffset: number; // +4.4 outer lane, -4.4 inner lane
  speedMs: number;
  dir: 1 | -1;
  x: number;
  y: number;
  z: number;
  heading: number;
  radius: number;
  hornCooldown: number;
}

export interface SpeedTrapGate {
  name: string;
  x: number;
  z: number;
  yaw: number;
  cooldown: number;
  group: THREE.Group;
}

export interface DriftZoneDef {
  name: string;
  x: number;
  z: number;
  radius: number;
  group: THREE.Group;
}

export interface KnockableProp {
  mesh: THREE.Mesh;
  kind: 'cone' | 'sign' | 'hay' | 'fence';
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  vrx: number;
  vry: number;
  vrz: number;
  knocked: boolean;
  restX: number;
  restZ: number;
  restYaw: number;
  radius: number;
}

export interface WorldExtrasUpdateResult {
  trafficCollision: { nx: number; nz: number; impactSpeed: number } | null;
  passedCloseToTraffic: boolean;
  triggeredSpeedTrap: SpeedTrapFlash | null;
  inDriftZone: boolean;
  newlyKnockedProps: number;
}

const RAIN_COUNT = 3200;

/**
 * Self-contained Living World & Dynamic Weather Engine for Drive Mode:
 * - 3,200 GPU-instanced angled rain streaks following the camera in Rainstorm mode
 * - 14 multi-part LOD AI Traffic cars cruising highway lanes with headlights/taillights & horn triggers
 * - 4 glowing holographic Speed Trap Gates recording peak KM/H & personal records
 * - 4 glowing Drift Score Zones along sweeping corners
 * - 56 physically knockable roadside cones, signs, hay bales & wooden fences with 3D ballistic spin
 */
export class DriveWorldExtras {
  public readonly group = new THREE.Group();
  public readonly traffic: TrafficAgent[] = [];
  public readonly speedTraps: SpeedTrapGate[] = [];
  public readonly driftZones: DriftZoneDef[] = [];
  public readonly knockables: KnockableProp[] = [];

  private readonly rainMesh: THREE.InstancedMesh;
  private readonly rainBaseOffsets: Float32Array;
  private readonly rainSpeeds: Float32Array;
  private readonly rainDummy = new THREE.Object3D();
  private weather: DriveWeatherId = 'clear_noon';
  private bestSpeedTrapKmh = 0;
  private totalKnocked = 0;

  private readonly disposables: Array<{ dispose: () => void }> = [];
  private readonly getLoopRadius: (theta: number) => number;
  private readonly getTerrainY: (x: number, z: number) => number;

  constructor(
    getLoopRadius: (theta: number) => number,
    getTerrainY: (x: number, z: number) => number
  ) {
    this.group.name = 'drive_world_extras';
    this.getLoopRadius = getLoopRadius;
    this.getTerrainY = getTerrainY;

    // =========================================================================
    // 1. 3,200 GPU-INSTANCED ANGLED RAIN STREAKS
    // =========================================================================
    const rainGeo = new THREE.BoxGeometry(0.025, 1.35, 0.025);
    const rainMat = new THREE.MeshBasicMaterial({
      color: 0xcbe8ff,
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
    });
    this.rainMesh = new THREE.InstancedMesh(rainGeo, rainMat, RAIN_COUNT);
    this.rainMesh.frustumCulled = false;
    this.rainMesh.visible = false;
    this.rainBaseOffsets = new Float32Array(RAIN_COUNT * 3);
    this.rainSpeeds = new Float32Array(RAIN_COUNT);

    for (let i = 0; i < RAIN_COUNT; i++) {
      this.rainBaseOffsets[i * 3] = (Math.random() - 0.5) * 78;
      this.rainBaseOffsets[i * 3 + 1] = Math.random() * 34;
      this.rainBaseOffsets[i * 3 + 2] = (Math.random() - 0.5) * 78;
      this.rainSpeeds[i] = 28 + Math.random() * 14;
    }
    this.group.add(this.rainMesh);
    this.disposables.push(rainGeo, rainMat);

    // =========================================================================
    // 2. 14 AMBIENT AI TRAFFIC CARS (MULTI-PART COMPOSITE MESHES + LIGHTS)
    // =========================================================================
    const trafficBodyGeo = new THREE.BoxGeometry(1.92, 0.68, 4.35);
    const trafficCabinGeo = new THREE.BoxGeometry(1.56, 0.54, 2.15);
    const trafficWheelGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.24, 12);
    trafficWheelGeo.rotateZ(Math.PI / 2);
    const trafficLampGeo = new THREE.BoxGeometry(0.42, 0.16, 0.08);
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.12,
      metalness: 0.82,
    });
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x181b20, roughness: 0.85 });
    const headMat = new THREE.MeshStandardMaterial({
      color: 0xf0f9ff,
      emissive: 0xe0f2fe,
      emissiveIntensity: 2.2,
    });
    const tailMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xdc2626,
      emissiveIntensity: 2.0,
    });
    this.disposables.push(
      trafficBodyGeo,
      trafficCabinGeo,
      trafficWheelGeo,
      trafficLampGeo,
      glassMat,
      wheelMat,
      headMat,
      tailMat
    );

    const palette = [
      0xe2e8f0, 0x334155, 0x1d4ed8, 0xb91c1c, 0x0f766e, 0xd97706, 0x475569, 0x0ea5e9,
    ];
    const bodyMats = palette.map((hex) => {
      const m = new THREE.MeshStandardMaterial({ color: hex, roughness: 0.26, metalness: 0.62 });
      this.disposables.push(m);
      return m;
    });

    const TRAFFIC_COUNT = 14;
    for (let i = 0; i < TRAFFIC_COUNT; i++) {
      const car = new THREE.Group();
      const bMat = bodyMats[i % bodyMats.length];
      const isSuv = i % 3 === 0;

      const body = new THREE.Mesh(trafficBodyGeo, bMat);
      body.position.y = isSuv ? 0.72 : 0.58;
      body.scale.set(1, isSuv ? 1.24 : 1.0, 1);
      body.castShadow = true;
      body.receiveShadow = true;
      car.add(body);

      const cabin = new THREE.Mesh(trafficCabinGeo, glassMat);
      cabin.position.set(0, isSuv ? 1.32 : 1.08, -0.18);
      cabin.scale.set(1, isSuv ? 1.15 : 0.94, isSuv ? 1.22 : 1.0);
      car.add(cabin);

      for (const [wx, wz] of [
        [-0.92, 1.35],
        [0.92, 1.35],
        [-0.92, -1.35],
        [0.92, -1.35],
      ]) {
        const w = new THREE.Mesh(trafficWheelGeo, wheelMat);
        w.position.set(wx, 0.34, wz);
        car.add(w);
      }

      for (const sx of [-0.66, 0.66]) {
        const hl = new THREE.Mesh(trafficLampGeo, headMat);
        hl.position.set(sx, isSuv ? 0.76 : 0.62, 2.18);
        car.add(hl);
        const tl = new THREE.Mesh(trafficLampGeo, tailMat);
        tl.position.set(sx, isSuv ? 0.78 : 0.64, -2.18);
        car.add(tl);
      }

      const dir: 1 | -1 = i % 2 === 0 ? 1 : -1;
      const theta = (i / TRAFFIC_COUNT) * Math.PI * 2 + 0.18;
      const laneOffset = dir > 0 ? 4.3 : -4.3;
      const speedMs = 15 + (i % 5) * 3.4; // ~55 to 105 km/h cruising

      this.group.add(car);
      this.traffic.push({
        mesh: car,
        theta,
        laneOffset,
        speedMs,
        dir,
        x: 0,
        y: 0,
        z: 0,
        heading: 0,
        radius: 1.95,
        hornCooldown: 0,
      });
    }

    // =========================================================================
    // 3. 4 HOLOGRAPHIC SPEED TRAP GATES
    // =========================================================================
    const trapPillarGeo = new THREE.CylinderGeometry(0.18, 0.24, 6.2, 10);
    const trapBeamGeo = new THREE.BoxGeometry(20.4, 0.38, 0.38);
    const trapLaserGeo = new THREE.PlaneGeometry(19.6, 5.4);
    const trapFrameMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      metalness: 0.75,
      roughness: 0.25,
    });
    const trapHoloMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.22,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const trapGlowMat = new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      emissive: 0x22d3ee,
      emissiveIntensity: 2.8,
    });
    this.disposables.push(
      trapPillarGeo,
      trapBeamGeo,
      trapLaserGeo,
      trapFrameMat,
      trapHoloMat,
      trapGlowMat
    );

    const trapSpecs: Array<{ name: string; x: number; z: number; yaw: number }> = [
      { name: 'MAIN STRAIGHT TRAP', x: 0, z: 182, yaw: 0 },
      { name: 'NORTH APEX TRAP', x: 0, z: 425, yaw: 0 },
    ];
    for (const [idx, th] of [
      [0, Math.PI * 0.22],
      [1, Math.PI * 1.18],
    ]) {
      const r0 = this.getLoopRadius(th);
      const r1 = this.getLoopRadius(th + 0.02);
      const x0 = Math.cos(th) * r0;
      const z0 = Math.sin(th) * r0;
      const x1 = Math.cos(th + 0.02) * r1;
      const z1 = Math.sin(th + 0.02) * r1;
      trapSpecs.push({
        name: idx === 0 ? 'EAST SPEEDWAY TRAP' : 'WEST CANYON TRAP',
        x: x0,
        z: z0,
        yaw: Math.atan2(x1 - x0, z1 - z0),
      });
    }

    for (const ts of trapSpecs) {
      const g = new THREE.Group();
      for (const s of [-1, 1]) {
        const p = new THREE.Mesh(trapPillarGeo, trapFrameMat);
        p.position.set(s * 10.2, 3.1, 0);
        g.add(p);
        const strip = new THREE.Mesh(new THREE.BoxGeometry(0.12, 5.8, 0.12), trapGlowMat);
        strip.position.set(s * 9.95, 3.1, 0);
        g.add(strip);
      }
      const beam = new THREE.Mesh(trapBeamGeo, trapGlowMat);
      beam.position.y = 6.1;
      g.add(beam);
      const curtain = new THREE.Mesh(trapLaserGeo, trapHoloMat);
      curtain.position.y = 3.0;
      g.add(curtain);

      g.position.set(ts.x, this.getTerrainY(ts.x, ts.z), ts.z);
      g.rotation.y = ts.yaw;
      this.group.add(g);
      this.speedTraps.push({
        name: ts.name,
        x: ts.x,
        z: ts.z,
        yaw: ts.yaw,
        cooldown: 0,
        group: g,
      });
    }

    // =========================================================================
    // 4. 4 HOLOGRAPHIC DRIFT SCORE ZONES
    // =========================================================================
    const driftRingGeo = new THREE.RingGeometry(18, 22, 32);
    driftRingGeo.rotateX(-Math.PI / 2);
    const driftMat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.28,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.disposables.push(driftRingGeo, driftMat);

    const driftThetas = [0.62, 2.18, 3.84, 5.32];
    for (let i = 0; i < driftThetas.length; i++) {
      const th = driftThetas[i];
      const r = this.getLoopRadius(th);
      const dx = Math.cos(th) * r;
      const dz = Math.sin(th) * r;
      const dg = new THREE.Group();
      const ring = new THREE.Mesh(driftRingGeo, driftMat);
      ring.position.y = 0.14;
      dg.add(ring);
      dg.position.set(dx, this.getTerrainY(dx, dz), dz);
      this.group.add(dg);
      this.driftZones.push({
        name: `DRIFT SECTOR ${i + 1}`,
        x: dx,
        z: dz,
        radius: 34,
        group: dg,
      });
    }

    // =========================================================================
    // 5. 56 PHYSICALLY KNOCKABLE ROADSIDE PROPS (CONES, SIGNS, HAY BALES, FENCES)
    // =========================================================================
    const coneGeo = new THREE.ConeGeometry(0.28, 0.85, 10);
    coneGeo.translate(0, 0.425, 0);
    const signGeo = new THREE.BoxGeometry(0.82, 1.35, 0.14);
    signGeo.translate(0, 0.675, 0);
    const hayGeo = new THREE.CylinderGeometry(0.55, 0.55, 1.1, 10);
    hayGeo.rotateZ(Math.PI / 2);
    hayGeo.translate(0, 0.55, 0);
    const fenceGeo = new THREE.BoxGeometry(2.1, 0.95, 0.16);
    fenceGeo.translate(0, 0.475, 0);

    const coneMat = new THREE.MeshStandardMaterial({
      color: 0xf97316,
      emissive: 0x9a3412,
      emissiveIntensity: 0.32,
      roughness: 0.42,
    });
    const signMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      roughness: 0.38,
      metalness: 0.25,
    });
    const hayMat = new THREE.MeshStandardMaterial({ color: 0xd4a353, roughness: 0.92 });
    const fenceMat = new THREE.MeshStandardMaterial({ color: 0x926843, roughness: 0.86 });
    this.disposables.push(coneGeo, signGeo, hayGeo, fenceGeo, coneMat, signMat, hayMat, fenceMat);

    // Place 24 props along the spawn straight shoulders + 32 along loop apex shoulders
    const placements: Array<{ x: number; z: number; yaw: number; kind: KnockableProp['kind'] }> = [];
    for (let i = 0; i < 12; i++) {
      const pz = 22 + i * 36;
      const kind: KnockableProp['kind'] = i % 4 === 0 ? 'cone' : i % 4 === 1 ? 'sign' : i % 4 === 2 ? 'hay' : 'fence';
      placements.push({ x: 9.8, z: pz, yaw: 0, kind });
      placements.push({ x: -9.8, z: pz + 16, yaw: 0, kind: i % 2 === 0 ? 'cone' : 'hay' });
    }
    for (let i = 0; i < 32; i++) {
      const th = (i / 32) * Math.PI * 2;
      const r = this.getLoopRadius(th);
      const side = i % 2 === 0 ? 1 : -1;
      const px = Math.cos(th) * (r + side * 10.2);
      const pz = Math.sin(th) * (r + side * 10.2);
      const kind: KnockableProp['kind'] = i % 4 === 0 ? 'cone' : i % 4 === 1 ? 'hay' : i % 4 === 2 ? 'sign' : 'fence';
      placements.push({ x: px, z: pz, yaw: -th, kind });
    }

    for (const pl of placements) {
      const geo =
        pl.kind === 'cone' ? coneGeo : pl.kind === 'sign' ? signGeo : pl.kind === 'hay' ? hayGeo : fenceGeo;
      const mat =
        pl.kind === 'cone' ? coneMat : pl.kind === 'sign' ? signMat : pl.kind === 'hay' ? hayMat : fenceMat;
      const mesh = new THREE.Mesh(geo, mat);
      const py = this.getTerrainY(pl.x, pl.z);
      mesh.position.set(pl.x, py, pl.z);
      mesh.rotation.y = pl.yaw;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.group.add(mesh);

      this.knockables.push({
        mesh,
        kind: pl.kind,
        x: pl.x,
        y: py,
        z: pl.z,
        vx: 0,
        vy: 0,
        vz: 0,
        rx: 0,
        ry: pl.yaw,
        rz: 0,
        vrx: 0,
        vry: 0,
        vrz: 0,
        knocked: false,
        restX: pl.x,
        restZ: pl.z,
        restYaw: pl.yaw,
        radius: pl.kind === 'fence' ? 1.15 : pl.kind === 'hay' ? 0.72 : 0.48,
      });
    }

    this.syncPositionsToTerrain();
  }

  public setWeather(weather: DriveWeatherId): void {
    this.weather = weather;
    this.rainMesh.visible = weather === 'rainstorm';
  }

  public syncPositionsToTerrain(): void {
    for (const trap of this.speedTraps) {
      trap.group.position.y = this.getTerrainY(trap.x, trap.z);
    }
    for (const dz of this.driftZones) {
      dz.group.position.y = this.getTerrainY(dz.x, dz.z);
    }
    for (const kp of this.knockables) {
      kp.x = kp.restX;
      kp.z = kp.restZ;
      kp.y = this.getTerrainY(kp.x, kp.z);
      kp.vx = kp.vy = kp.vz = 0;
      kp.rx = kp.rz = 0;
      kp.ry = kp.restYaw;
      kp.vrx = kp.vry = kp.vrz = 0;
      kp.knocked = false;
      kp.mesh.position.set(kp.x, kp.y, kp.z);
      kp.mesh.rotation.set(0, kp.ry, 0);
    }
    this.totalKnocked = 0;
  }

  public getBestSpeedTrapKmh(): number {
    return this.bestSpeedTrapKmh;
  }

  public getPropsKnockedCount(): number {
    return this.totalKnocked;
  }

  public appendMinimapBlips(playerX: number, playerZ: number, rangeSq: number, out: MinimapBlip[]): void {
    for (const t of this.traffic) {
      const dx = t.x - playerX;
      const dz = t.z - playerZ;
      if (dx * dx + dz * dz < rangeSq) {
        out.push({ dx, dz, kind: 'traffic' });
      }
    }
    for (const st of this.speedTraps) {
      const dx = st.x - playerX;
      const dz = st.z - playerZ;
      if (dx * dx + dz * dz < rangeSq) {
        out.push({ dx, dz, kind: 'speedtrap' });
      }
    }
    for (const dzItem of this.driftZones) {
      const dx = dzItem.x - playerX;
      const dz = dzItem.z - playerZ;
      if (dx * dx + dz * dz < rangeSq) {
        out.push({ dx, dz, kind: 'driftzone' });
      }
    }
  }

  public update(
    dt: number,
    playerX: number,
    playerY: number,
    playerZ: number,
    playerVx: number,
    playerVz: number,
    playerSpeedKmh: number,
    playerBodyRadius: number,
    cameraPos: THREE.Vector3
  ): WorldExtrasUpdateResult {
    // 1. Update 3,200 GPU-instanced angled rain streaks around camera
    if (this.weather === 'rainstorm') {
      const cx = cameraPos.x;
      const cy = Math.max(playerY, cameraPos.y);
      const cz = cameraPos.z;
      for (let i = 0; i < RAIN_COUNT; i++) {
        let oy = this.rainBaseOffsets[i * 3 + 1] - this.rainSpeeds[i] * dt;
        let ox = this.rainBaseOffsets[i * 3] - 4.2 * dt;
        if (oy < -4) {
          oy = 30 + Math.random() * 6;
          ox = (Math.random() - 0.5) * 78;
        }
        this.rainBaseOffsets[i * 3] = ox;
        this.rainBaseOffsets[i * 3 + 1] = oy;

        this.rainDummy.position.set(cx + ox, cy - 6 + oy, cz + this.rainBaseOffsets[i * 3 + 2]);
        this.rainDummy.rotation.set(0.08, 0, 0.14); // wind-angled streaks
        this.rainDummy.updateMatrix();
        this.rainMesh.setMatrixAt(i, this.rainDummy.matrix);
      }
      this.rainMesh.instanceMatrix.needsUpdate = true;
    }

    // 2. Update 14 Ambient AI Traffic Cars along highway loop lanes + solid collision & proximity horn
    let trafficCollision: WorldExtrasUpdateResult['trafficCollision'] = null;
    let passedCloseToTraffic = false;

    for (const car of this.traffic) {
      const r0 = this.getLoopRadius(car.theta) + car.laneOffset;
      const dTheta = (car.speedMs / Math.max(200, r0)) * dt * car.dir;
      car.theta = (car.theta + dTheta + Math.PI * 2) % (Math.PI * 2);

      const rCur = this.getLoopRadius(car.theta) + car.laneOffset;
      const nextTh = car.theta + 0.012 * car.dir;
      const rNext = this.getLoopRadius(nextTh) + car.laneOffset;

      car.x = Math.cos(car.theta) * rCur;
      car.z = Math.sin(car.theta) * rCur;
      car.y = this.getTerrainY(car.x, car.z) + 0.06;

      const nx = Math.cos(nextTh) * rNext;
      const nz = Math.sin(nextTh) * rNext;
      car.heading = Math.atan2(nx - car.x, nz - car.z);

      car.mesh.position.set(car.x, car.y, car.z);
      car.mesh.rotation.y = car.heading;

      car.hornCooldown = Math.max(0, car.hornCooldown - dt);
      const dx = playerX - car.x;
      const dz = playerZ - car.z;
      const distSq = dx * dx + dz * dz;
      const minD = car.radius + playerBodyRadius;

      if (distSq < minD * minD && distSq > 0.001) {
        const dist = Math.sqrt(distSq);
        const normX = dx / dist;
        const normZ = dz / dist;
        const relVx = playerVx - Math.sin(car.heading) * car.speedMs;
        const relVz = playerVz - Math.cos(car.heading) * car.speedMs;
        const impact = -(relVx * normX + relVz * normZ);
        trafficCollision = {
          nx: car.x + normX * (minD + 0.06),
          nz: car.z + normZ * (minD + 0.06),
          impactSpeed: Math.max(2.5, impact),
        };
      } else if (distSq < 9.5 * 9.5 && playerSpeedKmh > 105 && car.hornCooldown <= 0) {
        car.hornCooldown = 5.0;
        passedCloseToTraffic = true;
      }
    }

    // 3. Check 4 Holographic Speed Trap Gates
    let triggeredSpeedTrap: SpeedTrapFlash | null = null;
    for (const trap of this.speedTraps) {
      trap.cooldown = Math.max(0, trap.cooldown - dt);
      if (trap.cooldown > 0 || playerSpeedKmh < 35) continue;

      const dx = playerX - trap.x;
      const dz = playerZ - trap.z;
      if (dx * dx + dz * dz < 11.5 * 11.5) {
        trap.cooldown = 4.5;
        const spd = Math.round(playerSpeedKmh);
        const isRecord = spd > this.bestSpeedTrapKmh;
        if (isRecord) this.bestSpeedTrapKmh = spd;
        triggeredSpeedTrap = {
          gateName: trap.name,
          speedKmh: spd,
          isRecord,
          expiresAt: Date.now() + 3400,
        };
      }
    }

    // 4. Check 4 Drift Score Zones
    let inDriftZone = false;
    for (const dzItem of this.driftZones) {
      const dx = playerX - dzItem.x;
      const dz = playerZ - dzItem.z;
      if (dx * dx + dz * dz <= dzItem.radius * dzItem.radius) {
        inDriftZone = true;
        break;
      }
    }

    // 5. Update 56 Physically Knockable Roadside Props (ballistic arc + spin + ground bounce!)
    let newlyKnockedProps = 0;
    const playerSpeedMs = Math.hypot(playerVx, playerVz);

    for (const kp of this.knockables) {
      const dx = kp.x - playerX;
      const dz = kp.z - playerZ;
      const hitDist = kp.radius + playerBodyRadius;

      if (!kp.knocked && dx * dx + dz * dz < hitDist * hitDist && playerSpeedMs > 1.8) {
        kp.knocked = true;
        this.totalKnocked += 1;
        newlyKnockedProps += 1;
        const d = Math.max(0.1, Math.hypot(dx, dz));
        const nx = dx / d;
        const nz = dz / d;
        const launch = Math.min(24, Math.max(5.5, playerSpeedMs * 0.92));
        kp.vx = playerVx * 0.65 + nx * launch * 0.65 + (Math.random() - 0.5) * 2.5;
        kp.vz = playerVz * 0.65 + nz * launch * 0.65 + (Math.random() - 0.5) * 2.5;
        kp.vy = Math.min(11.5, 3.2 + playerSpeedMs * 0.24);
        kp.vrx = (Math.random() - 0.5) * 14;
        kp.vry = (Math.random() - 0.5) * 10;
        kp.vrz = (Math.random() - 0.5) * 14;
      }

      if (kp.knocked) {
        const speedSq = kp.vx * kp.vx + kp.vy * kp.vy + kp.vz * kp.vz;
        if (speedSq > 0.04 || kp.y > this.getTerrainY(kp.x, kp.z) + 0.05) {
          kp.vy -= 18.0 * dt;
          kp.x += kp.vx * dt;
          kp.y += kp.vy * dt;
          kp.z += kp.vz * dt;
          kp.rx += kp.vrx * dt;
          kp.ry += kp.vry * dt;
          kp.rz += kp.vrz * dt;

          const groundY = this.getTerrainY(kp.x, kp.z);
          if (kp.y <= groundY) {
            kp.y = groundY;
            kp.vy = Math.abs(kp.vy) > 1.8 ? -kp.vy * 0.42 : 0;
            kp.vx *= 0.74;
            kp.vz *= 0.74;
            kp.vrx *= 0.68;
            kp.vry *= 0.68;
            kp.vrz *= 0.68;
          }
          kp.mesh.position.set(kp.x, kp.y, kp.z);
          kp.mesh.rotation.set(kp.rx, kp.ry, kp.rz);
        }
      }
    }

    return {
      trafficCollision,
      passedCloseToTraffic,
      triggeredSpeedTrap,
      inDriftZone,
      newlyKnockedProps,
    };
  }

  public dispose(): void {
    this.disposables.forEach((d) => d.dispose());
  }
}
