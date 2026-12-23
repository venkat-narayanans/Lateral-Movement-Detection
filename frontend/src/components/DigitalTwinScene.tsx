"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { useTheme } from "@/lib/theme";

export interface TwinNodeView {
  id: string;
  label: string;
  role: string;
  zone: string;
  asset: string;
  position: { x: number; y: number; z: number };
  rot_y: number;
  lanl_note: string;
  access_level: number;
  compromised: boolean;
}

export interface TwinHopArc {
  id: string;
  source: string;
  destination: string;
  alert: boolean;
  success: boolean;
  vault_access?: boolean;
  real_lanl?: boolean;
}

interface LabelPos {
  id: string;
  short: string;
  zone: string;
  x: number;
  y: number;
  visible: boolean;
  compromised: boolean;
}

const ZONE_PLATES = [
  { key: "ws_eng", label: "Engineering Pod (5)", x: -9.0, z: 7.7, w: 7.4, d: 5.8, light: 0xdbeafe, dark: 0x172554 },
  { key: "ws_fin", label: "Finance & HR Pod (5)", x: 0.0, z: 7.7, w: 7.4, d: 5.8, light: 0xe0e7ff, dark: 0x1e1b4b },
  { key: "ws_ops", label: "Ops & Support Pod (5)", x: 9.0, z: 7.7, w: 7.4, d: 5.8, light: 0xdbeafe, dark: 0x172554 },
  { key: "servers", label: "App, File & DB Servers (6)", x: 0.0, z: 0.8, w: 20.4, d: 4.4, light: 0xffedd5, dark: 0x3b1d0a },
  { key: "core", label: "Identity & Bastion Core (3)", x: 0.0, z: -4.6, w: 16.0, d: 4.2, light: 0xccfbf1, dark: 0x0f2f2b },
  { key: "vault", label: "Sensitive Data Vault", x: 0.0, z: -10.0, w: 7.6, d: 4.2, light: 0xfce7f3, dark: 0x3b1029 },
] as const;

export function DigitalTwinScene({
  nodes,
  topologyEdges,
  activeArcs,
  selectedSource,
  selectedTarget,
  vaultUnlocked,
  onSelectNode,
}: {
  nodes: TwinNodeView[];
  topologyEdges: { source: string; target: string }[];
  activeArcs: TwinHopArc[];
  selectedSource: string;
  selectedTarget: string;
  vaultUnlocked: boolean;
  onSelectNode: (id: string) => void;
}) {
  const { resolved } = useTheme();
  const mountRef = useRef<HTMLDivElement>(null);
  const [labels, setLabels] = useState<LabelPos[]>([]);
  const [assetsLoaded, setAssetsLoaded] = useState(0);
  const onSelectRef = useRef(onSelectNode);
  onSelectRef.current = onSelectNode;

  const stateRef = useRef({
    nodes,
    topologyEdges,
    activeArcs,
    selectedSource,
    selectedTarget,
    vaultUnlocked,
    dark: resolved === "dark",
  });
  stateRef.current = {
    nodes,
    topologyEdges,
    activeArcs,
    selectedSource,
    selectedTarget,
    vaultUnlocked,
    dark: resolved === "dark",
  };

  const resetCamRef = useRef<(() => void) | null>(null);
  const pulseRef = useRef<{ group: THREE.Group; scene?: THREE.Scene } | null>(null);
  const sceneObjsRef = useRef<{
    scene: THREE.Scene;
    grid: THREE.GridHelper | null;
    zoneMeshes: Map<string, THREE.Mesh>;
    nodeGroups: Map<string, THREE.Group>;
    ringMeshes: Map<string, THREE.Mesh>;
    arcGroup: THREE.Group;
    packetGroup: THREE.Group;
    topoGroup: THREE.Group;
    packets: { curve: THREE.QuadraticBezierCurve3; mesh: THREE.Mesh; t: number; speed: number }[];
    lastArcCount: number;
  } | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth || 760;
    const height = container.clientHeight || 520;

    const scene = new THREE.Scene();
    const dark = stateRef.current.dark;
    scene.background = new THREE.Color(dark ? 0x141518 : 0xf6f8fb);
    scene.fog = new THREE.Fog(dark ? 0x141518 : 0xf6f8fb, 26, 62);

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 140);
    const defaultPos = new THREE.Vector3(0.0, 19.5, 29.5);
    camera.position.copy(defaultPos);

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.target.set(0, 0.8, 0.5);
    controls.maxPolarAngle = Math.PI / 2.15;
    controls.minDistance = 6;
    controls.maxDistance = 38;
    controls.update();

    resetCamRef.current = () => {
      camera.position.copy(defaultPos);
      controls.target.set(0, 0.8, 0.5);
      controls.update();
    };

    // Studio Lighting
    const hemi = new THREE.HemisphereLight(0xffffff, dark ? 0x1e293b : 0xcbd5e1, dark ? 0.95 : 1.15);
    scene.add(hemi);

    const key = new THREE.DirectionalLight(0xffffff, dark ? 1.5 : 1.65);
    key.position.set(14, 24, 16);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.left = -18;
    key.shadow.camera.right = 18;
    key.shadow.camera.top = 18;
    key.shadow.camera.bottom = -18;
    scene.add(key);

    const rim = new THREE.DirectionalLight(0x38bdf8, 0.45);
    rim.position.set(-14, 10, -16);
    scene.add(rim);

    // Base floor + grid
    const floorGeo = new THREE.PlaneGeometry(70, 70);
    const floorMat = new THREE.MeshStandardMaterial({
      color: dark ? 0x181a1f : 0xf1f5f9,
      roughness: 0.92,
      metalness: 0.05,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.02;
    floor.receiveShadow = true;
    scene.add(floor);

    const grid = new THREE.GridHelper(52, 52, dark ? 0x2d323b : 0xdbe3ee, dark ? 0x22262e : 0xe6ecf4);
    grid.position.y = 0;
    scene.add(grid);

    // Zone floor plates
    const zoneMeshes = new Map<string, THREE.Mesh>();
    for (const z of ZONE_PLATES) {
      const geo = new THREE.BoxGeometry(z.w, 0.06, z.d);
      const mat = new THREE.MeshStandardMaterial({
        color: dark ? z.dark : z.light,
        transparent: true,
        opacity: dark ? 0.52 : 0.72,
        roughness: 0.85,
      });
      const plate = new THREE.Mesh(geo, mat);
      plate.position.set(z.x, 0.01, z.z);
      plate.receiveShadow = true;
      scene.add(plate);
      zoneMeshes.set(z.key, plate);
    }

    const topoGroup = new THREE.Group();
    const arcGroup = new THREE.Group();
    const packetGroup = new THREE.Group();
    scene.add(topoGroup, arcGroup, packetGroup);

    const nodeGroups = new Map<string, THREE.Group>();
    const ringMeshes = new Map<string, THREE.Mesh>();
    const hitMeshes: THREE.Object3D[] = [];

    // Create host anchors immediately (with placeholder pedestals replaced/enriched by Sculta GLBs)
    for (const n of stateRef.current.nodes) {
      const g = new THREE.Group();
      g.position.set(n.position.x, 0.04, n.position.z);
      g.rotation.y = n.rot_y;
      g.userData.nodeId = n.id;

      // Ground selection/status ring
      const ringGeo = new THREE.RingGeometry(n.asset === "data_vault" ? 1.35 : 0.92, n.asset === "data_vault" ? 1.56 : 1.08, 40);
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0x1b8ce8,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.25,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.02;
      g.add(ring);
      ringMeshes.set(n.id, ring);

      // Invisible hit cylinder for reliable raycasting
      const hit = new THREE.Mesh(
        new THREE.CylinderGeometry(n.asset === "data_vault" ? 1.25 : 0.9, n.asset === "data_vault" ? 1.25 : 0.9, 2.5, 16),
        new THREE.MeshBasicMaterial({ visible: false }),
      );
      hit.position.y = 1.2;
      hit.userData.nodeId = n.id;
      g.add(hit);
      hitMeshes.push(hit);

      scene.add(g);
      nodeGroups.set(n.id, g);
    }

    // Load all 4 Sculta GLB assets once and clone onto matching host anchors
    const loader = new GLTFLoader();
    const assetNames = ["workstation", "server_rack", "domain_controller", "data_vault"];
    let loaded = 0;
    let disposed = false;

    for (const name of assetNames) {
      loader.load(
        `/models/${name}.glb`,
        (gltf) => {
          if (disposed) return;
          loaded += 1;
          setAssetsLoaded(loaded);
          const template = gltf.scene;
          template.traverse((obj) => {
            if ((obj as THREE.Mesh).isMesh) {
              const m = obj as THREE.Mesh;
              m.castShadow = true;
              m.receiveShadow = true;
            }
          });
          for (const n of stateRef.current.nodes) {
            if (n.asset !== name) continue;
            const g = nodeGroups.get(n.id);
            if (!g) continue;
            const clone = template.clone(true);
            // Sculta GLB exports are already Y-up glTF; keep upright (rotation.x = 0) and turn front face toward +Z camera.
            const wrapper = new THREE.Group();
            wrapper.add(clone);
            const scale = name === "data_vault" ? 1.15 : name === "domain_controller" ? 1.0 : name === "server_rack" ? 0.96 : 0.92;
            wrapper.scale.setScalar(scale);
            g.add(wrapper);
          }
        },
        undefined,
        () => {
          if (!disposed) {
            loaded += 1;
            setAssetsLoaded(loaded);
          }
        },
      );
    }

    sceneObjsRef.current = {
      scene,
      grid,
      zoneMeshes,
      nodeGroups,
      ringMeshes,
      arcGroup,
      packetGroup,
      topoGroup,
      packets: [],
      lastArcCount: 0,
    };

    // Draw subtle baseline topology links
    const nodePosMap = new Map(stateRef.current.nodes.map((n) => [n.id, new THREE.Vector3(n.position.x, 0.14, n.position.z)]));
    for (const edge of stateRef.current.topologyEdges) {
      const a = nodePosMap.get(edge.source);
      const b = nodePosMap.get(edge.target);
      if (!a || !b) continue;
      const geo = new THREE.BufferGeometry().setFromPoints([a, b]);
      const line = new THREE.Line(
        geo,
        new THREE.LineBasicMaterial({
          color: dark ? 0x3b4454 : 0x94a3b8,
          transparent: true,
          opacity: dark ? 0.45 : 0.42,
        }),
      );
      topoGroup.add(line);
    }

    // Raycast clicking
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const onPointerDown = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(hitMeshes, false);
      if (hits.length > 0) {
        const id = hits[0].object.userData.nodeId as string | undefined;
        if (id) onSelectRef.current(id);
      }
    };
    const onPointerMove = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(hitMeshes, false);
      renderer.domElement.style.cursor = hits.length > 0 ? "pointer" : "grab";
    };
    renderer.domElement.addEventListener("pointerdown", onPointerDown);
    renderer.domElement.addEventListener("pointermove", onPointerMove);

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || 760;
      const h = container.clientHeight || 520;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const ro = new ResizeObserver(onResize);
    ro.observe(container);

    // Animation loop
    let raf = 0;
    let frameCount = 0;
    const clock = new THREE.Clock();
    const projVec = new THREE.Vector3();

    const animate = () => {
      if (disposed) return;
      raf = requestAnimationFrame(animate);
      const dt = Math.min(clock.getDelta(), 0.05);
      const t = clock.elapsedTime;
      controls.update();

      const objs = sceneObjsRef.current;
      const st = stateRef.current;
      if (objs) {
        // Update selection & compromise rings
        for (const n of st.nodes) {
          const ring = objs.ringMeshes.get(n.id);
          if (!ring) continue;
          const mat = ring.material as THREE.MeshBasicMaterial;
          const isSrc = n.id === st.selectedSource;
          const isDst = n.id === st.selectedTarget;
          if (n.id === "C4280" && st.vaultUnlocked) {
            mat.color.setHex(0xef0c78);
            mat.opacity = 0.65 + 0.3 * Math.sin(t * 4.5);
          } else if (isSrc) {
            mat.color.setHex(0x1b8ce8);
            mat.opacity = 0.85;
          } else if (isDst) {
            mat.color.setHex(0xff5601);
            mat.opacity = 0.85;
          } else if (n.compromised) {
            mat.color.setHex(0xdc2626);
            mat.opacity = 0.45 + 0.25 * Math.sin(t * 3.2);
          } else {
            mat.color.setHex(st.dark ? 0x3b9ef0 : 0x64748b);
            mat.opacity = 0.16;
          }
        }

        // Advance glowing packet spheres along active arcs
        for (const p of objs.packets) {
          p.t = (p.t + dt * p.speed) % 1.0;
          const pos = p.curve.getPoint(p.t);
          p.mesh.position.copy(pos);
        }
      }

      renderer.render(scene, camera);

      // Update projected HTML labels at ~12 Hz to keep React light
      frameCount += 1;
      if (frameCount % 5 === 0) {
        const w = container.clientWidth || 760;
        const h = container.clientHeight || 520;
        const next: LabelPos[] = st.nodes.map((n) => {
          projVec.set(n.position.x, n.asset === "data_vault" ? 3.15 : n.asset === "workstation" ? 1.8 : 2.9, n.position.z);
          projVec.project(camera);
          const visible = projVec.z < 1 && projVec.x > -1.05 && projVec.x < 1.05 && projVec.y > -1.05 && projVec.y < 1.05;
          return {
            id: n.id,
            short: n.id === "C4280" || n.id === "C17693" || n.zone === "core" ? n.label : n.id,
            zone: n.zone,
            x: (projVec.x * 0.5 + 0.5) * w,
            y: (-projVec.y * 0.5 + 0.5) * h,
            visible,
            compromised: n.compromised,
          };
        });
        setLabels(next);
      }
    };
    animate();

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      renderer.domElement.removeEventListener("pointerdown", onPointerDown);
      renderer.domElement.removeEventListener("pointermove", onPointerMove);
      controls.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) container.removeChild(renderer.domElement);
      pulseRef.current = null;
      sceneObjsRef.current = null;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // React to Light / Dark theme toggle live without recreating WebGL context
  useEffect(() => {
    const objs = sceneObjsRef.current;
    if (!objs) return;
    const dark = resolved === "dark";
    objs.scene.background = new THREE.Color(dark ? 0x141518 : 0xf6f8fb);
    if (objs.scene.fog instanceof THREE.Fog) {
      objs.scene.fog.color.setHex(dark ? 0x141518 : 0xf6f8fb);
    }
    for (const z of ZONE_PLATES) {
      const m = objs.zoneMeshes.get(z.key);
      if (!m) continue;
      const mat = m.material as THREE.MeshStandardMaterial;
      mat.color.setHex(dark ? z.dark : z.light);
      mat.opacity = dark ? 0.52 : 0.72;
    }
  }, [resolved]);

  // Rebuild curved animated hop arcs when activeArcs changes
  useEffect(() => {
    const objs = sceneObjsRef.current;
    if (!objs) return;

    while (objs.arcGroup.children.length) objs.arcGroup.remove(objs.arcGroup.children[0]);
    while (objs.packetGroup.children.length) objs.packetGroup.remove(objs.packetGroup.children[0]);
    objs.packets = [];

    const byId = new Map(nodes.map((n) => [n.id, n]));
    for (const arc of activeArcs.slice(-16)) {
      const a = byId.get(arc.source);
      const b = byId.get(arc.destination);
      if (!a || !b) continue;
      const start = new THREE.Vector3(a.position.x, a.asset === "workstation" ? 1.15 : 1.55, a.position.z);
      const end = new THREE.Vector3(b.position.x, b.asset === "data_vault" ? 1.65 : b.asset === "workstation" ? 1.15 : 1.55, b.position.z);
      const mid = start.clone().lerp(end, 0.5);
      mid.y += Math.max(2.0, start.distanceTo(end) * 0.28);

      const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
      const color = arc.vault_access
        ? 0xef0c78
        : arc.alert
          ? 0xdc2626
          : !arc.success
            ? 0xff5601
            : 0x1b8ce8;

      const tubeGeo = new THREE.TubeGeometry(curve, 32, arc.alert || arc.vault_access ? 0.055 : 0.036, 8, false);
      const tubeMat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: arc.alert || arc.vault_access ? 0.9 : 0.65,
      });
      objs.arcGroup.add(new THREE.Mesh(tubeGeo, tubeMat));

      const pkt = new THREE.Mesh(
        new THREE.SphereGeometry(arc.alert || arc.vault_access ? 0.16 : 0.12, 12, 12),
        new THREE.MeshBasicMaterial({ color }),
      );
      objs.packetGroup.add(pkt);
      objs.packets.push({ curve, mesh: pkt, t: Math.random(), speed: arc.alert ? 0.72 : 0.48 });
    }
  }, [activeArcs, nodes]);

  return (
    <div className="relative h-full w-full overflow-hidden">
      <div ref={mountRef} className="h-full w-full" />

      {/* Crisp screen-projected node labels */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {labels.map(
          (l) =>
            l.visible && (
              <div
                key={l.id}
                style={{ transform: `translate(-50%, -100%) translate(${l.x}px, ${l.y}px)` }}
                className={`absolute whitespace-nowrap rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-medium shadow-xs backdrop-blur-sm ${
                  l.id === selectedSource
                    ? "border-primary bg-primary text-primary-foreground"
                    : l.id === selectedTarget
                      ? "border-chart-2 bg-chart-2 text-white"
                      : l.compromised
                        ? "border-destructive/50 bg-card/95 text-destructive-text"
                        : "border-border bg-card/90 text-foreground"
                }`}
              >
                {l.short}
              </div>
            ),
        )}
      </div>

      {/* Top-left zone legend */}
      <div className="pointer-events-none absolute left-3 top-3 flex flex-wrap gap-1.5">
        <span className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card/90 px-2.5 py-1 text-[11px] text-muted-foreground backdrop-blur-sm">
          <i className="size-2 rounded-full bg-chart-1" /> Source
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card/90 px-2.5 py-1 text-[11px] text-muted-foreground backdrop-blur-sm">
          <i className="size-2 rounded-full bg-chart-2" /> Target
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card/90 px-2.5 py-1 text-[11px] text-muted-foreground backdrop-blur-sm">
          <i className="size-2 rounded-full bg-destructive" /> Alerted
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card/90 px-2.5 py-1 text-[11px] text-muted-foreground backdrop-blur-sm">
          <i className="size-2 rounded-full bg-chart-4" /> Vault breach
        </span>
      </div>

      {/* Bottom controls */}
      <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between gap-2 pointer-events-none">
        <span className="rounded-lg border border-border bg-card/90 px-2.5 py-1 text-[11px] text-muted-foreground backdrop-blur-sm">
          Sculta 3D assets loaded: <strong className="text-foreground">{assetsLoaded}/4</strong> · Drag to orbit · Scroll to zoom
        </span>
        <button
          type="button"
          onClick={() => resetCamRef.current?.()}
          className="btn pointer-events-auto h-7 rounded-lg px-2.5 text-xs"
        >
          Reset view
        </button>
      </div>
    </div>
  );
}
