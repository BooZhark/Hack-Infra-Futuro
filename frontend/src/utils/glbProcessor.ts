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
  "profile_",
  "pista_recreativa",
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
  manzana_roger_de_flor_poniente: "Manzana Roger de Flor Poniente",
  plaza_nunoa: "Plaza Ñuñoa",
  nunoa_eje_irarrazaval: "Eje Av. Irarrázaval",
  nunoa_plaza_entorno: "Entorno Plaza Ñuñoa",
  nunoa_transicion_sur: "Transición Brown Sur",
  nunoa_barrio_duble: "Barrio Dublé Almeyda",
};

const REAL_OSM_ELEMENT_NAMES: Record<string, string> = {
  element007: "Isidora Goyenechea 2952",
  element008: "Isidora Goyenechea 2990",
  element009: "Isidora Goyenechea 2966",
  element010: "Carmencita 192",
  element011: "Café Melba · Don Carlos",
  element015: "Av. El Bosque Norte · Avianca",
  element016: "Embajada del Reino Unido · El Bosque Norte 125",
  element017: "San Sebastián Norte · Junto a Banco de Chile",
  element020: "San Sebastián 2881 (Sur)",
  element021: "Patagonia · Don Carlos Poniente",
  element022: "Don Carlos 2939 (Sur)",
  element023: "Don Carlos · Esquina Carmencita (Sur)",
  element024: "Carmencita 110",
  element025: "Roger de Flor 2900",
  element027: "Roger de Flor 2996 (Norte)",
  element036: "Don Carlos 3171",
  element037: "Don Carlos 3151",
  element038: "La Cabrera · Isidora Goyenechea 3275",
  element039: "La Panera Rosa · Isidora Goyenechea 3257",
  element040: "Hijo del Sol · Isidora Goyenechea 3215",
  element042: "Roger de Flor 2870",
  element043: "Av. El Bosque Norte 0110 (Clínica)",
  element046: "Pabellón Café · Plaza Perú (Oriente)",
  element048: "Roger de Flor 2996 (Sur)",
  element049: "Roger de Flor 2870 (Esquina)",
  element050: "Roger de Flor 2894",
  element053: "Kiosco · Plaza Perú (Poniente)",
  element056: "Tiramisú · Isidora Goyenechea 3141",
};

export function normalizeGlbName(name: string): string {
  return name.toLowerCase().trim().replace(/[\s-]+/g, "_");
}

export function isNonInteractiveGlbName(name: string): boolean {
  const lower = name.toLowerCase();
  return NON_INTERACTIVE_PREFIXES.some((prefix) => lower.startsWith(prefix));
}

export function isParkId(id?: string | null): boolean {
  if (!id) return false;
  const norm = normalizeGlbName(id);
  return norm === "plaza_peru" || norm === "plaza_nunoa";
}

export function isMeshInteractive(mesh: THREE.Mesh): boolean {
  if (!mesh.visible || mesh.userData?.isEdgeLine) return false;
  let cur: THREE.Object3D | null = mesh;
  while (cur) {
    if (!cur.visible) return false;
    if (cur.userData?.buildingMeta) return true;
    cur = cur.parent;
  }
  return false;
}

function isNonInteractiveObjectByMaterial(obj: THREE.Object3D): boolean {
  let hasMesh = false;
  let allNonInteractive = true;
  obj.traverse((child) => {
    if ((child as THREE.Mesh).isMesh && !child.userData?.isEdgeLine) {
      hasMesh = true;
      const meshMat = (child as THREE.Mesh).material;
      const mats: THREE.Material[] = Array.isArray(meshMat) ? meshMat : [meshMat];
      for (const mat of mats) {
        const mn = (mat?.name || "").toLowerCase();
        const isRoadOrGround =
          mn.startsWith("roads_") ||
          mn.startsWith("paths_") ||
          mn === "mat_base_suelo" ||
          mn === "vegetation" ||
          mn.startsWith("profile_");
        if (!isRoadOrGround) {
          allNonInteractive = false;
        }
      }
    }
  });
  return hasMesh && allNonInteractive;
}

export function inferElGolfSectorForPoint(center: THREE.Vector3): string {
  if (center.z < -95) {
    return center.x >= 70 ? "manzana_isidora_oriente" : "manzana_isidora_norte";
  }
  if (center.z < 30) {
    if (center.x >= -30 && center.x <= 58 && center.z >= -94 && center.z <= 3) {
      return "plaza_peru";
    }
    if (center.x > 58) {
      return "edificio_don_carlos";
    }
    return "manzana_carmencita_poniente";
  }
  if (center.x < -35) {
    return "manzana_roger_de_flor_poniente";
  }
  if (center.x < 80) {
    return center.z >= 115 ? "eje_apoquindo_el_golf" : "manzana_don_carlos_sur";
  }
  return center.z >= 130 ? "edificio_grupo_security" : "manzana_reyes_lavalle";
}

export function inferNunoaSectorForPoint(
  center: THREE.Vector3,
  plazaCenter: THREE.Vector3 | null
): { zoneId: string; sectorLabel: string } {
  const pz = plazaCenter ? plazaCenter.z : 3802;
  const px = plazaCenter ? plazaCenter.x : 460;
  const dz = center.z - pz;
  const dx = center.x - px;

  if (dz > 95) {
    return { zoneId: "nunoa_barrio_duble", sectorLabel: "Barrio Dublé Almeyda" };
  }
  if (
    (dz >= -110 && dz <= -15 && !(dz < -75 && dx >= -145 && dx <= 65)) ||
    (dz < -75 && Math.abs(dx) > 105)
  ) {
    return { zoneId: "nunoa_eje_irarrazaval", sectorLabel: "Eje Irarrázaval" };
  }
  if (Math.abs(dx) <= 115 || dz < -15) {
    return { zoneId: "nunoa_plaza_entorno", sectorLabel: "Entorno Plaza Ñuñoa" };
  }
  return { zoneId: "nunoa_transicion_sur", sectorLabel: "Brown Sur / Trucco" };
}

function formatBuildingDisplayName(
  rawName: string,
  index?: number,
  isNunoaScene?: boolean
): string {
  const norm = normalizeGlbName(rawName);
  const realKey = norm.replace(/\./g, "");
  const base =
    (!isNunoaScene ? REAL_OSM_ELEMENT_NAMES[realKey] : undefined) ||
    ZONE_LABELS[norm] ||
    rawName.replace(/_/g, " ");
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
  const estimatedFloors = isParkId(buildingId)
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

  // Hide Blosm road profile helper meshes if present
  for (const child of root.children) {
    if (child.name.toLowerCase().startsWith("profile_")) {
      child.visible = false;
    }
  }

  // Remove duplicate sunk plaza_nunoa.001 slab so it never pollutes scene bounds
  const dupPlazaNunoa =
    root.getObjectByName("plaza_nunoa.001") || root.getObjectByName("plaza_nunoa001");
  if (dupPlazaNunoa && dupPlazaNunoa.parent) {
    dupPlazaNunoa.parent.remove(dupPlazaNunoa);
  }

  const plazaNunoaObj = root.getObjectByName("plaza_nunoa");
  const isNunoaScene = Boolean(plazaNunoaObj);
  let plazaNunoaCenter: THREE.Vector3 | null = null;
  if (plazaNunoaObj) {
    // Realign the Blender plaza_nunoa slab (which was shifted ~32m east and sunk to y=-2.5)
    // onto the true OSM Plaza Ñuñoa Sur footprint (X≈460, Z≈3802, 68m × 104m)
    const origBox = new THREE.Box3().setFromObject(plazaNunoaObj);
    const origSize = new THREE.Vector3();
    const origCenter = new THREE.Vector3();
    origBox.getSize(origSize);
    origBox.getCenter(origCenter);

    const targetCenterX = 460;
    const targetCenterZ = 3802;
    const targetSizeX = 68;
    const targetSizeZ = 104;

    if (origSize.x > 1 && origSize.z > 1) {
      const sx = targetSizeX / origSize.x;
      const sz = targetSizeZ / origSize.z;
      plazaNunoaObj.scale.set(
        plazaNunoaObj.scale.x * sx,
        plazaNunoaObj.scale.y,
        plazaNunoaObj.scale.z * sz
      );
      plazaNunoaObj.updateMatrixWorld(true);
      const scaledBox = new THREE.Box3().setFromObject(plazaNunoaObj);
      const scaledCenter = new THREE.Vector3();
      scaledBox.getCenter(scaledCenter);
      plazaNunoaObj.position.x += targetCenterX - scaledCenter.x;
      plazaNunoaObj.position.z += targetCenterZ - scaledCenter.z;
      plazaNunoaObj.position.y += 0.08 - scaledBox.min.y;
      plazaNunoaObj.updateMatrixWorld(true);
    }

    const pb = new THREE.Box3().setFromObject(plazaNunoaObj);
    plazaNunoaCenter = new THREE.Vector3();
    pb.getCenter(plazaNunoaCenter);
  }

  // Collect candidate building containers (direct children of root or plaza_peruosm_buildings)
  const buildingContainers: THREE.Object3D[] = [];
  for (const child of root.children) {
    if (isNonInteractiveGlbName(child.name)) continue;
    const norm = normalizeGlbName(child.name);
    if (norm === "plaza_peruosm_buildings" || norm === "plaza_peru_osm_buildings") {
      for (const bChild of child.children) {
        if (!isNonInteractiveGlbName(bChild.name) && !isNonInteractiveObjectByMaterial(bChild)) {
          buildingContainers.push(bChild);
        }
      }
    } else if (norm === "plaza_nunoa" || norm === "plaza_peru") {
      buildingContainers.push(child);
    } else if (norm === "plaza_nunoa001" || norm === "plaza_nunoa.001") {
      // Duplicate helper slab in Ñuñoa scene; hide to avoid confusion
      child.visible = false;
    } else if (!isNonInteractiveObjectByMaterial(child)) {
      buildingContainers.push(child);
    }
  }

  const nunoaElementCounters = new Map<string, number>();

  for (const container of buildingContainers) {
    const normName = normalizeGlbName(container.name);
    let parentZoneId: string | null = catalogIds.has(normName) ? normName : null;

    if (normName === "plaza_peru" || normName === "plaza_nunoa") {
      const label = normName === "plaza_nunoa" ? "Plaza Ñuñoa" : "Plaza Perú";
      const meta = computeBuildingMeta(container, normName, label, normName);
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
    const isKnownRealOsm =
      !isNunoaScene && Boolean(REAL_OSM_ELEMENT_NAMES[normName.replace(/\./g, "")]);

    if (maxParts <= 1 || isKnownRealOsm) {
      // Single building (or known single real-OSM building): attach edges and record metadata
      for (const { mesh } of meshComponents) {
        attachArchitecturalEdges(mesh);
      }

      let displayName = formatBuildingDisplayName(container.name, undefined, isNunoaScene);
      const box = new THREE.Box3().setFromObject(container);
      const center = new THREE.Vector3();
      box.getCenter(center);

      if (isNunoaScene) {
        const inferred = inferNunoaSectorForPoint(center, plazaNunoaCenter);
        if (!parentZoneId) {
          parentZoneId = inferred.zoneId;
        }
        if (/^element(\.\d+|\d+)?$/i.test(container.name)) {
          const nextNum = (nunoaElementCounters.get(inferred.sectorLabel) || 0) + 1;
          nunoaElementCounters.set(inferred.sectorLabel, nextNum);
          displayName = `${inferred.sectorLabel} · Edif. ${nextNum}`;
        }
      } else if (!parentZoneId) {
        parentZoneId = inferElGolfSectorForPoint(center);
      }

      const meta = computeBuildingMeta(
        container,
        container.name,
        displayName,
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
      let subDisplayName = formatBuildingDisplayName(container.name, idx + 1, isNunoaScene);
      let subParentZoneId = parentZoneId;
      if (isNunoaScene || !subParentZoneId) {
        const subBox = new THREE.Box3().setFromObject(subGroup);
        const subCenter = new THREE.Vector3();
        subBox.getCenter(subCenter);
        if (!(container as THREE.Mesh).isMesh) {
          // subGroup is not yet attached to container; transform its local center into world space
          container.updateMatrixWorld(true);
          subCenter.applyMatrix4(container.matrixWorld);
        }
        if (isNunoaScene) {
          const inferred = inferNunoaSectorForPoint(subCenter, plazaNunoaCenter);
          if (!subParentZoneId) {
            subParentZoneId = inferred.zoneId;
          }
          if (/^element(\.\d+|\d+)?$/i.test(container.name)) {
            const nextNum = (nunoaElementCounters.get(inferred.sectorLabel) || 0) + 1;
            nunoaElementCounters.set(inferred.sectorLabel, nextNum);
            subDisplayName = `${inferred.sectorLabel} · Edif. ${nextNum}`;
          }
        } else if (!subParentZoneId) {
          subParentZoneId = inferElGolfSectorForPoint(subCenter);
        }
      }
      const meta = computeBuildingMeta(
        subGroup,
        subId,
        subDisplayName,
        subParentZoneId
      );
      subGroup.userData.buildingMeta = meta;
      discoveredMeta.push(meta);
      splitGroups.push(subGroup);
    });

    // Replace original merged meshes with the split individual building groups.
    // If `container` itself is a THREE.Mesh, swap it for a THREE.Group in its parent
    // so the original merged geometry is not left behind to intercept raycasts.
    let targetContainer: THREE.Object3D = container;
    if ((container as THREE.Mesh).isMesh && container.parent) {
      const wrapper = new THREE.Group();
      wrapper.name = container.name;
      wrapper.position.copy(container.position);
      wrapper.rotation.copy(container.rotation);
      wrapper.scale.copy(container.scale);
      for (const sg of splitGroups) {
        // Children were given primary.mesh's local transform; reset since wrapper holds it
        sg.position.set(0, 0, 0);
        sg.rotation.set(0, 0, 0);
        sg.scale.set(1, 1, 1);
        wrapper.add(sg);
      }
      container.parent.add(wrapper);
      container.parent.remove(container);
      targetContainer = wrapper;
    } else {
      container.clear();
      for (const sg of splitGroups) {
        container.add(sg);
      }
    }
    targetContainer.userData.isSplitBlockContainer = true;
    targetContainer.userData.buildingMeta = computeBuildingMeta(
      targetContainer,
      targetContainer.name,
      formatBuildingDisplayName(targetContainer.name, undefined, isNunoaScene),
      parentZoneId
    );
  }

  root.updateMatrixWorld(true);
  return discoveredMeta;
}
