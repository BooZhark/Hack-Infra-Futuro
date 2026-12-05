import * as THREE from "three";

export interface BuildingMetadata {
  buildingId: string;
  displayName: string;
  parentZoneId: string | null;
  realHeightM: number;
  estimatedFloors: number;
  footprintM2: number;
}

const NON_INTERACTIVE_PREFIXES = [
  "base_suelo",
  "calles",
  "plaza_peru.osm_roads",
  "plaza_peru.osm_paths",
  "plaza_peruosm_roads",
  "plaza_peruosm_paths",
];

const ZONE_LABELS: Record<string, string> = {
  plaza_peru: "Plaza Perú",
  manzana_isidora_norte: "Manzana Isidora Norte",
  manzana_isidora_oriente: "Manzana Isidora Oriente",
  manzana_carmencita_poniente: "Manzana Carmencita Poniente",
  edificio_don_carlos: "Edificio Don Carlos",
  manzana_don_carlos_sur: "Manzana Don Carlos Sur",
  manzana_reyes_lavalle: "Manzana Reyes Lavalle",
  edificio_grupo_security: "Edificio Grupo Security",
  eje_apoquindo_el_golf: "Eje Apoquindo El Golf",
};

export function normalizeGlbName(name: string): string {
  return name.toLowerCase().trim().replace(/[\s-]+/g, "_");
}

export function isNonInteractiveGlbName(name: string): boolean {
  const lower = name.toLowerCase();
  return NON_INTERACTIVE_PREFIXES.some((prefix) => lower.startsWith(prefix));
}

function formatBuildingDisplayName(rawName: string, index?: number): string {
  const norm = normalizeGlbName(rawName);
  const base = ZONE_LABELS[norm] || rawName.replace(/_/g, " ");
  return typeof index === "number" ? `${base} · Edif. ${index}` : base;
}

interface TriangleComponent {
  geometry: THREE.BufferGeometry;
  centroidXZ: [number, number];
  box: THREE.Box3;
}

function extractConnectedComponents(sourceGeom: THREE.BufferGeometry): TriangleComponent[] {
  const posAttr = sourceGeom.getAttribute("position");
  if (!posAttr) return [];

  const normAttr = sourceGeom.getAttribute("normal");
  const uvAttr = sourceGeom.getAttribute("uv");
  const idxAttr = sourceGeom.getIndex();
  const triCount = idxAttr ? Math.floor(idxAttr.count / 3) : Math.floor(posAttr.count / 3);
  if (triCount === 0) return [];

  const keyOf = (vi: number) =>
    `${Math.round(posAttr.getX(vi) * 10)},${Math.round(posAttr.getY(vi) * 10)},${Math.round(
      posAttr.getZ(vi) * 10
    )}`;

  const vertToTris = new Map<string, number[]>();
  const triVerts: Array<[number, number, number, [string, string, string]]> = [];

  for (let t = 0; t < triCount; t++) {
    const a = idxAttr ? idxAttr.getX(t * 3) : t * 3;
    const b = idxAttr ? idxAttr.getX(t * 3 + 1) : t * 3 + 1;
    const c = idxAttr ? idxAttr.getX(t * 3 + 2) : t * 3 + 2;
    const keys: [string, string, string] = [keyOf(a), keyOf(b), keyOf(c)];
    triVerts.push([a, b, c, keys]);
    for (const k of keys) {
      let arr = vertToTris.get(k);
      if (!arr) {
        arr = [];
        vertToTris.set(k, arr);
      }
      arr.push(t);
    }
  }

  const visited = new Uint8Array(triCount);
  const components: number[][] = [];

  for (let t = 0; t < triCount; t++) {
    if (visited[t]) continue;
    const stack = [t];
    visited[t] = 1;
    const comp: number[] = [];
    while (stack.length > 0) {
      const cur = stack.pop()!;
      comp.push(cur);
      const keys = triVerts[cur][3];
      for (let i = 0; i < 3; i++) {
        const neighbors = vertToTris.get(keys[i]);
        if (!neighbors) continue;
        for (let j = 0; j < neighbors.length; j++) {
          const nb = neighbors[j];
          if (!visited[nb]) {
            visited[nb] = 1;
            stack.push(nb);
          }
        }
      }
    }
    components.push(comp);
  }

  if (components.length <= 1) {
    sourceGeom.computeBoundingBox();
    const box = sourceGeom.boundingBox ? sourceGeom.boundingBox.clone() : new THREE.Box3();
    const center = new THREE.Vector3();
    box.getCenter(center);
    return [{ geometry: sourceGeom, centroidXZ: [center.x, center.z], box }];
  }

  return components.map((triList) => {
    const vertCount = triList.length * 3;
    const positions = new Float32Array(vertCount * 3);
    const normals = normAttr ? new Float32Array(vertCount * 3) : null;
    const uvs = uvAttr ? new Float32Array(vertCount * 2) : null;

    let ptr = 0;
    for (const t of triList) {
      const [a, b, c] = triVerts[t];
      for (const vi of [a, b, c]) {
        positions[ptr * 3] = posAttr.getX(vi);
        positions[ptr * 3 + 1] = posAttr.getY(vi);
        positions[ptr * 3 + 2] = posAttr.getZ(vi);
        if (normals && normAttr) {
          normals[ptr * 3] = normAttr.getX(vi);
          normals[ptr * 3 + 1] = normAttr.getY(vi);
          normals[ptr * 3 + 2] = normAttr.getZ(vi);
        }
        if (uvs && uvAttr) {
          uvs[ptr * 2] = uvAttr.getX(vi);
          uvs[ptr * 2 + 1] = uvAttr.getY(vi);
        }
        ptr += 1;
      }
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    if (normals) {
      geom.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
    } else {
      geom.computeVertexNormals();
    }
    if (uvs) {
      geom.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
    }
    geom.computeBoundingBox();
    const box = geom.boundingBox ? geom.boundingBox.clone() : new THREE.Box3();
    const center = new THREE.Vector3();
    box.getCenter(center);
    return { geometry: geom, centroidXZ: [center.x, center.z], box };
  });
}

function attachArchitecturalEdges(mesh: THREE.Mesh) {
  const edgesGeom = new THREE.EdgesGeometry(mesh.geometry, 25);
  const edgeMat = new THREE.LineBasicMaterial({
    color: "#94a3b8",
    transparent: true,
    opacity: 0.22,
  });
  const lines = new THREE.LineSegments(edgesGeom, edgeMat);
  lines.userData.isEdgeLine = true;
  lines.raycast = () => {};
  mesh.add(lines);
}

function computeBuildingMeta(
  target: THREE.Object3D,
  buildingId: string,
  displayName: string,
  parentZoneId: string | null
): BuildingMetadata {
  const box = new THREE.Box3().setFromObject(target);
  const size = new THREE.Vector3();
  box.getSize(size);
  const realHeightM = Number(size.y.toFixed(1));
  const estimatedFloors =
    normalizeGlbName(buildingId) === "plaza_peru"
      ? 0
      : Math.max(1, Math.round(realHeightM / 3.5));
  const footprintM2 = Math.max(1, Math.round(size.x * size.z));
  return {
    buildingId,
    displayName,
    parentZoneId,
    realHeightM,
    estimatedFloors,
    footprintM2,
  };
}

/**
 * Splits merged multi-building blocks in a Blender OSM GLB into individual selectable
 * buildings BEFORE normalization scaling, preserving real-world meter measurements
 * and attaching subtle CAD-style wireframe edges.
 */
export function splitMergedGlbBuildings(root: THREE.Group): BuildingMetadata[] {
  root.updateMatrixWorld(true);
  const catalogIds = new Set(Object.keys(ZONE_LABELS));
  const discoveredMeta: BuildingMetadata[] = [];

  // Collect candidate building containers (direct children of root or plaza_peruosm_buildings)
  const buildingContainers: THREE.Object3D[] = [];
  for (const child of root.children) {
    if (isNonInteractiveGlbName(child.name)) continue;
    const norm = normalizeGlbName(child.name);
    if (norm === "plaza_peruosm_buildings" || norm === "plaza_peru_osm_buildings") {
      for (const bChild of child.children) {
        if (!isNonInteractiveGlbName(bChild.name)) {
          buildingContainers.push(bChild);
        }
      }
    } else {
      buildingContainers.push(child);
    }
  }

  for (const container of buildingContainers) {
    const normName = normalizeGlbName(container.name);
    const parentZoneId = catalogIds.has(normName) ? normName : null;

    if (normName === "plaza_peru") {
      const meta = computeBuildingMeta(container, "plaza_peru", "Plaza Perú", "plaza_peru");
      container.userData.buildingMeta = meta;
      discoveredMeta.push(meta);
      continue;
    }

    const childMeshes: THREE.Mesh[] = [];
    container.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh && !obj.userData.isEdgeLine) {
        childMeshes.push(obj as THREE.Mesh);
      }
    });

    if (childMeshes.length === 0) continue;

    // Extract connected components for each mesh (typically wall + roof)
    const meshComponents = childMeshes.map((mesh) => ({
      mesh,
      parts: extractConnectedComponents(mesh.geometry),
    }));

    const maxParts = Math.max(...meshComponents.map((m) => m.parts.length));

    if (maxParts <= 1) {
      // Single building: attach edges and record real-world metadata
      for (const { mesh } of meshComponents) {
        attachArchitecturalEdges(mesh);
      }
      const meta = computeBuildingMeta(
        container,
        container.name,
        formatBuildingDisplayName(container.name),
        parentZoneId
      );
      container.userData.buildingMeta = meta;
      discoveredMeta.push(meta);
      continue;
    }

    // Multiple disconnected buildings inside one block: split & pair wall/roof by XZ centroid
    const primary = meshComponents.reduce((a, b) =>
      a.parts.length >= b.parts.length ? a : b
    );
    const others = meshComponents.filter((m) => m !== primary);

    // Sort buildings roughly west-to-east, north-to-south for stable numbering
    const sortedPrimary = [...primary.parts].sort(
      (a, b) => a.centroidXZ[1] - b.centroidXZ[1] || a.centroidXZ[0] - b.centroidXZ[0]
    );

    const usedOtherParts = new Map<typeof primary, Set<number>>();
    for (const o of others) usedOtherParts.set(o, new Set<number>());

    const splitGroups: THREE.Group[] = [];

    sortedPrimary.forEach((pPart, idx) => {
      const subId = `${container.name}__b${idx + 1}`;
      const subGroup = new THREE.Group();
      subGroup.name = subId;
      subGroup.position.copy(primary.mesh.position);
      subGroup.rotation.copy(primary.mesh.rotation);
      subGroup.scale.copy(primary.mesh.scale);

      const primaryMesh = new THREE.Mesh(pPart.geometry, primary.mesh.material);
      primaryMesh.name = `${subId}_wall`;
      primaryMesh.castShadow = true;
      primaryMesh.receiveShadow = true;
      attachArchitecturalEdges(primaryMesh);
      subGroup.add(primaryMesh);

      // Pair closest unused component from each secondary mesh (e.g. roof)
      for (const other of others) {
        const usedSet = usedOtherParts.get(other)!;
        let bestIdx = -1;
        let bestDist = Infinity;
        other.parts.forEach((oPart, oIdx) => {
          if (usedSet.has(oIdx)) return;
          const dx = pPart.centroidXZ[0] - oPart.centroidXZ[0];
          const dz = pPart.centroidXZ[1] - oPart.centroidXZ[1];
          const d2 = dx * dx + dz * dz;
          if (d2 < bestDist) {
            bestDist = d2;
            bestIdx = oIdx;
          }
        });
        if (bestIdx !== -1 && bestDist < 2500) {
          usedSet.add(bestIdx);
          const secMesh = new THREE.Mesh(other.parts[bestIdx].geometry, other.mesh.material);
          secMesh.name = `${subId}_roof`;
          secMesh.castShadow = true;
          secMesh.receiveShadow = true;
          attachArchitecturalEdges(secMesh);
          subGroup.add(secMesh);
        }
      }

      subGroup.updateMatrixWorld(true);
      const meta = computeBuildingMeta(
        subGroup,
        subId,
        formatBuildingDisplayName(container.name, idx + 1),
        parentZoneId
      );
      subGroup.userData.buildingMeta = meta;
      discoveredMeta.push(meta);
      splitGroups.push(subGroup);
    });

    // Replace original merged meshes with the split individual building groups
    container.clear();
    for (const sg of splitGroups) {
      container.add(sg);
    }
    container.userData.isSplitBlockContainer = true;
    container.userData.buildingMeta = computeBuildingMeta(
      container,
      container.name,
      formatBuildingDisplayName(container.name),
      parentZoneId
    );
  }

  root.updateMatrixWorld(true);
  return discoveredMeta;
}
