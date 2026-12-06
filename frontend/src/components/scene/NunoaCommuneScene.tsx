import { useEffect, useRef, useState } from "react";
import { Html } from "@react-three/drei";
import { SceneLoader } from "./SceneLoader";
import { ThreeEvent, useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { disposeObject3D } from "./sceneHelpers";

interface NunoaCommuneSceneProps {
  selectedSector: string | null;
  onEnterPlazaNunoa: () => void;
  onSelectOtherSector: (name: string) => void;
}

const PLAZA_NUNOA_STREETS = new Set([
  "avenida irarrazaval",
  "brown norte",
  "brown sur",
  "duble almeyda",
  "doctor johow",
  "jorge washington",
  "manuel de salas",
]);

function cleanLabel(raw: string): string {
  return raw.replace(/_/g, " ").trim();
}

function normName(raw: string): string {
  return cleanLabel(raw)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

export function NunoaCommuneScene({
  selectedSector,
  onEnterPlazaNunoa,
  onSelectOtherSector,
}: NunoaCommuneSceneProps) {
  const [scene, setScene] = useState<THREE.Group | null>(null);
  const [loadProgress, setLoadProgress] = useState<number | null>(null);
  const [hoveredPad, setHoveredPad] = useState(false);
  const [hoveredStreet, setHoveredStreet] = useState<string | null>(null);
  const [plazaCenter, setPlazaCenter] = useState<[number, number, number]>([3.1, 0.14, 0.4]);

  const pulseRingRef = useRef<THREE.Mesh>(null);
  const pulseMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const baseStreetColorsRef = useRef<Map<THREE.Material, THREE.Color>>(new Map());

  useFrame(({ clock }) => {
    if (!pulseRingRef.current || !pulseMatRef.current) return;
    const t = (clock.getElapsedTime() * 0.45) % 1;
    const s = 1 + t * 0.42;
    pulseRingRef.current.scale.set(s, s, 1);
    pulseMatRef.current.opacity = (1 - t) * 0.45;
  });

  useEffect(() => {
    let cancelled = false;
    let loadedRoot: THREE.Group | null = null;
    const loader = new GLTFLoader();

    loader.load(
      "/nunoa_comuna.glb",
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

        let recorteTopY = 0.08;
        let brownJunction: THREE.Vector3 | null = null;

        root.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh && !obj.userData?.isEdgeLine) {
            const mesh = obj as THREE.Mesh;
            const n = normName(mesh.name || "");
            const isBase = n === "nunoa recorte";
            const isPlazaStreet = PLAZA_NUNOA_STREETS.has(n);

            mesh.castShadow = false;
            mesh.receiveShadow = true;

            const targetHex = isBase
              ? "#ece9e1"
              : isPlazaStreet
                ? "#d97757"
                : "#d6d3cb";

            const styleMesh = (mat: THREE.Material): THREE.Material => {
              const cloned = mat.clone();
              if (cloned instanceof THREE.MeshStandardMaterial) {
                cloned.map = null;
                cloned.color.set(targetHex);
                cloned.roughness = isBase ? 0.92 : 0.85;
                cloned.metalness = 0.02;
                cloned.needsUpdate = true;
                baseStreetColorsRef.current.set(cloned, cloned.color.clone());
              }
              return cloned;
            };

            mesh.material = Array.isArray(mesh.material)
              ? mesh.material.map(styleMesh)
              : styleMesh(mesh.material);

            if (isBase) {
              const edgesGeo = new THREE.EdgesGeometry(mesh.geometry, 24);
              const edgesMat = new THREE.LineBasicMaterial({
                color: "#a8a29e",
                transparent: true,
                opacity: 0.45,
              });
              const lines = new THREE.LineSegments(edgesGeo, edgesMat);
              lines.userData.isEdgeLine = true;
              lines.raycast = () => {};
              mesh.add(lines);

              const baseBox = new THREE.Box3().setFromObject(mesh);
              recorteTopY = baseBox.max.y;
            } else {
              mesh.position.y += isPlazaStreet ? 0.02 : 0.01;
              mesh.updateMatrixWorld(true);
              if (n === "brown sur") {
                const bBox = new THREE.Box3().setFromObject(mesh);
                const bc = new THREE.Vector3();
                bBox.getCenter(bc);
                // Plaza Ñuñoa sits at the northern junction of Brown Sur & Irarrázaval
                brownJunction = new THREE.Vector3(bc.x + 0.35, 0, bBox.min.z - 0.15);
              }
            }
          }
        });

        if (brownJunction) {
          const j = brownJunction as THREE.Vector3;
          setPlazaCenter([j.x, recorteTopY + 0.09, j.z]);
        } else {
          setPlazaCenter([
            (8.2 - rawCenter.x) * scale,
            recorteTopY + 0.09,
            (5.8 - rawCenter.z) * scale,
          ]);
        }

        setScene(root);
      },
      (evt) => {
        if (!cancelled && evt.lengthComputable && evt.total > 0) {
          setLoadProgress((evt.loaded / evt.total) * 100);
        }
      },
      () => {
        // Silent fallback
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
        const label = cleanLabel(mesh.name || "");
        const n = normName(mesh.name || "");
        if (n === "nunoa recorte") return;

        const isHovered = hoveredStreet === label;
        const isSelected = selectedSector === label;

        const updateMat = (mat: THREE.Material) => {
          if (mat instanceof THREE.MeshStandardMaterial) {
            const orig = baseStreetColorsRef.current.get(mat);
            if (orig) mat.color.copy(orig);
            if (isHovered || isSelected) {
              mat.emissive.set("#78716c");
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
      }
    });
  }, [scene, hoveredStreet, selectedSector]);

  if (!scene) {
    return (
      <SceneLoader
        title="Comuna de Ñuñoa"
        steps={["Descargando mapa comunal", "Dibujando red vial", "Ubicando Plaza Ñuñoa"]}
        progress={loadProgress}
      />
    );
  }

  const radius = 1.25;

  return (
    <group>
      <primitive
        object={scene}
        onClick={(e: ThreeEvent<MouseEvent>) => {
          if (e.delta > 12) return;
          const mesh = e.object as THREE.Mesh;
          if (!mesh?.isMesh || mesh.userData?.isEdgeLine) return;
          e.stopPropagation();
          const n = normName(mesh.name || "");
          if (PLAZA_NUNOA_STREETS.has(n)) {
            document.body.style.cursor = "auto";
            onEnterPlazaNunoa();
          } else if (n === "nunoa recorte") {
            onSelectOtherSector("Ñuñoa · Otros sectores");
          } else {
            onSelectOtherSector(cleanLabel(mesh.name || "Sector Ñuñoa"));
          }
        }}
        onPointerOver={(e: ThreeEvent<PointerEvent>) => {
          const mesh = e.object as THREE.Mesh;
          if (!mesh?.isMesh || mesh.userData?.isEdgeLine) return;
          e.stopPropagation();
          const n = normName(mesh.name || "");
          if (n !== "nunoa recorte") {
            setHoveredStreet(cleanLabel(mesh.name || ""));
            document.body.style.cursor = "pointer";
          }
        }}
        onPointerOut={() => {
          setHoveredStreet(null);
          document.body.style.cursor = "auto";
        }}
      />

      {/* Architectural Circular Beacon over Plaza Ñuñoa */}
      <group
        position={plazaCenter}
        onClick={(e) => {
          e.stopPropagation();
          document.body.style.cursor = "auto";
          onEnterPlazaNunoa();
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHoveredPad(true);
          document.body.style.cursor = "pointer";
        }}
        onPointerOut={() => {
          setHoveredPad(false);
          document.body.style.cursor = "auto";
        }}
      >
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.04, 0]}>
          <circleGeometry args={[radius, 48]} />
          <meshBasicMaterial
            color="#C2593F"
            transparent
            opacity={hoveredPad ? 0.24 : 0.14}
            side={THREE.DoubleSide}
            depthWrite={false}
          />
        </mesh>

        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.03, 0]}>
          <ringGeometry args={[radius - 0.045, radius, 48]} />
          <meshBasicMaterial
            color="#C2593F"
            transparent
            opacity={hoveredPad ? 0.98 : 0.8}
            side={THREE.DoubleSide}
          />
        </mesh>

        <mesh ref={pulseRingRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.035, 0]}>
          <ringGeometry args={[radius, radius + 0.035, 48]} />
          <meshBasicMaterial
            ref={pulseMatRef}
            color="#C2593F"
            transparent
            opacity={0.35}
            side={THREE.DoubleSide}
            depthWrite={false}
          />
        </mesh>

        <mesh position={[0, 0.3, 0]}>
          <cylinderGeometry args={[0.02, 0.02, 0.65, 12]} />
          <meshStandardMaterial color="#9F412A" roughness={0.4} />
        </mesh>
        <mesh position={[0, 0.66, 0]}>
          <sphereGeometry args={[hoveredPad ? 0.115 : 0.095, 16, 16]} />
          <meshStandardMaterial
            color="#C2593F"
            emissive="#C2593F"
            emissiveIntensity={hoveredPad ? 0.6 : 0.35}
            roughness={0.3}
          />
        </mesh>

        <Html position={[0, 1.05, 0]} center style={{ pointerEvents: "none" }}>
          <div className="whitespace-nowrap rounded-md border border-[#C2593F]/40 bg-white/95 px-2.5 py-1 text-[11px] font-medium text-stone-900 shadow-md backdrop-blur-md">
            <span className="font-semibold text-stone-900">Plaza Ñuñoa · Irarrázaval</span>
            <span className="ml-1.5 font-mono text-[10px] text-emerald-700">
              Disponible · Entrar
            </span>
          </div>
        </Html>
      </group>
    </group>
  );
}
