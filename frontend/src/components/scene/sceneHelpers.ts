import * as THREE from "three";
import { LayerType, SelectionMode, ZoneCatalogEntry } from "../../types";
import { BuildingMetadata, isParkId, normalizeGlbName } from "../../utils/glbProcessor";

export interface ZoneBounds {
  center: THREE.Vector3;
  size: THREE.Vector3;
  topY: number;
}

export function getZoneColor(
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

export function getMeshBuildingMeta(mesh: THREE.Mesh): BuildingMetadata | null {
  let cur: THREE.Object3D | null = mesh;
  while (cur) {
    if (cur.userData?.buildingMeta) {
      return cur.userData.buildingMeta as BuildingMetadata;
    }
    cur = cur.parent;
  }
  return null;
}

export function getTargetIdForMesh(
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

export function findNearestCatalogZoneId(
  clickedId: string,
  meta: BuildingMetadata | null,
  boundsMap: Map<string, ZoneBounds>,
  zones: ZoneCatalogEntry[],
  fallbackZoneId: string
): string {
  if (meta?.parentZoneId) {
    const byParent = zones.find(
      (z) => normalizeGlbName(z.id) === normalizeGlbName(meta.parentZoneId!)
    );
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

export function findNearestZoneByPoint(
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

export function computeSantiagoSunPosition(hour: number): [number, number, number] {
  const clamped = Math.max(8, Math.min(19, hour));
  const t = (clamped - 8) / 11;
  const angle = t * Math.PI;
  // East (+X) in morning -> high North (-Z) at noon (Southern Hemisphere) -> West (-X) in evening
  const x = Math.cos(angle) * 24;
  const y = Math.max(5.5, Math.sin(angle) * 26);
  const z = -8 - Math.sin(angle) * 6;
  return [x, y, z];
}

export function disposeObject3D(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const meshOrLine = obj as THREE.Mesh | THREE.LineSegments;
    if (meshOrLine.geometry) {
      meshOrLine.geometry.dispose();
    }
    const mat = (meshOrLine as { material?: THREE.Material | THREE.Material[] }).material;
    if (Array.isArray(mat)) {
      mat.forEach((m) => m?.dispose());
    } else if (mat) {
      mat.dispose();
    }
  });
}
