import { useEffect, useMemo, useRef, useState } from "react";
import { Html } from "@react-three/drei";
import { SceneLoader } from "./SceneLoader";
import { ThreeEvent } from "@react-three/fiber";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { QuadrantId } from "../../types";
import { disposeObject3D, ZoneBounds } from "./sceneHelpers";

interface RmRegionalSceneProps {
  selectedCommune: string | null;
  onEnterQuadrant: (quadrant: QuadrantId) => void;
  onSelectCommune: (name: string) => void;
}

function formatCommuneLabel(rawName: string): string {
  return rawName.replace(/_/g, " ").trim();
}

function getActiveQuadrantForCommune(name: string): QuadrantId | null {
  const norm = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[_\s]+/g, " ")
    .toLowerCase()
    .trim();
  if (norm === "las condes") return "las_condes";
  if (norm === "nunoa") return "nunoa";
  return null;
}

export function RmRegionalScene({
  selectedCommune,
  onEnterQuadrant,
  onSelectCommune,
}: RmRegionalSceneProps) {
  const [scene, setScene] = useState<THREE.Group | null>(null);
  const [loadProgress, setLoadProgress] = useState<number | null>(null);
  const [hoveredCommune, setHoveredCommune] = useState<string | null>(null);
  const [boundsByCommune, setBoundsByCommune] = useState<Map<string, ZoneBounds>>(new Map());
  const baseMatRef = useRef<Map<THREE.Material, THREE.Color>>(new Map());

  useEffect(() => {
    let cancelled = false;
    let loadedRoot: THREE.Group | null = null;
    const loader = new GLTFLoader();

    loader.load(
      "/rm_comunas.glb",
      (gltf) => {
        if (cancelled) {
          disposeObject3D(gltf.scene);
          return;
        }
        const root = gltf.scene;
        loadedRoot = root;

        const rawBox = new THREE.Box3().setFromObject(root);
        const rawSize = new THREE.Vector3();
        const rawCenter = new THREE.Vector3();
        rawBox.getSize(rawSize);
        rawBox.getCenter(rawCenter);

        const maxDim = Math.max(rawSize.x, rawSize.z, 1);
        const scale = 22 / maxDim;
        root.scale.setScalar(scale);
        root.position.set(
          -rawCenter.x * scale,
          -rawBox.min.y * scale,
          -rawCenter.z * scale
        );
        root.updateMatrixWorld(true);

        const bounds = new Map<string, ZoneBounds>();

        root.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh && !obj.userData?.isEdgeLine) {
            const mesh = obj as THREE.Mesh;
            mesh.castShadow = true;
            mesh.receiveShadow = true;

            const rawName = mesh.name || mesh.parent?.name || "";
            const communeLabel = formatCommuneLabel(rawName);
            const isActive = Boolean(getActiveQuadrantForCommune(rawName));
            const baseHex = isActive ? "#C2593F" : "#e5e2da";

            if (isActive) {
              // Elevate active communes slightly so they stand out clearly in the Greater Santiago basin
              mesh.scale.y *= 3.2;
            }

            const styleCommune = (mat: THREE.Material): THREE.Material => {
              const cloned = mat.clone();
              if (cloned instanceof THREE.MeshStandardMaterial) {
                cloned.color.set(baseHex);
                cloned.roughness = isActive ? 0.52 : 0.85;
                cloned.metalness = 0.05;
                baseMatRef.current.set(cloned, cloned.color.clone());
              }
              return cloned;
            };

            mesh.material = Array.isArray(mesh.material)
              ? mesh.material.map(styleCommune)
              : styleCommune(mesh.material);

            const edgesGeo = new THREE.EdgesGeometry(mesh.geometry, 24);
            const edgesMat = new THREE.LineBasicMaterial({
              color: isActive ? "#9F412A" : "#a8a29e",
              transparent: true,
              opacity: isActive ? 0.7 : 0.35,
            });
            const lines = new THREE.LineSegments(edgesGeo, edgesMat);
            lines.userData.isEdgeLine = true;
            lines.raycast = () => {};
            mesh.add(lines);

            mesh.updateMatrixWorld(true);
            const box = new THREE.Box3().setFromObject(mesh);
            const c = new THREE.Vector3();
            const s = new THREE.Vector3();
            box.getCenter(c);
            box.getSize(s);
            if (communeLabel) {
              bounds.set(communeLabel, { center: c, size: s, topY: box.max.y });
            }
          }
        });

        setBoundsByCommune(bounds);
        setScene(root);
      },
      (evt) => {
        if (!cancelled && evt.lengthComputable && evt.total > 0) {
          setLoadProgress((evt.loaded / evt.total) * 100);
        }
      },
      () => {
        // Silent fallback if GLB fails
      }
    );

    return () => {
      cancelled = true;
      document.body.style.cursor = "auto";
      if (loadedRoot) {
        disposeObject3D(loadedRoot);
      }
    };
  }, []);

  useEffect(() => {
    if (!scene) return;
    scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh && !obj.userData?.isEdgeLine) {
        const mesh = obj as THREE.Mesh;
        const label = formatCommuneLabel(mesh.name || "");
        const isActive = Boolean(getActiveQuadrantForCommune(label));
        const isHovered = hoveredCommune === label;
        const isSelected = selectedCommune === label;

        const updateMat = (mat: THREE.Material) => {
          if (mat instanceof THREE.MeshStandardMaterial) {
            const orig = baseMatRef.current.get(mat);
            if (orig) mat.color.copy(orig);

            if (isSelected && !isActive) {
              mat.color.set("#d6d3cb");
              mat.emissive.set("#78716c");
              mat.emissiveIntensity = 0.2;
            } else if (isHovered) {
              mat.emissive.set(isActive ? "#C2593F" : "#a8a29e");
              mat.emissiveIntensity = isActive ? 0.35 : 0.25;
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
      }
    });
  }, [scene, hoveredCommune, selectedCommune]);

  const activeLabelName = hoveredCommune || selectedCommune;
  const activeBounds = useMemo(
    () => (activeLabelName ? boundsByCommune.get(activeLabelName) : undefined),
    [activeLabelName, boundsByCommune]
  );
  const activeQuadrant = activeLabelName ? getActiveQuadrantForCommune(activeLabelName) : null;

  if (!scene) {
    return (
      <SceneLoader
        title="Región Metropolitana"
        steps={["Descargando mapa regional", "Trazando 52 comunas", "Calculando relieve y escala"]}
        progress={loadProgress}
      />
    );
  }

  return (
    <group>
      <primitive
        object={scene}
        onClick={(e: ThreeEvent<MouseEvent>) => {
          if (e.delta > 12) return;
          const mesh = e.object as THREE.Mesh;
          if (!mesh?.isMesh || mesh.userData?.isEdgeLine) return;
          e.stopPropagation();
          const label = formatCommuneLabel(mesh.name || "");
          const q = getActiveQuadrantForCommune(label);
          if (q) {
            document.body.style.cursor = "auto";
            onEnterQuadrant(q);
          } else if (label) {
            onSelectCommune(label);
          }
        }}
        onPointerOver={(e: ThreeEvent<PointerEvent>) => {
          const mesh = e.object as THREE.Mesh;
          if (!mesh?.isMesh || mesh.userData?.isEdgeLine) return;
          e.stopPropagation();
          setHoveredCommune(formatCommuneLabel(mesh.name || "") || null);
          document.body.style.cursor = "pointer";
        }}
        onPointerOut={() => {
          setHoveredCommune(null);
          document.body.style.cursor = "auto";
        }}
      />

      {activeLabelName && activeBounds && (
        <Html
          position={[activeBounds.center.x, activeBounds.topY + 0.55, activeBounds.center.z]}
          center
          style={{ pointerEvents: "none" }}
        >
          <div className="whitespace-nowrap rounded-md border border-stone-200 bg-white/95 px-2.5 py-1 text-[11px] font-medium text-stone-900 shadow-md backdrop-blur-md">
            <span className="font-semibold text-stone-900">{activeLabelName}</span>
            <span
              className={`ml-1.5 font-mono text-[10px] ${
                activeQuadrant ? "text-emerald-700" : "text-stone-400"
              }`}
            >
              {activeQuadrant ? "Disponible" : "Próximamente"}
            </span>
          </div>
        </Html>
      )}
    </group>
  );
}
