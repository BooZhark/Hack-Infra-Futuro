import { Component, ComponentRef, ReactNode, RefObject, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { ContactShadows, Grid, OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import {
  FeedbackEntry,
  LayerType,
  QuadrantId,
  SelectedBuildingInfo,
  SelectionMode,
  SimulationPreviewState,
  ZoneCatalogEntry,
} from "../types";
import { computeSantiagoSunPosition } from "./scene/sceneHelpers";
import { ProceduralElGolfScene } from "./scene/ProceduralCityScene";
import { ExternalGlbModel } from "./scene/ExternalGlbModel";
import { RmRegionalScene } from "./scene/RmRegionalScene";
import { LasCondesCommuneScene } from "./scene/LasCondesCommuneScene";
import { NunoaCommuneScene } from "./scene/NunoaCommuneScene";
import { SceneHud } from "./scene/SceneHud";

export interface CitySceneProps {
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
  macroView?: "none" | "rm" | "las_condes_comuna" | "nunoa_comuna";
  selectedRmCommune?: string | null;
  selectedCommuneSector?: string | null;
  onEnterQuadrant?: (quadrant: QuadrantId) => void;
  onSelectRmCommune?: (name: string) => void;
  onSelectCommuneSector?: (name: string) => void;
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

function CameraRig({
  focusPoint,
  focusNonce,
  compassRef,
  resetKey,
  macroView,
}: {
  focusPoint: THREE.Vector3 | null;
  focusNonce: number;
  compassRef: RefObject<HTMLDivElement>;
  resetKey: string;
  macroView: "none" | "rm" | "las_condes_comuna" | "nunoa_comuna";
}) {
  const controlsRef = useRef<ComponentRef<typeof OrbitControls>>(null);
  const { camera } = useThree();
  const animatingRef = useRef(false);
  const desiredTargetRef = useRef(new THREE.Vector3());
  const desiredCamPosRef = useRef(new THREE.Vector3());
  const camDirRef = useRef(new THREE.Vector3());
  const lastCompassDegRef = useRef<number | null>(null);
  const mountedRef = useRef(false);

  useEffect(() => {
    if (!mountedRef.current) {
      mountedRef.current = true;
      return;
    }
    desiredTargetRef.current.set(0, 0, 0);
    if (macroView === "rm") {
      desiredCamPosRef.current.set(0, 19, 15);
    } else if (macroView !== "none") {
      desiredCamPosRef.current.set(0, 17, 15);
    } else {
      desiredCamPosRef.current.set(14, 13, 14);
    }
    animatingRef.current = true;
  }, [resetKey, macroView]);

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
    if (compassRef.current) {
      camera.getWorldDirection(camDirRef.current);
      const deg = Number(
        (-Math.atan2(camDirRef.current.x, -camDirRef.current.z) * (180 / Math.PI)).toFixed(1)
      );
      if (lastCompassDegRef.current !== deg) {
        lastCompassDegRef.current = deg;
        compassRef.current.style.setProperty("--compass-deg", `${deg}deg`);
      }
    }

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
    macroView = "none",
    selectedRmCommune,
    selectedCommuneSector,
    onEnterQuadrant,
    onSelectRmCommune,
    onSelectCommuneSector,
    onSelectZone,
    onMeshesDiscovered,
    onCatalogBuilt,
    onGlbError,
  } = props;

  const selectedZone = zones.find((z) => z.id === selectedZoneId);
  const compassRef = useRef<HTMLDivElement>(null);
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
            {macroView === "rm" ? (
              <RmRegionalScene
                selectedCommune={selectedRmCommune || null}
                onEnterQuadrant={(q) => onEnterQuadrant?.(q)}
                onSelectCommune={(name) => onSelectRmCommune?.(name)}
              />
            ) : macroView === "las_condes_comuna" ? (
              <LasCondesCommuneScene
                selectedSector={selectedCommuneSector || null}
                onEnterElGolf={() => onEnterQuadrant?.("las_condes")}
                onSelectOtherSector={(name) => onSelectCommuneSector?.(name)}
              />
            ) : macroView === "nunoa_comuna" ? (
              <NunoaCommuneScene
                selectedSector={selectedCommuneSector || null}
                onEnterPlazaNunoa={() => onEnterQuadrant?.("nunoa")}
                onSelectOtherSector={(name) => onSelectCommuneSector?.(name)}
              />
            ) : glbUrl ? (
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
          <CameraRig
            focusPoint={focusState.point}
            focusNonce={focusState.nonce}
            compassRef={compassRef}
            resetKey={`${macroView}:${glbUrl || "procedural"}`}
            macroView={macroView}
          />
        </Canvas>
      </CanvasErrorBoundary>

      <SceneHud
        selectedZone={selectedZone}
        selectedBuilding={selectedBuilding}
        activeLayer={activeLayer}
        compassRef={compassRef}
        regionalView={macroView !== "none"}
      />
    </div>
  );
}
