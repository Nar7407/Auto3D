import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { X } from 'lucide-react';
import { resolveVehicleGlb } from '../services/glbStorageService';
import type { GunSpec, ShowroomCameraPreset, ViewMode } from '../types/vehicle';
import { buildGun, gunExplodeOffset, gunPartInfo, type BuiltGun } from './GunFactory';

interface GunShowroomSceneProps {
  spec: GunSpec;
  finishIndex: number;
  glbVersion: number;
  activeVariantId?: string | null;
  viewMode: ViewMode;
  cameraPreset: ShowroomCameraPreset;
  cameraPresetSignal: number;
  exploded: boolean;
  explodeAmount: number;
  shineMode: boolean;
  onLoaded?: (isGlb: boolean, triangles: number) => void;
}

const PRESET_POSES: Record<string, [number, number, number]> = {
  gun34: [2.4, 1.05, 2.7],
  gunLeft: [-3.1, 0.55, 0.15],
  gunMuzzle: [0.35, 0.5, 2.9],
  gunReceiver: [0.7, 0.75, 1.5],
  gunMagazine: [0.5, -0.55, 1.7],
};

export const GunShowroomScene: React.FC<GunShowroomSceneProps> = ({
  spec,
  finishIndex,
  glbVersion,
  activeVariantId,
  viewMode,
  cameraPreset,
  cameraPresetSignal,
  exploded,
  explodeAmount,
  shineMode,
  onLoaded,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const stateRef = useRef<{
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    gunRoot: THREE.Group | null;
    glbRoot: THREE.Group | null;
    built: BuiltGun | null;
    targetPos: THREE.Vector3;
    presetCamera: THREE.Vector3;
  } | null>(null);
  const propsRef = useRef({ viewMode, exploded, explodeAmount, shineMode });
  propsRef.current = { viewMode, exploded, explodeAmount, shineMode };
  const onLoadedRef = useRef<GunShowroomSceneProps['onLoaded']>(onLoaded);
  onLoadedRef.current = onLoaded;
  const [selectedPart, setSelectedPart] = useState<string | null>(null);
  const [isGlb, setIsGlb] = useState(false);

  const finish = spec.paints[finishIndex] || spec.paints[0];

  // Scene bootstrap
  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const bg = new THREE.Color(0x0a0d12);
    scene.background = bg;
    scene.fog = new THREE.Fog(0x0a0d12, 5, 14);

    const camera = new THREE.PerspectiveCamera(38, mount.clientWidth / Math.max(1, mount.clientHeight), 0.01, 100);
    camera.position.set(2.4, 1.05, 2.7);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 0.02, 0.15);
    controls.enablePan = false;
    controls.minDistance = 1.1;
    controls.maxDistance = 6;
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;

    // Range-bay style lighting.
    const hemi = new THREE.HemisphereLight(0xdfe9ff, 0x0c1016, 0.7);
    scene.add(hemi);
    const key = new THREE.DirectionalLight(0xfff2de, 2.2);
    key.position.set(3, 4.5, 2.5);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.near = 0.5;
    key.shadow.camera.far = 12;
    key.shadow.camera.left = -3;
    key.shadow.camera.right = 3;
    key.shadow.camera.top = 3;
    key.shadow.camera.bottom = -3;
    scene.add(key);
    const rim = new THREE.DirectionalLight(0x67c5ff, 1.3);
    rim.position.set(-3, 1.5, -2.5);
    scene.add(rim);
    const fill = new THREE.PointLight(0xffe0b0, 6, 8, 2);
    fill.position.set(0, 1.6, 2.2);
    scene.add(fill);

    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(6, 60),
      new THREE.MeshStandardMaterial({ color: 0x161a21, metalness: 0.55, roughness: 0.55 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.42;
    floor.receiveShadow = true;
    scene.add(floor);
    const grid = new THREE.GridHelper(8, 32, 0x2b3a4a, 0x1a2330);
    grid.position.y = -0.419;
    scene.add(grid);

    stateRef.current = {
      renderer,
      scene,
      camera,
      controls,
      gunRoot: null,
      glbRoot: null,
      built: null,
      targetPos: new THREE.Vector3(0, 0.02, 0.15),
      presetCamera: new THREE.Vector3(2.4, 1.05, 2.7),
    };

    let raf = 0;
    const clock = new THREE.Clock();

    const animate = () => {
      raf = requestAnimationFrame(animate);
      const st = stateRef.current;
      if (!st) return;
      const dt = Math.min(clock.getDelta(), 0.05);
      const p = propsRef.current;

      // Teardown views need separable parts, so a real .glb hands over to the
      // procedural model for exploded / x-ray and returns for showcase.
      const showProcedural = !st.glbRoot || p.exploded || p.viewMode === 'xray';
      if (st.built) {
        st.built.root.visible = showProcedural;
        const reveal = showProcedural && p.exploded ? Math.max(0, Math.min(1, p.explodeAmount)) : 0;
        for (const key of st.built.partOrder) {
          const part = st.built.parts[key];
          if (!part) continue;
          const off = gunExplodeOffset(key);
          part.position.set(
            off[0] * reveal,
            off[1] * reveal,
            off[2] * reveal
          );
        }

        const xray = p.viewMode === 'xray';
        for (const mat of st.built.finishMaterials) {
          mat.wireframe = p.viewMode === 'wireframe';
          mat.transparent = xray;
          mat.opacity = xray ? 0.16 : 1;
          mat.depthWrite = !xray;
        }
        for (const key of Object.keys(st.built.internals)) {
          st.built.internals[key].visible = xray;
        }
        if (showProcedural && !p.exploded) {
          // Keep turntable slow and readable; OrbitControls still wins during a drag.
          st.built.root.rotation.y += dt * 0.22;
        }
      }
      if (st.glbRoot) st.glbRoot.visible = !showProcedural;

      st.controls.update();
      st.renderer.render(st.scene, st.camera);
    };
    animate();

    const onResize = () => {
      const w = mount.clientWidth;
      const h = mount.clientHeight;
      if (!w || !h) return;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const observer = new ResizeObserver(onResize);
    observer.observe(mount);

    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      controls.dispose();
      const st = stateRef.current;
      if (st) {
        st.scene.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (mesh.geometry) mesh.geometry.dispose();
          const mat = mesh.material;
          if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
          else if (mat) (mat as THREE.Material).dispose();
        });
      }
      renderer.dispose();
      if (renderer.domElement.parentElement === mount) mount.removeChild(renderer.domElement);
      stateRef.current = null;
    };
  }, []);

  // Build / rebuild the procedural gun or load a real .glb override.
  useEffect(() => {
    let cancelled = false;
    const st = stateRef.current;
    if (!st) return;

    const clearGun = () => {
      if (st.gunRoot) {
        st.scene.remove(st.gunRoot);
        st.gunRoot.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (mesh.geometry) mesh.geometry.dispose();
        });
        st.gunRoot = null;
        st.built = null;
      }
      if (st.glbRoot) {
        st.scene.remove(st.glbRoot);
        st.glbRoot.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (mesh.geometry) mesh.geometry.dispose();
        });
        st.glbRoot = null;
      }
    };

    const installProcedural = () => {
      if (cancelled) return;
      clearGun();
      const built = buildGun(spec, finish);
      built.root.scale.setScalar(1.35);
      built.root.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.isMesh) {
          mesh.castShadow = true;
          mesh.receiveShadow = true;
        }
      });
      st.scene.add(built.root);
      st.gunRoot = built.root;
      st.built = built;
      setIsGlb(false);
      onLoadedRef.current?.(false, countTriangles(built.root));
    };

    const load = async () => {
      clearGun();
      installProcedural();
      let resolved: Awaited<ReturnType<typeof resolveVehicleGlb>> = null;
      try {
        resolved = await resolveVehicleGlb(spec, activeVariantId);
      } catch {
        resolved = null;
      }
      if (cancelled || !resolved) return;

      try {
        const buffer = await resolved.blob.arrayBuffer();
        const loader = new GLTFLoader();
        loader.parse(buffer, '', (gltf) => {
          if (cancelled) return;
          const root = gltf.scene;
          const box = new THREE.Box3().setFromObject(root);
          const size = new THREE.Vector3();
          const center = new THREE.Vector3();
          box.getSize(size);
          box.getCenter(center);
          const maxDim = Math.max(size.x, size.y, size.z);
          const scale = Number.isFinite(maxDim) && maxDim > 0 ? 2.4 / maxDim : 1;
          // Scale first, then cancel the centre in scaled units (T*S order).
          root.scale.setScalar(scale);
          root.position.copy(center).multiplyScalar(-scale);
          root.traverse((obj) => {
            const mesh = obj as THREE.Mesh;
            if (mesh.isMesh) {
              mesh.castShadow = true;
              mesh.receiveShadow = true;
            }
          });
          const wrapper = new THREE.Group();
          wrapper.add(root);
          wrapper.position.set(0, 0, 0.15);
          st.scene.add(wrapper);
          st.glbRoot = wrapper;
          setIsGlb(true);
          onLoadedRef.current?.(true, countTriangles(root));
        }, () => {});
      } catch {
        // Keep the procedural model when the .glb cannot be parsed.
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [spec, finishIndex, glbVersion, activeVariantId]);

  // Camera presets
  useEffect(() => {
    const st = stateRef.current;
    if (!st || cameraPresetSignal === 0) return;
    const pose = PRESET_POSES[cameraPreset] || PRESET_POSES.gun34;
    st.controls.enabled = true;
    st.camera.position.set(pose[0], pose[1], pose[2]);
    st.controls.target.set(0, 0.02, 0.15);
    st.controls.update();
  }, [cameraPresetSignal, cameraPreset]);

  // Raycast part picking
  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    const st = stateRef.current;
    if (!st || !st.gunRoot || !st.gunRoot.visible) return;
    const rect = st.renderer.domElement.getBoundingClientRect();
    const mouse = new THREE.Vector2(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1
    );
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(mouse, st.camera);
    const hits = raycaster.intersectObjects(st.gunRoot.children, true);
    for (const hit of hits) {
      let node: THREE.Object3D | null = hit.object;
      while (node && node !== st.gunRoot) {
        if (node.name && (st.built?.parts[node.name] || st.built?.internals[node.name])) {
          setSelectedPart(node.name);
          return;
        }
        node = node.parent;
      }
    }
  };

  const selectedInfo = selectedPart ? gunPartInfo(spec, selectedPart) : undefined;
  const xrayList = [
    ['BCG', spec.internals.bcg],
    ['Firing Pin', spec.internals.firingPin],
    ['Gas System', spec.internals.gasSystem],
    ['Recoil Spring', spec.internals.recoilSpring],
    ['Magazine', spec.internals.magazineStack],
  ];

  return (
    <div className="absolute inset-0">
      <div ref={mountRef} className="absolute inset-0" onPointerDown={onPointerDown} />

      {/* Upper-left weapon identity */}
      <div className="absolute left-4 top-[66px] w-[268px] rounded-xl border border-white/12 bg-[#0b0f18]/88 backdrop-blur-md p-3.5 pointer-events-none">
        <div className="text-[10px] font-black uppercase tracking-[0.18em] text-amber-400">
          {spec.make} · {spec.platform.replace('_', ' ')}
        </div>
        <h2 className="font-display font-black text-xl text-white leading-none mt-1">{spec.name}</h2>
        <p className="text-[11px] text-slate-400 mt-1.5 leading-relaxed">{spec.tagline}</p>
        <div className="grid grid-cols-2 gap-1.5 mt-2.5 text-[10px] font-mono-num">
          <div className="rounded bg-white/[0.05] px-2 py-1 text-slate-300">
            CAL <span className="text-white font-bold">{spec.caliber}</span>
          </div>
          <div className="rounded bg-white/[0.05] px-2 py-1 text-slate-300">
            FINISH <span className="text-amber-200 font-bold">{finish?.name}</span>
          </div>
        </div>
        {isGlb && (
          <div className="mt-2 text-[9px] font-bold uppercase tracking-wider text-emerald-300">
            REAL .GLB OVERRIDE ACTIVE
          </div>
        )}
      </div>

      {/* X-Ray internal stack */}
      {viewMode === 'xray' && (
        <div className="absolute left-4 top-[260px] w-[268px] rounded-xl border border-sky-400/30 bg-[#08111a]/90 backdrop-blur-md p-3 pointer-events-none">
          <div className="text-[10px] font-black uppercase tracking-[0.16em] text-sky-300">
            Cutaway Internals
          </div>
          <ul className="mt-1.5 space-y-1">
            {xrayList.map(([label, text]) => (
              <li key={label} className="text-[10px] leading-snug">
                <span className="text-sky-300 font-bold uppercase">{label}</span>
                <span className="text-slate-400"> — {text}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Selected armorer card */}
      {selectedInfo && (
        <div className="absolute right-4 top-[66px] w-[290px] rounded-xl border border-amber-400/35 bg-[#0b0f18]/93 backdrop-blur-md p-3.5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-[9px] font-black uppercase tracking-[0.16em] text-amber-400">
                Armorer Spec Card
              </div>
              <h3 className="font-display font-bold text-sm text-white leading-tight mt-0.5">
                {selectedInfo.title}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setSelectedPart(null)}
              className="w-6 h-6 rounded flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
              aria-label="Close armorer card"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="mt-2 space-y-1 text-[10px]">
            <div className="flex justify-between gap-2">
              <span className="text-slate-500 uppercase font-bold">Subsystem</span>
              <span className="text-slate-200 text-right">{selectedInfo.subsystem}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-500 uppercase font-bold">Material</span>
              <span className="text-slate-200 text-right">{selectedInfo.material}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-500 uppercase font-bold">Weight</span>
              <span className="text-slate-200 text-right font-mono-num">{selectedInfo.weightG} g</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-500 uppercase font-bold">Spec</span>
              <span className="text-amber-200 text-right">{selectedInfo.spec}</span>
            </div>
          </div>
          <p className="text-[10px] text-slate-400 leading-relaxed mt-2">{selectedInfo.notes}</p>
        </div>
      )}

      {/* Exploded / X-Ray part chips */}
      {(exploded || viewMode === 'xray') && (
        <div className="absolute bottom-24 left-1/2 -translate-x-1/2 max-w-[92vw] flex flex-wrap justify-center gap-1.5 rounded-xl border border-white/10 bg-[#0b0f18]/85 backdrop-blur-md px-2.5 py-2">
          {spec.parts.map((p) => (
            <button
              key={p.key}
              type="button"
              onClick={() => setSelectedPart((prev) => (prev === p.key ? null : p.key))}
              className={`px-2 h-6 rounded text-[10px] font-bold uppercase tracking-wide cursor-pointer transition-colors ${
                selectedPart === p.key
                  ? 'bg-amber-400 text-slate-950'
                  : 'bg-white/[0.07] text-slate-300 hover:bg-white/15 hover:text-white'
              }`}
            >
              {p.title}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

function countTriangles(root: THREE.Object3D): number {
  let tris = 0;
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    const index = mesh.geometry.getIndex();
    const position = mesh.geometry.getAttribute('position');
    tris += index ? index.count / 3 : position ? position.count / 3 : 0;
  });
  return Math.round(tris);
}
