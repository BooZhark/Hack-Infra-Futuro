import { useEffect, useMemo, useRef, useState } from "react";
import { ThreeEvent } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import { SceneLoader } from "./SceneLoader";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import {
  FeedbackEntry,
  LayerType,
  SelectedBuildingInfo,
  SelectionMode,
  SimulationPreviewState,
  ZoneCatalogEntry,
} from "../../types";
import {
  BuildingMetadata,
  inferElGolfSectorForPoint,
  inferNunoaSectorForPoint,
  isMeshInteractive,
  isParkId,
  normalizeGlbName,
  splitMergedGlbBuildings,
} from "../../utils/glbProcessor";
import {
  ZoneBounds,
  disposeObject3D,
  findNearestCatalogZoneId,
  findNearestZoneByPoint,
  getMeshBuildingMeta,
  getTargetIdForMesh,
  getZoneColor,
} from "./sceneHelpers";

interface ExternalGlbModelProps {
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
}

function enrichCatalogWithZones(
  splitMetas: BuildingMetadata[],
  baseMetaLookup: Map<string, BuildingMetadata>,
  boundsMap: Map<string, ZoneBounds>,
  zones: ZoneCatalogEntry[]
): {
  enrichedCatalog: SelectedBuildingInfo[];
  metaLookup: Map<string, BuildingMetadata>;
} {
  const metaLookup = new Map(baseMetaLookup);
  const defaultFallbackZone =
    zones.find((z) => !isParkId(z.id))?.id || zones[0]?.id || "manzana_isidora_norte";

  const enrichedCatalog: SelectedBuildingInfo[] = splitMetas.map((m) => {
    const resolvedParent =
      m.parentZoneId ||
      findNearestCatalogZoneId(m.buildingId, m, boundsMap, zones, defaultFallbackZone);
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

  return { enrichedCatalog, metaLookup };
}

export function ExternalGlbModel({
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
}: ExternalGlbModelProps) {
  const [scene, setScene] = useState<THREE.Group | null>(null);
  const [loadProgress, setLoadProgress] = useState<number | null>(null);
  const [hoveredTargetId, setHoveredTargetId] = useState<string | null>(null);
  const [scaleFactor, setScaleFactor] = useState(0.05);
  const [objectBounds, setObjectBounds] = useState<Map<string, ZoneBounds>>(new Map());
  const [metaByTargetId, setMetaByTargetId] = useState<Map<string, BuildingMetadata>>(new Map());
  const [lotEdgesGeo, setLotEdgesGeo] = useState<THREE.EdgesGeometry | null>(null);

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

  const loadedSceneRef = useRef<THREE.Group | null>(null);
  const splitMetasRef = useRef<BuildingMetadata[]>([]);
  const baseMetaLookupRef = useRef<Map<string, BuildingMetadata>>(new Map());
  const boundsMapRef = useRef<Map<string, ZoneBounds>>(new Map());

  const zonesRef = useRef(zones);
  const onMeshesDiscoveredRef = useRef(onMeshesDiscovered);
  const onCatalogBuiltRef = useRef(onCatalogBuilt);
  const onFocusPointRef = useRef(onFocusPoint);
  const onGlbErrorRef = useRef(onGlbError);

  useEffect(() => {
    zonesRef.current = zones;
    onMeshesDiscoveredRef.current = onMeshesDiscovered;
    onCatalogBuiltRef.current = onCatalogBuilt;
    onFocusPointRef.current = onFocusPoint;
    onGlbErrorRef.current = onGlbError;
  }, [zones, onMeshesDiscovered, onCatalogBuilt, onFocusPoint, onGlbError]);

  useEffect(() => {
    const boxGeo = new THREE.BoxGeometry(1.82, 0.06, 1.82);
    const edges = new THREE.EdgesGeometry(boxGeo);
    boxGeo.dispose();
    setLotEdgesGeo(edges);
    return () => {
      edges.dispose();
      document.body.style.cursor = "auto";
    };
  }, []);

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
    setScene(null);
    setLoadProgress(null);
    const loader = new GLTFLoader();
    originalMatState.current.clear();

    loader.load(
      url,
      (gltf) => {
        const root = gltf.scene;
        if (cancelled) {
          disposeObject3D(root);
          return;
        }

        // Split merged Blender blocks into individual buildings BEFORE normalization scaling
        const splitMetas = splitMergedGlbBuildings(root);
        const plazaNunoaObj = root.getObjectByName("plaza_nunoa");
        let plazaNunoaCenter: THREE.Vector3 | null = null;
        if (plazaNunoaObj) {
          const pBox = new THREE.Box3().setFromObject(plazaNunoaObj);
          plazaNunoaCenter = new THREE.Vector3();
          pBox.getCenter(plazaNunoaCenter);
        }
        const baseMetaLookup = new Map<string, BuildingMetadata>();
        for (const m of splitMetas) {
          baseMetaLookup.set(m.buildingId, m);
        }
        // Also store block-level container metadata for block selection mode
        root.traverse((obj) => {
          if (obj.userData?.buildingMeta) {
            const bm = obj.userData.buildingMeta as BuildingMetadata;
            if (!baseMetaLookup.has(bm.buildingId)) {
              baseMetaLookup.set(bm.buildingId, bm);
            }
          }
        });

        const buildingsBox = new THREE.Box3();
        const fallbackBox = new THREE.Box3().setFromObject(root);
        let hasBuildingBox = false;
        const discoveredNames: string[] = [];
        const origMatsToDispose = new Set<THREE.Material>();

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
              const prevMat = mesh.material;
              mesh.material = Array.isArray(prevMat)
                ? prevMat.map(cloneAndStyle)
                : cloneAndStyle(prevMat);
              if (Array.isArray(prevMat)) {
                prevMat.forEach((m) => m && origMatsToDispose.add(m));
              } else if (prevMat) {
                origMatsToDispose.add(prevMat);
              }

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
              const prevMat = mesh.material;
              mesh.material = Array.isArray(prevMat)
                ? prevMat.map(styleGround)
                : styleGround(prevMat);
              if (Array.isArray(prevMat)) {
                prevMat.forEach((m) => m && origMatsToDispose.add(m));
              } else if (prevMat) {
                origMatsToDispose.add(prevMat);
              }
            }
          }
        });

        origMatsToDispose.forEach((m) => m.dispose());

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

        splitMetasRef.current = splitMetas;
        baseMetaLookupRef.current = baseMetaLookup;
        boundsMapRef.current = boundsMap;

        const { enrichedCatalog, metaLookup } = enrichCatalogWithZones(
          splitMetas,
          baseMetaLookup,
          boundsMap,
          zonesRef.current
        );

        if (loadedSceneRef.current && loadedSceneRef.current !== root) {
          disposeObject3D(loadedSceneRef.current);
        }
        loadedSceneRef.current = root;

        setScaleFactor(computedScale);
        setObjectBounds(boundsMap);
        setMetaByTargetId(metaLookup);
        onMeshesDiscoveredRef.current(Array.from(new Set(discoveredNames)));
        onCatalogBuiltRef.current?.(enrichedCatalog);

        setScene(root);
      },
      (evt) => {
        if (!cancelled && evt.lengthComputable && evt.total > 0) {
          setLoadProgress((evt.loaded / evt.total) * 100);
        }
      },
      (err) => {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : "No se pudo cargar el archivo .glb";
        onGlbErrorRef.current(msg);
      }
    );

    return () => {
      cancelled = true;
      if (loadedSceneRef.current) {
        disposeObject3D(loadedSceneRef.current);
        loadedSceneRef.current = null;
      }
    };
  }, [url]);

  // Re-enrich metadata if zones finish loading from /api/zones after the GLB has loaded
  useEffect(() => {
    if (!scene || zones.length === 0 || splitMetasRef.current.length === 0) return;
    const { enrichedCatalog, metaLookup } = enrichCatalogWithZones(
      splitMetasRef.current,
      baseMetaLookupRef.current,
      boundsMapRef.current,
      zones
    );
    setMetaByTargetId(metaLookup);
    onCatalogBuiltRef.current?.(enrichedCatalog);
  }, [zones, scene]);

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
    const tmpColor = new THREE.Color();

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
              tmpColor.set(layerColor);
              mat.color.lerp(tmpColor, 0.72);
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
    metaByTargetId,
    feedbackCountMap,
    simulationPreview,
  ]);

  if (!scene) {
    return (
      <SceneLoader
        title="Preparando maqueta 3D"
        steps={["Descargando modelo urbano", "Separando edificios y manzanas", "Midiendo alturas y huellas", "Vinculando zonas del PRC"]}
        progress={loadProgress}
      />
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
          {lotEdgesGeo && (
            <lineSegments geometry={lotEdgesGeo}>
              <lineBasicMaterial color="#059669" transparent opacity={0.9} />
            </lineSegments>
          )}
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
