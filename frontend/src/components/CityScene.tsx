import React, { Component, ReactNode, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Canvas, ThreeEvent } from "@react-three/fiber";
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
  isNonInteractiveGlbName,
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
  onSelectZone: (
    zoneId: string,
    meshName?: string,
    buildingInfo?: SelectedBuildingInfo | null
  ) => void;
  onMeshesDiscovered: (names: string[]) => void;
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
        <div className="flex h-full w-full items-center justify-center bg-zinc-950 p-6 text-center">
          <div className="max-w-md rounded-xl border border-red-500/30 bg-red-950/30 p-5">
            <p className="text-sm font-semibold text-red-300">Error en el visor 3D</p>
            <p className="mt-1 text-xs text-zinc-400">{this.state.message}</p>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, message: "" })}
              className="mt-3 rounded-lg bg-zinc-800 px-3 py-1.5 text-xs text-zinc-200 hover:bg-zinc-700"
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
    if (zone.id === "plaza_peru") return "#10b981";
    if (zone.maxFloors >= 22) return "#8b5cf6";
    if (zone.maxFloors >= 18) return "#6366f1";
    if (zone.maxFloors >= 15) return "#3b82f6";
    return "#38bdf8";
  }
  if (layer === "landuse") {
    switch (zone.category) {
      case "park":
        return "#10b981";
      case "office":
        return "#6366f1";
      case "commercial":
        return "#f59e0b";
      case "mixed":
        return "#a855f7";
      case "residential":
        return "#0ea5e9";
    }
  }
  if (layer === "appraisal") {
    if (zone.estimatedAppraisalUfM2 === 0) return "#10b981";
    if (zone.estimatedAppraisalUfM2 >= 135) return "#f43f5e";
    if (zone.estimatedAppraisalUfM2 >= 120) return "#f97316";
    if (zone.estimatedAppraisalUfM2 >= 105) return "#eab308";
    return "#38bdf8";
  }
  // participation layer
  if (feedbackCount >= 2) return "#ec4899";
  if (feedbackCount === 1) return "#a855f7";
  return "#3f3f46";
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

  const isPark = zone.id === "plaza_peru";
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
    ? "#7c3aed"
    : isHighlighted
      ? "#f59e0b"
      : hovered
        ? "#a78bfa"
        : "#000000";
  const emissiveIntensity = isSelected ? 0.55 : isHighlighted ? 0.5 : hovered ? 0.28 : 0;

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
          color={isPark ? "#064e3b" : "#1f2430"}
          emissive={isSelected ? "#5b21b6" : "#000000"}
          emissiveIntensity={isSelected ? 0.4 : 0}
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
            color={isSelected ? "#a78bfa" : "#f59e0b"}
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
          <div className="whitespace-nowrap rounded-md border border-white/15 bg-zinc-950/90 px-2.5 py-1 text-[11px] font-medium text-zinc-100 shadow-lg backdrop-blur-md">
            <span className="font-semibold text-violet-300">{zone.name}</span>
            <span className="ml-1.5 font-mono text-[10px] text-zinc-400">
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
  | "onMeshesDiscovered"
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
        <meshStandardMaterial color="#111318" roughness={0.95} />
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
          <span className="whitespace-nowrap rounded bg-zinc-900/75 px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-wider text-zinc-400">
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
  selectionMode,
  highlightedIds,
  activeLayer,
  feedbackItems,
  simulationPreview,
  onSelectMesh,
  onMeshesDiscovered,
  onGlbError,
}: {
  url: string;
  zones: ZoneCatalogEntry[];
  selectedZoneId: string;
  selectedMeshName: string | null;
  selectionMode: SelectionMode;
  highlightedIds: string[];
  activeLayer: LayerType;
  feedbackItems: FeedbackEntry[];
  simulationPreview: SimulationPreviewState | null;
  onSelectMesh: (
    zoneId: string,
    targetId: string,
    buildingInfo: SelectedBuildingInfo | null
  ) => void;
  onMeshesDiscovered: (names: string[]) => void;
  onGlbError: (message: string) => void;
}) {
  const [scene, setScene] = useState<THREE.Group | null>(null);
  const [hoveredTargetId, setHoveredTargetId] = useState<string | null>(null);
  const [scaleFactor, setScaleFactor] = useState(0.05);
  const [objectBounds, setObjectBounds] = useState<Map<string, ZoneBounds>>(new Map());
  const [metaByTargetId, setMetaByTargetId] = useState<Map<string, BuildingMetadata>>(new Map());
  const originalMatState = useRef<
    Map<THREE.MeshStandardMaterial, { color: THREE.Color; transparent: boolean; opacity: number }>
  >(new Map());
  const onMeshesDiscoveredRef = useRef(onMeshesDiscovered);
  const onGlbErrorRef = useRef(onGlbError);

  useEffect(() => {
    onMeshesDiscoveredRef.current = onMeshesDiscovered;
    onGlbErrorRef.current = onGlbError;
  }, [onMeshesDiscovered, onGlbError]);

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
            if (!isNonInteractiveGlbName(bId) && !isNonInteractiveGlbName(mesh.name)) {
              const cloneAndStyle = (mat: THREE.Material): THREE.Material => {
                const cloned = mat.clone();
                if (cloned instanceof THREE.MeshStandardMaterial) {
                  // Replace default Blosm brownish wall/roof with clean architectural slate
                  const matName = (cloned.name || "").toLowerCase();
                  if (matName.includes("wall")) {
                    cloned.color.set("#64748b");
                    cloned.roughness = 0.58;
                    cloned.metalness = 0.15;
                  } else if (matName.includes("roof")) {
                    cloned.color.set("#475569");
                    cloned.roughness = 0.65;
                    cloned.metalness = 0.18;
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
          -fallbackBox.min.y * computedScale,
          -center.z * computedScale
        );
        root.updateMatrixWorld(true);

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
          if ((obj as THREE.Mesh).isMesh && !obj.userData?.isEdgeLine) {
            const mesh = obj as THREE.Mesh;
            const bId = getTargetIdForMesh(mesh, root, "building");
            const blkId = getTargetIdForMesh(mesh, root, "block");
            if (isNonInteractiveGlbName(bId) || isNonInteractiveGlbName(mesh.name)) return;

            const mBox = new THREE.Box3().setFromObject(mesh);
            addBoxToMap(bId, mBox);
            if (blkId !== bId) {
              addBoxToMap(blkId, mBox);
            }
          }
        });

        setScaleFactor(computedScale);
        setObjectBounds(boundsMap);
        setMetaByTargetId(metaLookup);
        onMeshesDiscoveredRef.current(Array.from(new Set(discoveredNames)));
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
    if (!scene) return;
    const lowerHighlights = highlightedIds.map((id) => normalizeGlbName(id));
    const selectedMeshIsCatalog = selectedMeshName
      ? zoneById.has(normalizeGlbName(selectedMeshName))
      : false;

    scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh && !obj.userData?.isEdgeLine) {
        const mesh = obj as THREE.Mesh;
        const buildingId = getTargetIdForMesh(mesh, scene, "building");
        const blockId = getTargetIdForMesh(mesh, scene, "block");
        const activeId = selectionMode === "block" ? blockId : buildingId;
        if (isNonInteractiveGlbName(activeId) || isNonInteractiveGlbName(mesh.name)) return;

        const meta = getMeshBuildingMeta(mesh);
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
          simulationPreview?.active &&
            catalogZone &&
            simulationPreview.zoneId === catalogZone.id &&
            (selectionMode === "block" ||
              !selectedMeshName ||
              normalizeGlbName(selectedMeshName) === activeNorm ||
              selectedMeshIsCatalog)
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
            if (layerColor && catalogZone?.id !== "plaza_peru") {
              mat.color.lerp(new THREE.Color(layerColor), 0.72);
            }
            if (isSimulatedHere) {
              mat.transparent = true;
              mat.opacity = 0.25;
            }
            if (isSelected) {
              mat.emissive.set("#7c3aed");
              mat.emissiveIntensity = 0.62;
            } else if (isHighlighted) {
              mat.emissive.set("#f59e0b");
              mat.emissiveIntensity = 0.55;
            } else if (isHovered) {
              mat.emissive.set("#a78bfa");
              mat.emissiveIntensity = 0.35;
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
              edgeMat.color.set("#c4b5fd");
              edgeMat.opacity = 0.92;
            } else if (isHighlighted) {
              edgeMat.color.set("#fbbf24");
              edgeMat.opacity = 0.85;
            } else if (isHovered) {
              edgeMat.color.set("#a78bfa");
              edgeMat.opacity = 0.68;
            } else {
              edgeMat.color.set("#94a3b8");
              edgeMat.opacity = 0.22;
            }
          }
        }
      }
    });
  }, [
    scene,
    selectedZoneId,
    selectedMeshName,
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
        <div className="rounded-lg border border-white/15 bg-zinc-950/90 px-4 py-2 text-xs text-zinc-300">
          Cargando modelo 3D (.glb)...
        </div>
      </Html>
    );
  }

  const simTargetId =
    selectionMode === "building" &&
    selectedMeshName &&
    objectBounds.has(selectedMeshName) &&
    metaByTargetId.get(selectedMeshName)?.parentZoneId === simulationPreview?.zoneId
      ? selectedMeshName
      : simulationPreview?.zoneId;

  const simBounds =
    simulationPreview?.active && simTargetId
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
      if (!m?.isMesh || m.userData?.isEdgeLine) continue;
      const targetId = getTargetIdForMesh(m, scene!, selectionMode);
      if (!isNonInteractiveGlbName(targetId) && !isNonInteractiveGlbName(m.name)) {
        return { targetId, meta: getMeshBuildingMeta(m) };
      }
    }
    return null;
  }

  return (
    <group>
      <primitive
        object={scene}
        onClick={(e: ThreeEvent<MouseEvent>) => {
          if (e.delta > 12) return;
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
          const info: SelectedBuildingInfo | null = picked.meta
            ? {
                buildingId: picked.targetId,
                displayName:
                  selectionMode === "block" && picked.meta.parentZoneId
                    ? metaByTargetId.get(picked.meta.parentZoneId)?.displayName ||
                      picked.meta.displayName
                    : picked.meta.displayName,
                parentZoneId: picked.meta.parentZoneId,
                realHeightM: picked.meta.realHeightM,
                estimatedFloors: picked.meta.estimatedFloors,
                footprintM2: picked.meta.footprintM2,
              }
            : null;
          onSelectMesh(targetZoneId, picked.targetId, info);
        }}
        onPointerMove={(e: ThreeEvent<PointerEvent>) => {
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
          setHoveredTargetId(null);
          document.body.style.cursor = "auto";
        }}
      />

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
          {simulationPreview.zoneId !== "plaza_peru" && (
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
      {activeBounds && (
        <Html
          position={[activeBounds.center.x, activeBounds.topY + 0.6, activeBounds.center.z]}
          center
          distanceFactor={18}
          style={{ pointerEvents: "none" }}
        >
          <div className="whitespace-nowrap rounded-md border border-white/15 bg-zinc-950/90 px-2.5 py-1 text-[11px] font-medium text-zinc-100 shadow-lg backdrop-blur-md">
            <span className="font-semibold text-violet-300">
              {activeMeta?.displayName || activeZone?.name || activeLabelId.replace(/_/g, " ")}
            </span>
            {activeMeta && activeMeta.realHeightM > 0 && activeLabelId !== "plaza_peru" && (
              <span className="ml-1.5 font-mono text-[10px] text-emerald-300">
                {activeMeta.realHeightM}m (~{activeMeta.estimatedFloors}P)
              </span>
            )}
            {linkedZone && (
              <span className="ml-1.5 font-mono text-[10px] text-zinc-400">
                · {linkedZone.id === "plaza_peru" ? "AV-Parque" : `${linkedZone.maxFloors}P PRC`}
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
    onSelectZone,
    onMeshesDiscovered,
    onGlbError,
  } = props;

  const selectedZone = zones.find((z) => z.id === selectedZoneId);

  return (
    <div className="relative h-full w-full bg-[#09090b]">
      <CanvasErrorBoundary onErrorMsg={onGlbError}>
        <Canvas
          shadows
          dpr={[1, 2]}
          camera={{ position: [14, 13, 14], fov: 42, near: 0.1, far: 250 }}
        >
          <color attach="background" args={["#09090b"]} />
          <fog attach="fog" args={["#09090b", 26, 65]} />

          <ambientLight intensity={0.45} />
          <hemisphereLight args={["#dbeafe", "#18181b", 0.55]} />
          <directionalLight
            position={[15, 22, 12]}
            intensity={1.35}
            castShadow
            shadow-mapSize={[1024, 1024]}
          />
          <directionalLight position={[-12, 10, -14]} intensity={0.4} color="#8b5cf6" />

          <Grid
            args={[40, 40]}
            position={[0, -0.04, 0]}
            cellSize={1}
            cellThickness={0.5}
            cellColor="#1e1e26"
            sectionSize={5}
            sectionThickness={1}
            sectionColor="#2e2e3d"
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
                selectionMode={selectionMode}
                highlightedIds={highlightedIds}
                activeLayer={activeLayer}
                feedbackItems={feedbackItems}
                simulationPreview={simulationPreview}
                onSelectMesh={(zoneId, targetId, info) => {
                  onSelectZone(zoneId, targetId, info);
                }}
                onMeshesDiscovered={onMeshesDiscovered}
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
            opacity={0.45}
            scale={32}
            blur={2}
            far={10}
          />
          <OrbitControls
            makeDefault
            enableDamping
            dampingFactor={0.08}
            maxPolarAngle={Math.PI / 2.08}
            minDistance={5}
            maxDistance={42}
          />
        </Canvas>
      </CanvasErrorBoundary>

      {/* Bottom-left HUD Legend & Selection Pill */}
      <div className="pointer-events-none absolute bottom-4 left-4 flex flex-col gap-2">
        <div className="pointer-events-auto rounded-xl border border-white/10 bg-zinc-950/85 px-3.5 py-2.5 backdrop-blur-md">
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-zinc-200">
            <span className="h-2 w-2 rounded-full bg-violet-500" />
            <span>{selectedBuilding?.displayName || selectedZone?.name || "Sector El Golf"}</span>
            {selectedBuilding && selectedBuilding.realHeightM > 0 && selectedBuilding.buildingId !== "plaza_peru" && (
              <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] text-emerald-300">
                {selectedBuilding.realHeightM}m · ~{selectedBuilding.estimatedFloors}P · {selectedBuilding.footprintM2}m²
              </span>
            )}
          </div>
          <p className="mt-1 text-[11px] text-zinc-400">
            Modo: {selectionMode === "building" ? "Por Edificio" : "Por Manzana"} · Arrastra para rotar · Rueda para zoom
          </p>
        </div>
      </div>

      {/* Bottom-right Active Layer Legend */}
      <div className="pointer-events-none absolute bottom-4 right-4 hidden rounded-xl border border-white/10 bg-zinc-950/85 px-3 py-2 text-[11px] text-zinc-300 backdrop-blur-md sm:block">
        {activeLayer === "prc" && (
          <div className="flex items-center gap-3">
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" /> Área Verde
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-sky-400" /> Media (≤12P)
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-indigo-500" /> Alta (15–20P)
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-violet-500" /> Eje Metro (24–26P)
            </span>
          </div>
        )}
        {activeLayer === "landuse" && (
          <div className="flex items-center gap-3">
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" /> Parque
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-indigo-500" /> Oficinas
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-purple-500" /> Mixto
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
              <span className="h-2.5 w-2.5 rounded-sm bg-orange-500" /> 120–135
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-rose-500" /> &gt;135 UF/m²
            </span>
          </div>
        )}
        {activeLayer === "participation" && (
          <div className="flex items-center gap-3">
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-zinc-700" /> 0 aportes
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-purple-500" /> 1 aporte
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-pink-500" /> 2+ aportes vecinos
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
