import { useEffect, useMemo, useState } from "react";
import { ThreeEvent } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import * as THREE from "three";
import {
  FeedbackEntry,
  LayerType,
  SimulationPreviewState,
  ZoneCatalogEntry,
} from "../../types";
import { isParkId } from "../../utils/glbProcessor";
import { getZoneColor } from "./sceneHelpers";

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

interface ProceduralCitySceneProps {
  zones: ZoneCatalogEntry[];
  selectedZoneId: string;
  highlightedIds: string[];
  activeLayer: LayerType;
  feedbackItems: FeedbackEntry[];
  simulationPreview: SimulationPreviewState | null;
  onSelectZone: (zoneId: string) => void;
}

export function ProceduralElGolfScene({
  zones,
  selectedZoneId,
  highlightedIds,
  activeLayer,
  feedbackItems,
  simulationPreview,
  onSelectZone,
}: ProceduralCitySceneProps) {
  useEffect(() => {
    return () => {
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
