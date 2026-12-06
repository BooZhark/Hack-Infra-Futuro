import React, { Component, ComponentRef, ReactNode, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Canvas, ThreeEvent, useFrame, useThree } from "@react-three/fiber";
import { ContactShadows, Grid, Html, OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import {
  FeedbackEntry,
  LayerType,
  SelectedBuildingInfo,
  SelectionMode,
  SimulationPreviewState,
  ZoneCatalogEntry,
} from "../types";
import {
  BuildingMetadata,
  inferElGolfSectorForPoint,
  inferNunoaSectorForPoint,
  isMeshInteractive,
  isNonInteractiveGlbName,
  isParkId,
  normalizeGlbName,
  splitMergedGlbBuildings,
} from "../utils/glbProcessor";

interface CitySceneProps {
  zones: ZoneCatalogEntry[];
  selectedZoneId: string;
  selectedMeshName: string | null;
  selectedBuilding: SelectedBuildingInfo | null;
  selectionMode: SelectionMode;
  highlightedIds: string[];
  activeLayer: LayerType;
  feedbackItems: FeedbackEntry[];
  simulationPreview: SimulationPreviewState | null;
  glbUrl: string | null;
  sunHour: number;
  flyRequest: { targetId: string; nonce: number } | null;
  onSelectZone: (
    zoneId: string,
    meshName?: string,
    buildingInfo?: SelectedBuildingInfo | null
  ) => void;
  onMeshesDiscovered: (names: string[]) => void;
  onCatalogBuilt?: (items: SelectedBuildingInfo[]) => void;
  onGlbError: (message: string) => void;
}

class CanvasErrorBoundary extends Component<
  { children: ReactNode; onErrorMsg?: (msg: string) => void },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: ReactNode; onErrorMsg?: (msg: string) => void }) {
    super(props);
    this.state = { hasError: false, message: "" };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error.message || "Error al renderizar escena 3D" };
  }

  componentDidCatch(error: Error) {
    this.props.onErrorMsg?.(error.message);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex h-full w-full items-center justify-center bg-[#F6F5F1] p-6 text-center">
          <div className="max-w-md rounded-xl border border-red-200 bg-white p-5 shadow-sm">
            <p className="text-sm font-semibold text-red-700">Error en el visor 3D</p>
            <p className="mt-1 text-xs text-stone-600">{this.state.message}</p>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, message: "" })}
              className="mt-3 rounded-lg border border-stone-200 bg-stone-100 px-3 py-1.5 text-xs text-stone-800 hover:bg-stone-200"
            >
              Reintentar
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function getZoneColor(
  zone: ZoneCatalogEntry,
  layer: LayerType,
  feedbackCount: number
): string {
  if (layer === "prc") {
    if (isParkId(zone.id)) return "#16a34a";
    if (zone.maxFloors >= 22) return "#c2593f";
    if (zone.maxFloors >= 18) return "#d97757";
    if (zone.maxFloors >= 15) return "#e29578";
    return "#d6d3d1";
  }
  if (layer === "landuse") {
    switch (zone.category) {
      case "park":
        return "#16a34a";
      case "office":
        return "#3b82f6";
      case "commercial":
        return "#f59e0b";
      case "mixed":
        return "#c2593f";
      case "residential":
        return "#0ea5e9";
    }
  }
  if (layer === "appraisal") {
    if (zone.estimatedAppraisalUfM2 === 0) return "#16a34a";
    if (zone.estimatedAppraisalUfM2 >= 135) return "#dc2626";
    if (zone.estimatedAppraisalUfM2 >= 120) return "#ea580c";
    if (zone.estimatedAppraisalUfM2 >= 105) return "#eab308";
    return "#38bdf8";
  }
  // participation layer
  if (feedbackCount >= 2) return "#c2593f";
  if (feedbackCount === 1) return "#e29578";
  return "#d6d3d1";
}

function ZoneBuildingBlock({
  zone,
  isSelected,
  isHighlighted,
  activeLayer,
  feedbackCount,
  simulationPreview,
  onSelect,
}: {
  zone: ZoneCatalogEntry;
  isSelected: boolean;
  isHighlighted: boolean;
  activeLayer: LayerType;
  feedbackCount: number;
  simulationPreview: SimulationPreviewState | null;
  onSelect: (id: string) => void;
}) {
  const [hovered, setHovered] = useState(false);

  const isPark = isParkId(zone.id);
  const [px, pz] = zone.position3D;
  const [fw, fd] = zone.footprint3D;

  const baseColor = getZoneColor(zone, activeLayer, feedbackCount);
  const currentHeight = isPark ? 0.18 : Math.max(0.9, zone.currentFloors * 0.24);

  const isSimulatedHere = Boolean(
    simulationPreview?.active && simulationPreview.zoneId === zone.id
  );

  const simColor =
    simulationPreview?.status === "violation"
      ? "#ef4444"
      : simulationPreview?.status === "warning"
        ? "#f59e0b"
        : "#10b981";

  const simHeight = isSimulatedHere
    ? Math.max(0.5, (simulationPreview?.floors || 1) * 0.24)
    : 0;
  const simMaxHeight = isSimulatedHere
    ? Math.max(0.4, (simulationPreview?.effectiveMaxFloors || 1) * 0.24)
    : 0;

  const emissiveColor = isSelected
    ? "#c2593f"
    : isHighlighted
      ? "#d97706"
      : hovered
        ? "#e29578"
        : "#000000";
  const emissiveIntensity = isSelected ? 0.38 : isHighlighted ? 0.42 : hovered ? 0.22 : 0;

  return (
    <group position={[px, 0, pz]}>
      {/* Lot / Block Base Pad */}
      <mesh
        position={[0, 0.04, 0]}
        receiveShadow
        onClick={(e: ThreeEvent<MouseEvent>) => {
          e.stopPropagation();
          onSelect(zone.id);
        }}
        onPointerOver={(e: ThreeEvent<PointerEvent>) => {
          e.stopPropagation();
          setHovered(true);
          document.body.style.cursor = "pointer";
        }}
        onPointerOut={() => {
          setHovered(false);
          document.body.style.cursor = "auto";
        }}
      >
        <boxGeometry args={[fw, 0.08, fd]} />
        <meshStandardMaterial
          color={isPark ? "#bbf7d0" : "#e7e5e4"}
          emissive={isSelected ? "#c2593f" : "#000000"}
          emissiveIntensity={isSelected ? 0.25 : 0}
          roughness={0.85}
        />
      </mesh>

      {isPark ? (
        /* Plaza Perú stylized park volume + tree clusters */
        <group>
          <mesh
            position={[0, 0.12, 0]}
            receiveShadow
            onClick={(e: ThreeEvent<MouseEvent>) => {
              e.stopPropagation();
              onSelect(zone.id);
            }}
            onPointerOver={(e: ThreeEvent<PointerEvent>) => {
              e.stopPropagation();
              setHovered(true);
              document.body.style.cursor = "pointer";
            }}
            onPointerOut={() => {
              setHovered(false);
              document.body.style.cursor = "auto";
            }}
          >
            <boxGeometry args={[fw - 0.3, 0.1, fd - 0.3]} />
            <meshStandardMaterial
              color={baseColor}
              emissive={emissiveColor}
              emissiveIntensity={emissiveIntensity}
              roughness={0.75}
            />
          </mesh>
          {[
            [-1.3, -1.5],
            [1.3, -1.4],
            [-1.2, 1.4],
            [1.4, 1.5],
            [0, 0],
          ].map(([tx, tz], idx) => (
            <mesh key={idx} position={[tx, 0.42, tz]} castShadow>
              <cylinderGeometry args={[0.25, 0.35, 0.55, 8]} />
              <meshStandardMaterial color="#34d399" roughness={0.6} />
            </mesh>
          ))}
        </group>
      ) : (
        /* Existing architectural massing (podium + main tower) */
        <group>
          {/* Commercial / ground-floor podium */}
          <mesh
            position={[0, 0.35, 0]}
            castShadow
            receiveShadow
            onClick={(e: ThreeEvent<MouseEvent>) => {
              e.stopPropagation();
              onSelect(zone.id);
            }}
            onPointerOver={(e: ThreeEvent<PointerEvent>) => {
              e.stopPropagation();
              setHovered(true);
              document.body.style.cursor = "pointer";
            }}
            onPointerOut={() => {
              setHovered(false);
              document.body.style.cursor = "auto";
            }}
          >
            <boxGeometry args={[fw * 0.9, 0.55, fd * 0.9]} />
            <meshStandardMaterial
              color={baseColor}
              emissive={emissiveColor}
              emissiveIntensity={emissiveIntensity * 0.8}
              roughness={0.45}
              metalness={0.2}
              transparent={isSimulatedHere}
              opacity={isSimulatedHere ? 0.25 : 0.92}
            />
          </mesh>

          {/* Main tower massing */}
          <mesh
            position={[0, 0.55 + (currentHeight - 0.55) / 2, 0]}
            castShadow
            receiveShadow
            onClick={(e: ThreeEvent<MouseEvent>) => {
              e.stopPropagation();
              onSelect(zone.id);
            }}
            onPointerOver={(e: ThreeEvent<PointerEvent>) => {
              e.stopPropagation();
              setHovered(true);
              document.body.style.cursor = "pointer";
            }}
            onPointerOut={() => {
              setHovered(false);
              document.body.style.cursor = "auto";
            }}
          >
            <boxGeometry
              args={[fw * 0.68, Math.max(0.4, currentHeight - 0.55), fd * 0.68]}
            />
            <meshStandardMaterial
              color={baseColor}
              emissive={emissiveColor}
              emissiveIntensity={emissiveIntensity}
              roughness={0.35}
              metalness={0.35}
              transparent={isSimulatedHere}
              opacity={isSimulatedHere ? 0.2 : 0.94}
            />
          </mesh>
        </group>
      )}

      {/* Live Simulated Project Volume + Normative Cap Plane */}
      {isSimulatedHere && (
        <group>
          <mesh position={[0, simHeight / 2 + 0.08, 0]} castShadow>
            <boxGeometry
              args={[
                fw * Math.sqrt((simulationPreview?.coveragePct || 50) / 100) * 0.85,
                simHeight,
                fd * Math.sqrt((simulationPreview?.coveragePct || 50) / 100) * 0.85,
              ]}
            />
            <meshStandardMaterial
              color={simColor}
              emissive={simColor}
              emissiveIntensity={0.35}
              roughness={0.25}
              metalness={0.2}
              transparent
              opacity={0.86}
            />
          </mesh>
          {!isPark && (
            <mesh position={[0, simMaxHeight + 0.08, 0]} rotation={[-Math.PI / 2, 0, 0]}>
              <planeGeometry args={[fw * 0.95, fd * 0.95]} />
              <meshBasicMaterial
                color="#fbbf24"
                transparent
                opacity={0.28}
                side={THREE.DoubleSide}
              />
            </mesh>
          )}
        </group>
      )}

      {/* Selection ring indicator */}
      {(isSelected || isHighlighted) && (
        <mesh position={[0, 0.09, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry
            args={[
              Math.max(fw, fd) * 0.56,
              Math.max(fw, fd) * 0.61,
              4,
            ]}
          />
          <meshBasicMaterial
            color={isSelected ? "#c2593f" : "#d97706"}
            transparent
            opacity={0.9}
            side={THREE.DoubleSide}
          />
        </mesh>
      )}

      {/* Floating zone label when selected or hovered */}
      {(isSelected || hovered) && (
        <Html
          position={[0, (isSimulatedHere ? Math.max(simHeight, currentHeight) : currentHeight) + 0.75, 0]}
          center
          distanceFactor={18}
          style={{ pointerEvents: "none" }}
        >
          <div className="whitespace-nowrap rounded-md border border-stone-200 bg-white/95 px-2.5 py-1 text-[11px] font-medium text-stone-900 shadow-md backdrop-blur-md">
            <span className="font-semibold text-stone-900">{zone.name}</span>
            <span className="ml-1.5 font-mono text-[10px] tabular-nums text-[#C2593F]">
              {isPark ? "AV-Parque" : `${zone.maxFloors}P máx`}
            </span>
          </div>
        </Html>
      )}
    </group>
  );
}

function ProceduralElGolfScene({
  zones,
  selectedZoneId,
  highlightedIds,
  activeLayer,
  feedbackItems,
  simulationPreview,
  onSelectZone,
}: Omit<
  CitySceneProps,
  | "selectedMeshName"
  | "selectedBuilding"
  | "selectionMode"
  | "glbUrl"
  | "sunHour"
  | "flyRequest"
  | "onMeshesDiscovered"
  | "onCatalogBuilt"
  | "onGlbError"
>) {
  const feedbackCountMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of feedbackItems) {
      map.set(item.zoneId, (map.get(item.zoneId) || 0) + 1);
    }
    return map;
  }, [feedbackItems]);

  return (
    <group>
      {/* Asphalt Quadrant Base */}
      <mesh position={[0, -0.02, 1.5]} receiveShadow>
        <boxGeometry args={[20, 0.04, 21]} />
        <meshStandardMaterial color="#e5e2da" roughness={0.95} />
      </mesh>

      {/* Key Street Labels */}
      {[
        { label: "Av. Isidora Goyenechea", pos: [0.5, 0.15, -2.85] as [number, number, number] },
        { label: "Don Carlos", pos: [0.5, 0.15, 2.35] as [number, number, number] },
        { label: "Av. Apoquindo · Metro El Golf", pos: [0.5, 0.15, 6.65] as [number, number, number] },
        { label: "Carmencita", pos: [-2.65, 0.15, 0] as [number, number, number] },
        { label: "Augusto Leguía Norte", pos: [2.85, 0.15, 0] as [number, number, number] },
      ].map((st) => (
        <Html key={st.label} position={st.pos} center distanceFactor={22} style={{ pointerEvents: "none" }}>
          <span className="whitespace-nowrap rounded border border-stone-200 bg-white/90 px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-wider text-stone-600 shadow-sm">
            {st.label}
          </span>
        </Html>
      ))}

      {zones.map((zone) => (
        <ZoneBuildingBlock
          key={zone.id}
          zone={zone}
          isSelected={selectedZoneId === zone.id}
          isHighlighted={highlightedIds.includes(zone.id)}
          activeLayer={activeLayer}
          feedbackCount={feedbackCountMap.get(zone.id) || 0}
          simulationPreview={simulationPreview}
          onSelect={(id) => onSelectZone(id)}
        />
      ))}
    </group>
  );
}

function getMeshBuildingMeta(mesh: THREE.Mesh): BuildingMetadata | null {
  let cur: THREE.Object3D | null = mesh;
  while (cur) {
    if (cur.userData?.buildingMeta) {
      return cur.userData.buildingMeta as BuildingMetadata;
    }
    cur = cur.parent;
  }
  return null;
}

function getTargetIdForMesh(
  mesh: THREE.Mesh,
  root: THREE.Object3D,
  selectionMode: SelectionMode
): string {
  const meta = getMeshBuildingMeta(mesh);
  if (meta) {
    if (selectionMode === "block" && meta.parentZoneId) {
      return meta.parentZoneId;
    }
    return meta.buildingId;
  }
  const parent = mesh.parent;
  if (
    parent &&
    parent !== root &&
    parent.name &&
    !parent.name.startsWith("plaza_peru.osm_") &&
    !parent.name.startsWith("plaza_peruosm_")
  ) {
    return parent.name;
  }
  return mesh.name;
}

function findNearestCatalogZoneId(
  clickedId: string,
  meta: BuildingMetadata | null,
  boundsMap: Map<string, ZoneBounds>,
  zones: ZoneCatalogEntry[],
  fallbackZoneId: string
): string {
  if (meta?.parentZoneId) {
    const byParent = zones.find((z) => normalizeGlbName(z.id) === normalizeGlbName(meta.parentZoneId!));
    if (byParent) return byParent.id;
  }

  const normClicked = normalizeGlbName(clickedId);
  const exact = zones.find(
    (z) =>
      normalizeGlbName(z.id) === normClicked ||
      normClicked.includes(normalizeGlbName(z.id)) ||
      normalizeGlbName(z.id).includes(normClicked)
  );
  if (exact) return exact.id;

  const clickedBounds = boundsMap.get(clickedId);
  if (!clickedBounds) return fallbackZoneId;

  let bestId = fallbackZoneId;
  let bestDist = Infinity;

  for (const z of zones) {
    for (const [bName, bVal] of boundsMap.entries()) {
      if (normalizeGlbName(bName) === normalizeGlbName(z.id)) {
        const dx = clickedBounds.center.x - bVal.center.x;
        const dz = clickedBounds.center.z - bVal.center.z;
        const d2 = dx * dx + dz * dz;
        if (d2 < bestDist) {
          bestDist = d2;
          bestId = z.id;
        }
      }
    }
  }

  return bestId;
}

function findNearestZoneByPoint(
  x: number,
  z: number,
  zones: ZoneCatalogEntry[],
  fallbackZoneId: string
): ZoneCatalogEntry {
  const candidates = zones.filter((zone) => !isParkId(zone.id));
  const pool = candidates.length > 0 ? candidates : zones;
  let best = pool.find((zone) => zone.id === fallbackZoneId) || pool[0];
  let bestDist = Infinity;

  for (const zone of pool) {
    const dx = x - zone.position3D[0];
    const dz = z - zone.position3D[1];
    const dist2 = dx * dx + dz * dz;
    if (dist2 < bestDist) {
      bestDist = dist2;
      best = zone;
    }
  }

  return best;
}

function computeSantiagoSunPosition(hour: number): [number, number, number] {
  const clamped = Math.max(8, Math.min(19, hour));
  const t = (clamped - 8) / 11;
  const angle = t * Math.PI;
  // East (+X) in morning -> high North (-Z) at noon (Southern Hemisphere) -> West (-X) in evening
  const x = Math.cos(angle) * 24;
  const y = Math.max(5.5, Math.sin(angle) * 26);
  const z = -8 - Math.sin(angle) * 6;
  return [x, y, z];
}

function CameraRig({
  focusPoint,
  focusNonce,
}: {
  focusPoint: THREE.Vector3 | null;
  focusNonce: number;
}) {
  const controlsRef = useRef<ComponentRef<typeof OrbitControls>>(null);
  const { camera } = useThree();
  const animatingRef = useRef(false);
  const desiredTargetRef = useRef(new THREE.Vector3());
  const desiredCamPosRef = useRef(new THREE.Vector3());

  useEffect(() => {
    if (!focusPoint || focusNonce === 0) return;
    desiredTargetRef.current.copy(focusPoint);
    desiredCamPosRef.current.set(
      focusPoint.x + 7.5,
      Math.max(7.5, focusPoint.y + 7.5),
      focusPoint.z + 7.5
    );
    animatingRef.current = true;
  }, [focusPoint, focusNonce]);

  useFrame((_, delta) => {
    if (!animatingRef.current || !controlsRef.current) return;
    const step = 1 - Math.exp(-5.5 * delta);
    controlsRef.current.target.lerp(desiredTargetRef.current, step);
    camera.position.lerp(desiredCamPosRef.current, step);
    controlsRef.current.update();

    if (
      controlsRef.current.target.distanceTo(desiredTargetRef.current) < 0.12 &&
      camera.position.distanceTo(desiredCamPosRef.current) < 0.25
    ) {
      animatingRef.current = false;
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.08}
      maxPolarAngle={Math.PI / 2.08}
      minDistance={4.5}
      maxDistance={42}
      onStart={() => {
        animatingRef.current = false;
      }}
    />
  );
}

interface ZoneBounds {
  center: THREE.Vector3;
  size: THREE.Vector3;
  topY: number;
}

function ExternalGlbModel({
  url,
  zones,
  selectedZoneId,
  selectedMeshName,
  selectedBuilding,
  selectionMode,
  highlightedIds,
  activeLayer,
  feedbackItems,
  simulationPreview,
  flyRequest,
  onSelectMesh,
  onMeshesDiscovered,
  onCatalogBuilt,
  onFocusPoint,
  onGlbError,
}: {
  url: string;
  zones: ZoneCatalogEntry[];
  selectedZoneId: string;
  selectedMeshName: string | null;
  selectedBuilding: SelectedBuildingInfo | null;
  selectionMode: SelectionMode;
  highlightedIds: string[];
  activeLayer: LayerType;
  feedbackItems: FeedbackEntry[];
  simulationPreview: SimulationPreviewState | null;
  flyRequest: { targetId: string; nonce: number } | null;
  onSelectMesh: (
    zoneId: string,
    targetId: string,
    buildingInfo: SelectedBuildingInfo | null
  ) => void;
  onMeshesDiscovered: (names: string[]) => void;
  onCatalogBuilt?: (items: SelectedBuildingInfo[]) => void;
  onFocusPoint: (point: THREE.Vector3, nonce: number) => void;
  onGlbError: (message: string) => void;
}) {
  const [scene, setScene] = useState<THREE.Group | null>(null);
  const [hoveredTargetId, setHoveredTargetId] = useState<string | null>(null);
  const [scaleFactor, setScaleFactor] = useState(0.05);
  const [objectBounds, setObjectBounds] = useState<Map<string, ZoneBounds>>(new Map());
  const [metaByTargetId, setMetaByTargetId] = useState<Map<string, BuildingMetadata>>(new Map());
  const lotEdgesGeo = useMemo(
    () => new THREE.EdgesGeometry(new THREE.BoxGeometry(1.82, 0.06, 1.82)),
    []
  );
  const originalMatState = useRef<
    Map<THREE.MeshStandardMaterial, { color: THREE.Color; transparent: boolean; opacity: number }>
  >(new Map());
  const glbTransformRef = useRef<{
    scale: number;
    posX: number;
    posZ: number;
    isNunoa: boolean;
    plazaNunoaCenter: THREE.Vector3 | null;
  } | null>(null);
  const onMeshesDiscoveredRef = useRef(onMeshesDiscovered);
  const onCatalogBuiltRef = useRef(onCatalogBuilt);
  const onFocusPointRef = useRef(onFocusPoint);
  const onGlbErrorRef = useRef(onGlbError);

  useEffect(() => {
    onMeshesDiscoveredRef.current = onMeshesDiscovered;
    onCatalogBuiltRef.current = onCatalogBuilt;
    onFocusPointRef.current = onFocusPoint;
    onGlbErrorRef.current = onGlbError;
  }, [onMeshesDiscovered, onCatalogBuilt, onFocusPoint, onGlbError]);

  const feedbackCountMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of feedbackItems) {
      map.set(item.zoneId, (map.get(item.zoneId) || 0) + 1);
    }
    return map;
  }, [feedbackItems]);

  const zoneById = useMemo(() => {
    const map = new Map<string, ZoneCatalogEntry>();
    for (const z of zones) {
      map.set(normalizeGlbName(z.id), z);
    }
    return map;
  }, [zones]);

  useEffect(() => {
    let cancelled = false;
    const loader = new GLTFLoader();
    originalMatState.current.clear();

    loader.load(
      url,
      (gltf) => {
        if (cancelled) return;
        const root = gltf.scene;

        // Split merged Blender blocks into individual buildings BEFORE normalization scaling
        const splitMetas = splitMergedGlbBuildings(root);
        const plazaNunoaObj = root.getObjectByName("plaza_nunoa");
        let plazaNunoaCenter: THREE.Vector3 | null = null;
        if (plazaNunoaObj) {
          const pBox = new THREE.Box3().setFromObject(plazaNunoaObj);
          plazaNunoaCenter = new THREE.Vector3();
          pBox.getCenter(plazaNunoaCenter);
        }
        const metaLookup = new Map<string, BuildingMetadata>();
        for (const m of splitMetas) {
          metaLookup.set(m.buildingId, m);
        }
        // Also store block-level container metadata for block selection mode
        root.traverse((obj) => {
          if (obj.userData?.buildingMeta) {
            const bm = obj.userData.buildingMeta as BuildingMetadata;
            if (!metaLookup.has(bm.buildingId)) {
              metaLookup.set(bm.buildingId, bm);
            }
          }
        });

        const buildingsBox = new THREE.Box3();
        const fallbackBox = new THREE.Box3().setFromObject(root);
        let hasBuildingBox = false;
        const discoveredNames: string[] = [];

        root.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh && !obj.userData?.isEdgeLine) {
            const mesh = obj as THREE.Mesh;
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            const bId = getTargetIdForMesh(mesh, root, "building");
            if (isMeshInteractive(mesh)) {
              const cloneAndStyle = (mat: THREE.Material): THREE.Material => {
                const cloned = mat.clone();
                if (cloned instanceof THREE.MeshStandardMaterial) {
                  // Replace default Blosm brownish wall/roof with clean architectural alabaster/stone
                  const matName = (cloned.name || "").toLowerCase();
                  if (matName.includes("wall")) {
                    cloned.color.set("#f5f4f0");
                    cloned.roughness = 0.65;
                    cloned.metalness = 0.05;
                  } else if (matName.includes("roof")) {
                    cloned.color.set("#e2dfd7");
                    cloned.roughness = 0.72;
                    cloned.metalness = 0.08;
                  } else if (matName.includes("plaza_nunoa") || matName.includes("cesped")) {
                    cloned.color.set("#4ade80");
                    cloned.roughness = 0.85;
                  }
                  originalMatState.current.set(cloned, {
                    color: cloned.color.clone(),
                    transparent: cloned.transparent,
                    opacity: cloned.opacity,
                  });
                }
                return cloned;
              };
              mesh.material = Array.isArray(mesh.material)
                ? mesh.material.map(cloneAndStyle)
                : cloneAndStyle(mesh.material);

              discoveredNames.push(bId);
              const meshBox = new THREE.Box3().setFromObject(mesh);
              buildingsBox.union(meshBox);
              hasBuildingBox = true;
            } else if (mesh.visible) {
              // Soften non-interactive GLB roads, paths, vegetation, and ground to match the warm architectural palette
              mesh.castShadow = false;
              mesh.receiveShadow = true;
              const lowerTarget = `${bId} ${mesh.name}`.toLowerCase();
              const rawMats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
              const matNames = rawMats.map((m) => (m?.name || "").toLowerCase());
              const isVegetation = matNames.some((mn) => mn === "vegetation");
              const isRoad =
                matNames.some((mn) => mn.startsWith("roads_")) ||
                lowerTarget.includes("road") ||
                lowerTarget.includes("calle") ||
                lowerTarget.includes("irarrázaval") ||
                lowerTarget.includes("almeyda") ||
                lowerTarget.includes("johow") ||
                lowerTarget.includes("brown") ||
                lowerTarget.includes("washington") ||
                lowerTarget.includes("salas") ||
                lowerTarget.includes("trucco");
              const isPath =
                matNames.some((mn) => mn.startsWith("paths_")) ||
                lowerTarget.includes("path") ||
                lowerTarget.includes("pista");

              if (isVegetation) {
                mesh.position.y += 0.06;
              } else if (isPath) {
                mesh.position.y += 0.04;
              } else if (isRoad) {
                mesh.position.y += 0.02;
              }

              const groundColor = isVegetation
                ? "#86b68f"
                : isRoad
                  ? "#d6d3cb"
                  : isPath
                    ? "#e4e0d8"
                    : "#ece9e1";

              const styleGround = (mat: THREE.Material): THREE.Material => {
                const cloned = mat.clone();
                if (cloned instanceof THREE.MeshStandardMaterial) {
                  cloned.color.set(groundColor);
                  cloned.roughness = isVegetation ? 0.88 : 0.92;
                  cloned.metalness = 0.02;
                }
                return cloned;
              };
              mesh.material = Array.isArray(mesh.material)
                ? mesh.material.map(styleGround)
                : styleGround(mesh.material);
            }
          }
        });

        const refBox = hasBuildingBox ? buildingsBox : fallbackBox;
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        refBox.getSize(size);
        refBox.getCenter(center);

        const maxDim = Math.max(size.x, size.z, 1);
        const computedScale = 20 / maxDim;

        root.scale.setScalar(computedScale);
        root.position.set(
          -center.x * computedScale,
          -refBox.min.y * computedScale,
          -center.z * computedScale
        );
        root.updateMatrixWorld(true);
        glbTransformRef.current = {
          scale: computedScale,
          posX: root.position.x,
          posZ: root.position.z,
          isNunoa: Boolean(plazaNunoaObj),
          plazaNunoaCenter,
        };

        // Record normalized scene-space bounds for BOTH individual buildings AND block IDs
        const boundsMap = new Map<string, ZoneBounds>();
        const addBoxToMap = (key: string, mBox: THREE.Box3) => {
          const existing = boundsMap.get(key);
          if (existing) {
            const combined = new THREE.Box3().setFromCenterAndSize(existing.center, existing.size);
            combined.union(mBox);
            const c = new THREE.Vector3();
            const s = new THREE.Vector3();
            combined.getCenter(c);
            combined.getSize(s);
            boundsMap.set(key, { center: c, size: s, topY: combined.max.y });
          } else {
            const c = new THREE.Vector3();
            const s = new THREE.Vector3();
            mBox.getCenter(c);
            mBox.getSize(s);
            boundsMap.set(key, { center: c, size: s, topY: mBox.max.y });
          }
        };

        root.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh && isMeshInteractive(obj as THREE.Mesh)) {
            const mesh = obj as THREE.Mesh;
            const bId = getTargetIdForMesh(mesh, root, "building");
            const blkId = getTargetIdForMesh(mesh, root, "block");

            const mBox = new THREE.Box3().setFromObject(mesh);
            addBoxToMap(bId, mBox);
            if (blkId !== bId) {
              addBoxToMap(blkId, mBox);
            }
          }
        });

        const defaultFallbackZone =
          zones.find((z) => !isParkId(z.id))?.id || zones[0]?.id || "manzana_isidora_norte";
        const enrichedCatalog: SelectedBuildingInfo[] = splitMetas.map((m) => {
          const resolvedParent =
            m.parentZoneId ||
            findNearestCatalogZoneId(
              m.buildingId,
              m,
              boundsMap,
              zones,
              defaultFallbackZone
            );
          const existingMeta = metaLookup.get(m.buildingId);
          if (existingMeta && !existingMeta.parentZoneId) {
            metaLookup.set(m.buildingId, {
              ...existingMeta,
              parentZoneId: resolvedParent,
            });
          }
          return {
            ...m,
            parentZoneId: resolvedParent,
          };
        });

        const byZone = new Map<string, SelectedBuildingInfo[]>();
        for (const item of enrichedCatalog) {
          const zid = item.parentZoneId;
          if (!zid) continue;
          const arr = byZone.get(zid);
          if (arr) {
            arr.push(item);
          } else {
            byZone.set(zid, [item]);
          }
        }
        for (const [zid, items] of byZone.entries()) {
          const catalogZone = zones.find((z) => normalizeGlbName(z.id) === normalizeGlbName(zid));
          const maxH = items.reduce((acc, b) => Math.max(acc, b.realHeightM), 0);
          const maxP = isParkId(zid)
            ? 0
            : items.reduce((acc, b) => Math.max(acc, b.estimatedFloors), 0);
          const sumFootprint = items.reduce((acc, b) => acc + b.footprintM2, 0);
          metaLookup.set(zid, {
            buildingId: zid,
            displayName: catalogZone?.name || metaLookup.get(zid)?.displayName || zid,
            parentZoneId: zid,
            realHeightM: Number(maxH.toFixed(1)),
            estimatedFloors: maxP,
            footprintM2: sumFootprint,
          });
        }

        setScaleFactor(computedScale);
        setObjectBounds(boundsMap);
        setMetaByTargetId(metaLookup);
        onMeshesDiscoveredRef.current(Array.from(new Set(discoveredNames)));
        onCatalogBuiltRef.current?.(enrichedCatalog);

        setScene(root);
      },
      undefined,
      (err) => {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : "No se pudo cargar el archivo .glb";
        onGlbErrorRef.current(msg);
      }
    );

    return () => {
      cancelled = true;
    };
  }, [url]);

  useEffect(() => {
    if (!flyRequest) return;
    const bounds = objectBounds.get(flyRequest.targetId);
    if (bounds) {
      onFocusPointRef.current(
        new THREE.Vector3(bounds.center.x, Math.min(bounds.topY * 0.45, 2), bounds.center.z),
        flyRequest.nonce
      );
    }
  }, [flyRequest, objectBounds]);

  useEffect(() => {
    if (!scene) return;
    const lowerHighlights = highlightedIds.map((id) => normalizeGlbName(id));
    const selectedMeshIsCatalog = selectedMeshName
      ? zoneById.has(normalizeGlbName(selectedMeshName))
      : false;

    scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh && isMeshInteractive(obj as THREE.Mesh)) {
        const mesh = obj as THREE.Mesh;
        const buildingId = getTargetIdForMesh(mesh, scene, "building");
        const blockId = getTargetIdForMesh(mesh, scene, "block");
        const activeId = selectionMode === "block" ? blockId : buildingId;

        const meta = metaByTargetId.get(buildingId) || getMeshBuildingMeta(mesh);
        const zoneLookupId = meta?.parentZoneId || blockId;
        const catalogZone = zoneById.get(normalizeGlbName(zoneLookupId));

        const activeNorm = normalizeGlbName(activeId);
        const blockNorm = normalizeGlbName(blockId);

        const isSelected = selectedMeshName
          ? normalizeGlbName(selectedMeshName) === activeNorm ||
            (selectionMode === "block" && normalizeGlbName(selectedZoneId) === blockNorm) ||
            (selectedMeshIsCatalog && Boolean(catalogZone && catalogZone.id === selectedZoneId))
          : Boolean(catalogZone && catalogZone.id === selectedZoneId);

        const isHighlighted = lowerHighlights.some(
          (h) =>
            activeNorm.includes(h) ||
            h.includes(activeNorm) ||
            blockNorm.includes(h) ||
            h.includes(blockNorm)
        );
        const isHovered = hoveredTargetId === activeId;
        const isSimulatedHere = Boolean(
          !selectedBuilding?.isVacantLot &&
            simulationPreview?.active &&
            (selectionMode === "building" && selectedMeshName && !selectedMeshIsCatalog
              ? normalizeGlbName(selectedMeshName) === activeNorm
              : Boolean(catalogZone && simulationPreview.zoneId === catalogZone.id))
        );

        const layerColor = catalogZone
          ? getZoneColor(
              catalogZone,
              activeLayer,
              feedbackCountMap.get(catalogZone.id) || 0
            )
          : null;

        const updateMat = (mat: THREE.Material) => {
          if (mat instanceof THREE.MeshStandardMaterial) {
            const orig = originalMatState.current.get(mat);
            if (orig) {
              mat.color.copy(orig.color);
              mat.transparent = orig.transparent;
              mat.opacity = orig.opacity;
            }
            if (layerColor && !isParkId(catalogZone?.id)) {
              mat.color.lerp(new THREE.Color(layerColor), 0.72);
            }
            if (isSimulatedHere) {
              mat.transparent = true;
              mat.opacity = 0.25;
            }
            if (isSelected) {
              mat.emissive.set("#c2593f");
              mat.emissiveIntensity = 0.42;
            } else if (isHighlighted) {
              mat.emissive.set("#d97706");
              mat.emissiveIntensity = 0.45;
            } else if (isHovered) {
              mat.emissive.set("#e29578");
              mat.emissiveIntensity = 0.25;
            } else {
              mat.emissive.set("#000000");
              mat.emissiveIntensity = 0;
            }
          }
        };

        if (Array.isArray(mesh.material)) {
          mesh.material.forEach(updateMat);
        } else {
          updateMat(mesh.material);
        }

        // Update crisp architectural edges attached to this mesh
        for (const child of mesh.children) {
          if (child.userData?.isEdgeLine && (child as THREE.LineSegments).isLineSegments) {
            const edgeMat = (child as THREE.LineSegments).material as THREE.LineBasicMaterial;
            if (isSelected) {
              edgeMat.color.set("#9a3412");
              edgeMat.opacity = 0.92;
            } else if (isHighlighted) {
              edgeMat.color.set("#b45309");
              edgeMat.opacity = 0.85;
            } else if (isHovered) {
              edgeMat.color.set("#c2593f");
              edgeMat.opacity = 0.7;
            } else {
              edgeMat.color.set("#78716c");
              edgeMat.opacity = 0.34;
            }
          }
        }
      }
    });
  }, [
    scene,
    selectedZoneId,
    selectedMeshName,
    selectedBuilding?.isVacantLot,
    selectionMode,
    highlightedIds,
    hoveredTargetId,
    activeLayer,
    zoneById,
    feedbackCountMap,
    simulationPreview,
  ]);

  if (!scene) {
    return (
      <Html center>
        <div className="rounded-lg border border-stone-200 bg-white/95 px-4 py-2 text-xs text-stone-700 shadow-sm">
          Cargando modelo 3D (.glb)...
        </div>
      </Html>
    );
  }

  const simTargetId =
    selectionMode === "building" &&
    selectedMeshName &&
    objectBounds.has(selectedMeshName)
      ? selectedMeshName
      : simulationPreview?.zoneId;

  const vacantLotPos = selectedBuilding?.isVacantLot ? selectedBuilding.lotPosition3D : undefined;

  const simBounds =
    simulationPreview?.active && vacantLotPos
      ? {
          center: new THREE.Vector3(vacantLotPos[0], 0, vacantLotPos[1]),
          size: new THREE.Vector3(1.8, 0.1, 1.8),
          topY: 0.08,
        }
      : simulationPreview?.active && simTargetId
        ? objectBounds.get(simTargetId)
        : undefined;
  const simColor =
    simulationPreview?.status === "violation"
      ? "#ef4444"
      : simulationPreview?.status === "warning"
        ? "#f59e0b"
        : "#10b981";
  const simHeight = simulationPreview
    ? Math.max(0.35, simulationPreview.floors * 3.5 * scaleFactor)
    : 0;
  const simMaxHeight = simulationPreview
    ? Math.max(0.3, simulationPreview.effectiveMaxFloors * 3.5 * scaleFactor)
    : 0;

  const activeLabelId = hoveredTargetId || selectedMeshName || selectedZoneId;
  const activeBounds = activeLabelId ? objectBounds.get(activeLabelId) : undefined;
  const activeMeta = activeLabelId ? metaByTargetId.get(activeLabelId) : undefined;
  const activeZone = activeLabelId ? zoneById.get(normalizeGlbName(activeLabelId)) : undefined;
  const linkedZone =
    activeZone ||
    (activeMeta?.parentZoneId ? zoneById.get(normalizeGlbName(activeMeta.parentZoneId)) : undefined) ||
    zoneById.get(normalizeGlbName(selectedZoneId));

  function pickInteractiveTarget(
    intersections: THREE.Intersection[]
  ): { targetId: string; meta: BuildingMetadata | null } | null {
    for (const hit of intersections) {
      const m = hit.object as THREE.Mesh;
      if (!m?.isMesh || !isMeshInteractive(m)) continue;
      const targetId = getTargetIdForMesh(m, scene!, selectionMode);
      return { targetId, meta: getMeshBuildingMeta(m) };
    }
    return null;
  }

  return (
    <group>
      <primitive
        object={scene}
        onClick={(e: ThreeEvent<MouseEvent>) => {
          if (selectionMode === "lot" || e.delta > 12) return;
          const picked = pickInteractiveTarget(e.intersections);
          if (!picked) return;
          e.stopPropagation();
          const targetZoneId = findNearestCatalogZoneId(
            picked.targetId,
            picked.meta,
            objectBounds,
            zones,
            selectedZoneId
          );
          const blockMeta =
            selectionMode === "block" ? metaByTargetId.get(targetZoneId) : undefined;
          const catalogZoneName = zoneById.get(normalizeGlbName(targetZoneId))?.name;
          const info: SelectedBuildingInfo | null = picked.meta
            ? selectionMode === "block"
              ? {
                  buildingId: picked.targetId,
                  displayName:
                    catalogZoneName ||
                    blockMeta?.displayName ||
                    picked.meta.displayName,
                  parentZoneId: targetZoneId,
                  realHeightM: blockMeta?.realHeightM ?? picked.meta.realHeightM,
                  estimatedFloors: blockMeta?.estimatedFloors ?? picked.meta.estimatedFloors,
                  footprintM2: blockMeta?.footprintM2 ?? picked.meta.footprintM2,
                }
              : {
                  buildingId: picked.targetId,
                  displayName: picked.meta.displayName,
                  parentZoneId: targetZoneId,
                  realHeightM: picked.meta.realHeightM,
                  estimatedFloors: picked.meta.estimatedFloors,
                  footprintM2: picked.meta.footprintM2,
                }
            : null;
          onSelectMesh(targetZoneId, picked.targetId, info);
        }}
        onPointerMove={(e: ThreeEvent<PointerEvent>) => {
          if (selectionMode === "lot") {
            if (hoveredTargetId !== null) setHoveredTargetId(null);
            return;
          }
          const picked = pickInteractiveTarget(e.intersections);
          if (!picked) {
            if (hoveredTargetId !== null) {
              setHoveredTargetId(null);
              document.body.style.cursor = "auto";
            }
            return;
          }
          e.stopPropagation();
          if (hoveredTargetId !== picked.targetId) {
            setHoveredTargetId(picked.targetId);
          }
          document.body.style.cursor = "pointer";
        }}
        onPointerOut={() => {
          if (selectionMode !== "lot") {
            setHoveredTargetId(null);
            document.body.style.cursor = "auto";
          }
        }}
      />

      {/* Interactive Vacant-Lot Placement Plane in 'Terreno' mode */}
      {selectionMode === "lot" && (
        <mesh
          rotation={[-Math.PI / 2, 0, 0]}
          position={[0, 0.03, 0]}
          onPointerMove={(e: ThreeEvent<PointerEvent>) => {
            e.stopPropagation();
            document.body.style.cursor = "crosshair";
          }}
          onPointerOut={() => {
            document.body.style.cursor = "auto";
          }}
          onClick={(e: ThreeEvent<MouseEvent>) => {
            if (e.delta > 12) return;
            e.stopPropagation();
            const tf = glbTransformRef.current;
            let nearest: ZoneCatalogEntry | undefined;
            if (tf) {
              const worldPoint = new THREE.Vector3(
                (e.point.x - tf.posX) / tf.scale,
                0,
                (e.point.z - tf.posZ) / tf.scale
              );
              const inferredId = tf.isNunoa
                ? inferNunoaSectorForPoint(worldPoint, tf.plazaNunoaCenter).zoneId
                : inferElGolfSectorForPoint(worldPoint);
              if (!isParkId(inferredId)) {
                nearest = zoneById.get(normalizeGlbName(inferredId));
              }
            }
            if (!nearest) {
              nearest = findNearestZoneByPoint(
                e.point.x,
                e.point.z,
                zones,
                selectedZoneId
              );
            }
            const info: SelectedBuildingInfo = {
              buildingId: "terreno_nuevo",
              displayName: `Terreno disponible · ${nearest.name}`,
              parentZoneId: nearest.id,
              realHeightM: 0,
              estimatedFloors: 0,
              footprintM2: 1200,
              isVacantLot: true,
              lotPosition3D: [Number(e.point.x.toFixed(2)), Number(e.point.z.toFixed(2))],
            };
            onSelectMesh(nearest.id, "terreno_nuevo", info);
          }}
        >
          <planeGeometry args={[36, 36]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
      )}

      {/* Vacant Lot Pad Marker */}
      {vacantLotPos && (
        <group position={[vacantLotPos[0], 0.04, vacantLotPos[1]]}>
          <mesh receiveShadow>
            <boxGeometry args={[1.8, 0.06, 1.8]} />
            <meshStandardMaterial
              color="#10b981"
              emissive="#059669"
              emissiveIntensity={0.22}
              transparent
              opacity={0.28}
              roughness={0.6}
            />
          </mesh>
          <lineSegments geometry={lotEdgesGeo}>
            <lineBasicMaterial color="#059669" transparent opacity={0.9} />
          </lineSegments>
          {!simulationPreview?.active && (
            <Html position={[0, 0.7, 0]} center distanceFactor={18} style={{ pointerEvents: "none" }}>
              <div className="whitespace-nowrap rounded-md border border-emerald-200 bg-white/95 px-2.5 py-1 text-[11px] font-medium text-stone-900 shadow-md backdrop-blur-md">
                <span className="font-semibold text-emerald-800">Terreno disponible</span>
                <span className="ml-1.5 font-mono text-[10px] tabular-nums text-stone-600">
                  · {(selectedBuilding?.footprintM2 || 1200).toLocaleString("es-CL")} m²
                  {linkedZone && !isParkId(linkedZone.id)
                    ? ` · Hasta ${linkedZone.maxFloors}P`
                    : ""}
                </span>
              </div>
            </Html>
          )}
        </group>
      )}

      {/* Live PRC Simulation Volume rendered on top of the selected building or block */}
      {simulationPreview?.active && simBounds && (
        <group position={[simBounds.center.x, 0, simBounds.center.z]}>
          <mesh position={[0, simHeight / 2, 0]} castShadow>
            <boxGeometry
              args={[
                Math.max(0.5, simBounds.size.x * Math.sqrt(simulationPreview.coveragePct / 100) * 0.85),
                simHeight,
                Math.max(0.5, simBounds.size.z * Math.sqrt(simulationPreview.coveragePct / 100) * 0.85),
              ]}
            />
            <meshStandardMaterial
              color={simColor}
              emissive={simColor}
              emissiveIntensity={0.35}
              roughness={0.25}
              transparent
              opacity={0.85}
            />
          </mesh>
          {!isParkId(simulationPreview.zoneId) && (
            <mesh position={[0, simMaxHeight, 0]} rotation={[-Math.PI / 2, 0, 0]}>
              <planeGeometry args={[simBounds.size.x * 1.1, simBounds.size.z * 1.1]} />
              <meshBasicMaterial
                color="#fbbf24"
                transparent
                opacity={0.35}
                side={THREE.DoubleSide}
              />
            </mesh>
          )}
        </group>
      )}

      {/* Floating tooltip over selected/hovered building or block */}
      {activeBounds && !(vacantLotPos && !hoveredTargetId) && (
        <Html
          position={[activeBounds.center.x, activeBounds.topY + 0.6, activeBounds.center.z]}
          center
          distanceFactor={18}
          style={{ pointerEvents: "none" }}
        >
          <div className="whitespace-nowrap rounded-md border border-stone-200 bg-white/95 px-2.5 py-1 text-[11px] font-medium text-stone-900 shadow-md backdrop-blur-md">
            <span className="font-semibold text-stone-900">
              {activeMeta?.displayName || activeZone?.name || activeLabelId.replace(/_/g, " ")}
            </span>
            {activeMeta && activeMeta.realHeightM > 0 && !isParkId(activeLabelId) && (
              <span className="ml-1.5 font-mono text-[10px] tabular-nums text-[#C2593F]">
                {activeMeta.realHeightM}m (~{activeMeta.estimatedFloors}P)
              </span>
            )}
            {linkedZone && (
              <span className="ml-1.5 font-mono text-[10px] tabular-nums text-stone-500">
                · {isParkId(linkedZone.id) ? "AV-Parque" : `${linkedZone.maxFloors}P PRC`}
              </span>
            )}
          </div>
        </Html>
      )}
    </group>
  );
}

export function CityScene(props: CitySceneProps) {
  const {
    zones,
    selectedZoneId,
    selectedMeshName,
    selectedBuilding,
    selectionMode,
    highlightedIds,
    activeLayer,
    feedbackItems,
    simulationPreview,
    glbUrl,
    sunHour,
    flyRequest,
    onSelectZone,
    onMeshesDiscovered,
    onCatalogBuilt,
    onGlbError,
  } = props;

  const selectedZone = zones.find((z) => z.id === selectedZoneId);
  const [focusState, setFocusState] = useState<{
    point: THREE.Vector3 | null;
    nonce: number;
  }>({ point: null, nonce: 0 });

  const sunPosition = useMemo(() => computeSantiagoSunPosition(sunHour), [sunHour]);

  return (
    <div className="relative h-full w-full bg-[#F2F0EA]">
      <CanvasErrorBoundary onErrorMsg={onGlbError}>
        <Canvas
          shadows
          dpr={[1, 2]}
          camera={{ position: [14, 13, 14], fov: 42, near: 0.1, far: 250 }}
        >
          <color attach="background" args={["#F2F0EA"]} />
          <fog attach="fog" args={["#F2F0EA", 28, 68]} />

          <ambientLight intensity={0.68} />
          <hemisphereLight args={["#fffbeb", "#d6d3d1", 0.55]} />
          <directionalLight
            position={sunPosition}
            intensity={1.45}
            color={sunHour <= 9.5 || sunHour >= 17.5 ? "#fde68a" : "#fffcf5"}
            castShadow
            shadow-mapSize={[2048, 2048]}
            shadow-bias={-0.0004}
            shadow-camera-left={-18}
            shadow-camera-right={18}
            shadow-camera-top={18}
            shadow-camera-bottom={-18}
            shadow-camera-near={1}
            shadow-camera-far={70}
          />
          <directionalLight position={[-12, 10, 14]} intensity={0.35} color="#fed7aa" />

          <Grid
            args={[40, 40]}
            position={[0, -0.04, 0]}
            cellSize={1}
            cellThickness={0.5}
            cellColor="#dedbd2"
            sectionSize={5}
            sectionThickness={1}
            sectionColor="#cbc6ba"
            fadeDistance={36}
            infiniteGrid
          />

          <Suspense fallback={null}>
            {glbUrl ? (
              <ExternalGlbModel
                url={glbUrl}
                zones={zones}
                selectedZoneId={selectedZoneId}
                selectedMeshName={selectedMeshName}
                selectedBuilding={selectedBuilding}
                selectionMode={selectionMode}
                highlightedIds={highlightedIds}
                activeLayer={activeLayer}
                feedbackItems={feedbackItems}
                simulationPreview={simulationPreview}
                flyRequest={flyRequest}
                onSelectMesh={(zoneId, targetId, info) => {
                  onSelectZone(zoneId, targetId, info);
                }}
                onMeshesDiscovered={onMeshesDiscovered}
                onCatalogBuilt={onCatalogBuilt}
                onFocusPoint={(point, nonce) => setFocusState({ point, nonce })}
                onGlbError={onGlbError}
              />
            ) : (
              <ProceduralElGolfScene
                zones={zones}
                selectedZoneId={selectedZoneId}
                highlightedIds={highlightedIds}
                activeLayer={activeLayer}
                feedbackItems={feedbackItems}
                simulationPreview={simulationPreview}
                onSelectZone={(id) => onSelectZone(id)}
              />
            )}
          </Suspense>

          <ContactShadows
            position={[0, -0.01, 0]}
            opacity={0.4}
            scale={32}
            blur={2}
            far={10}
          />
          <CameraRig focusPoint={focusState.point} focusNonce={focusState.nonce} />
        </Canvas>
      </CanvasErrorBoundary>

      {/* Bottom-left HUD Selection Pill */}
      <div className="pointer-events-none absolute bottom-4 left-4 flex flex-col gap-2">
        <div className="pointer-events-auto rounded-lg border border-stone-200/75 bg-white/85 px-3 py-1.5 shadow-[0_1px_3px_rgba(28,25,23,0.05)] backdrop-blur-md">
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-stone-900">
            <span>{selectedBuilding?.displayName || selectedZone?.name || "Sector El Golf"}</span>
            {selectedBuilding?.isVacantLot ? (
              <span className="font-mono text-[10px] tabular-nums text-emerald-700">
                {selectedBuilding.footprintM2.toLocaleString("es-CL")} m²
                {selectedZone && selectedZone.maxFloors > 0
                  ? ` · Hasta ${selectedZone.maxFloors}P`
                  : ""}
              </span>
            ) : (
              selectedBuilding &&
              selectedBuilding.realHeightM > 0 &&
              !isParkId(selectedBuilding.buildingId) && (
                <span className="font-mono text-[10px] tabular-nums text-stone-500">
                  {selectedBuilding.realHeightM}m · ~{selectedBuilding.estimatedFloors}P ·{" "}
                  {selectedBuilding.footprintM2}m²
                </span>
              )
            )}
          </div>
        </div>
      </div>

      {/* Bottom-right Active Layer Legend */}
      <div className="pointer-events-none absolute bottom-4 right-4 hidden rounded-lg border border-stone-200/75 bg-white/85 px-3 py-1.5 text-[10px] text-stone-600 shadow-[0_1px_3px_rgba(28,25,23,0.05)] backdrop-blur-md sm:block">
        {activeLayer === "prc" && (
          <div className="flex items-center gap-3">
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-emerald-600" /> Área Verde
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-stone-300" /> Media (≤12P)
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#e29578]" /> Alta (15–20P)
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#c2593f]" /> Eje Metro (24–26P)
            </span>
          </div>
        )}
        {activeLayer === "landuse" && (
          <div className="flex items-center gap-3">
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-emerald-600" /> Parque
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-blue-500" /> Oficinas
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#c2593f]" /> Mixto
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-sky-500" /> Residencial
            </span>
          </div>
        )}
        {activeLayer === "appraisal" && (
          <div className="flex items-center gap-3">
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-sky-400" /> &lt;105 UF/m²
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-yellow-500" /> 105–120
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-orange-600" /> 120–135
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-red-600" /> &gt;135 UF/m²
            </span>
          </div>
        )}
        {activeLayer === "participation" && (
          <div className="flex items-center gap-3">
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-stone-300" /> 0 aportes
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#e29578]" /> 1 aporte
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#c2593f]" /> 2+ aportes vecinos
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
