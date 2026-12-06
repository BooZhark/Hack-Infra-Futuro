import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Gauge,
  Handshake,
  Leaf,
  Loader2,
  Ruler,
  SlidersHorizontal,
  Volume2,
  Wand2,
  XCircle,
} from "lucide-react";
import {
  ConsensusAnalysis,
  ExternalSimOverride,
  LandUseType,
  OptimizationScenario,
  OptimizationSuggestion,
  SelectedBuildingInfo,
  SimulationOutput,
  SimulationPreviewState,
  ZoneCatalogEntry,
} from "../types";
import { isParkId } from "../utils/glbProcessor";

interface SimulatorPanelProps {
  selectedZone: ZoneCatalogEntry;
  selectedBuilding: SelectedBuildingInfo | null;
  externalSimOverride?: ExternalSimOverride | null;
  elevenlabsConfigured?: boolean;
  feedbackCount?: number;
  onSelectZone: (zoneId: string) => void;
  onSimulationUpdate: (preview: SimulationPreviewState) => void;
}

export function SimulatorPanel({
  selectedZone,
  selectedBuilding,
  externalSimOverride,
  elevenlabsConfigured = false,
  feedbackCount = 0,
  onSelectZone,
  onSimulationUpdate,
}: SimulatorPanelProps) {
  const [floors, setFloors] = useState(
    isParkId(selectedZone.id) ? 4 : Math.max(4, selectedZone.currentFloors)
  );
  const [landUse, setLandUse] = useState<LandUseType>(
    selectedZone.allowedUses[0] === "area_verde" ? "mixto" : selectedZone.allowedUses[0] || "mixto"
  );
  const [lotAreaM2, setLotAreaM2] = useState(1800);
  const [coveragePct, setCoveragePct] = useState(45);
  const [groundFloorCommerce, setGroundFloorCommerce] = useState(true);
  const [result, setResult] = useState<SimulationOutput | null>(null);
  const [optLoading, setOptLoading] = useState(false);
  const [optError, setOptError] = useState<string | null>(null);
  const [optimization, setOptimization] = useState<OptimizationSuggestion | null>(null);
  const [justAppliedOptimization, setJustAppliedOptimization] = useState(false);

  const [consensusLoading, setConsensusLoading] = useState(false);
  const [consensusError, setConsensusError] = useState<string | null>(null);
  const [consensus, setConsensus] = useState<ConsensusAnalysis | null>(null);
  const [speakingPitch, setSpeakingPitch] = useState(false);

  const pendingOptimizationRef = useRef<{
    zoneId: string;
    floors?: number;
    coveragePct?: number;
    landUse?: LandUseType;
    groundFloorCommerce?: boolean;
    lotAreaM2?: number;
  } | null>(null);
  const lastAppliedOverrideNonceRef = useRef<number>(0);
  const activeAudioRef = useRef<HTMLAudioElement | null>(null);
  const activeAudioUrlRef = useRef<string | null>(null);

  const stopSpeech = useCallback(() => {
    if (activeAudioRef.current) {
      activeAudioRef.current.onended = null;
      activeAudioRef.current.onerror = null;
      activeAudioRef.current.pause();
      activeAudioRef.current = null;
    }
    if (activeAudioUrlRef.current) {
      URL.revokeObjectURL(activeAudioUrlRef.current);
      activeAudioUrlRef.current = null;
    }
    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setSpeakingPitch(false);
  }, []);

  useEffect(() => {
    return () => stopSpeech();
  }, [stopSpeech]);

  useEffect(() => {
    setOptimization(null);
    setOptError(null);
    setConsensus(null);
    setConsensusError(null);
    stopSpeech();
  }, [
    selectedZone.id,
    floors,
    landUse,
    coveragePct,
    groundFloorCommerce,
    lotAreaM2,
    feedbackCount,
    stopSpeech,
  ]);

  // Apply external overrides (e.g. from Explore SII handoff or Copilot suggestedSimulation)
  useEffect(() => {
    if (!externalSimOverride || externalSimOverride.nonce === lastAppliedOverrideNonceRef.current) {
      return;
    }
    lastAppliedOverrideNonceRef.current = externalSimOverride.nonce;

    const targetZoneId = externalSimOverride.zoneId || selectedZone.id;
    if (targetZoneId !== selectedZone.id) {
      pendingOptimizationRef.current = {
        zoneId: targetZoneId,
        floors: externalSimOverride.floors,
        coveragePct: externalSimOverride.coveragePct,
        landUse: externalSimOverride.landUse,
        groundFloorCommerce: externalSimOverride.groundFloorCommerce,
        lotAreaM2: externalSimOverride.lotAreaM2,
      };
      onSelectZone(targetZoneId);
      return;
    }

    if (typeof externalSimOverride.floors === "number") setFloors(externalSimOverride.floors);
    if (typeof externalSimOverride.coveragePct === "number") {
      setCoveragePct(externalSimOverride.coveragePct);
    }
    if (externalSimOverride.landUse) setLandUse(externalSimOverride.landUse);
    if (typeof externalSimOverride.groundFloorCommerce === "boolean") {
      setGroundFloorCommerce(externalSimOverride.groundFloorCommerce);
    }
    if (typeof externalSimOverride.lotAreaM2 === "number") {
      setLotAreaM2(externalSimOverride.lotAreaM2);
    }
  }, [externalSimOverride, selectedZone.id, onSelectZone]);

  async function handleOptimize() {
    setOptLoading(true);
    setOptError(null);
    try {
      const res = await fetch("/api/optimize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          zoneId: selectedZone.id,
          floors,
          landUse,
          groundFloorCommerce,
          lotAreaM2,
          coveragePct,
        }),
      });
      const data = (await res.json()) as {
        ok: boolean;
        optimization?: OptimizationSuggestion;
        error?: string;
      };
      if (data.ok && data.optimization) {
        setOptimization(data.optimization);
      } else {
        setOptError(data.error || "No se pudo calcular la optimización.");
      }
    } catch {
      setOptError("Error de conexión al calcular optimización.");
    } finally {
      setOptLoading(false);
    }
  }

  async function handleConsensusAnalysis() {
    if (consensusLoading) return;
    setConsensusLoading(true);
    setConsensusError(null);
    try {
      const res = await fetch("/api/consensus", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          zoneId: selectedZone.id,
          floors,
          landUse,
          groundFloorCommerce,
          lotAreaM2,
          coveragePct,
          buildingName:
            selectedBuilding && !isParkId(selectedBuilding.buildingId)
              ? selectedBuilding.displayName
              : undefined,
        }),
      });
      const data = (await res.json()) as {
        ok: boolean;
        consensus?: ConsensusAnalysis;
        error?: string;
      };
      if (data.ok && data.consensus) {
        setConsensus(data.consensus);
      } else {
        setConsensusError(data.error || "No se pudo analizar fricción vecinal.");
      }
    } catch {
      setConsensusError("Error de conexión al evaluar acuerdos tempranos.");
    } finally {
      setConsensusLoading(false);
    }
  }

  async function speakCitizenPitch(text: string) {
    if (speakingPitch) {
      stopSpeech();
      return;
    }
    stopSpeech();
    setSpeakingPitch(true);
    if (elevenlabsConfigured) {
      try {
        const res = await fetch("/api/tts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text }),
        });
        const ct = res.headers.get("content-type") || "";
        if (res.ok && ct.includes("audio/")) {
          const blob = await res.blob();
          const url = URL.createObjectURL(blob);
          const audio = new Audio(url);
          activeAudioRef.current = audio;
          activeAudioUrlRef.current = url;
          audio.onended = () => stopSpeech();
          audio.onerror = () => stopSpeech();
          await audio.play();
          return;
        }
      } catch {
        // fallback to Web Speech API
      }
    }
    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = "es-CL";
      utter.rate = 1.03;
      utter.onend = () => setSpeakingPitch(false);
      utter.onerror = () => setSpeakingPitch(false);
      window.speechSynthesis.speak(utter);
    } else {
      setSpeakingPitch(false);
    }
  }

  function applyScenario(sc: {
    recommendedZoneId: string;
    recommendedFloors: number;
    recommendedCoveragePct: number;
    recommendedLandUse: LandUseType;
    recommendedGroundFloorCommerce: boolean;
  }) {
    if (sc.recommendedZoneId !== selectedZone.id) {
      pendingOptimizationRef.current = {
        zoneId: sc.recommendedZoneId,
        floors: sc.recommendedFloors,
        coveragePct: sc.recommendedCoveragePct,
        landUse: sc.recommendedLandUse,
        groundFloorCommerce: sc.recommendedGroundFloorCommerce,
      };
      onSelectZone(sc.recommendedZoneId);
    } else {
      setFloors(sc.recommendedFloors);
      setCoveragePct(sc.recommendedCoveragePct);
      setLandUse(sc.recommendedLandUse);
      setGroundFloorCommerce(sc.recommendedGroundFloorCommerce);
    }
    setJustAppliedOptimization(true);
    setOptimization(null);
  }

  useEffect(() => {
    const pending = pendingOptimizationRef.current;
    if (pending && pending.zoneId === selectedZone.id) {
      pendingOptimizationRef.current = null;
      if (typeof pending.floors === "number") setFloors(pending.floors);
      if (typeof pending.coveragePct === "number") setCoveragePct(pending.coveragePct);
      if (pending.landUse) setLandUse(pending.landUse);
      if (typeof pending.groundFloorCommerce === "boolean") {
        setGroundFloorCommerce(pending.groundFloorCommerce);
      }
      if (typeof pending.lotAreaM2 === "number") setLotAreaM2(pending.lotAreaM2);
      return;
    }
    setJustAppliedOptimization(false);
    setFloors(isParkId(selectedZone.id) ? 4 : Math.max(4, selectedZone.currentFloors));
    setLandUse(
      selectedZone.allowedUses[0] === "area_verde" ? "mixto" : selectedZone.allowedUses[0] || "mixto"
    );
  }, [selectedZone.id, selectedZone.currentFloors, selectedZone.allowedUses]);

  useEffect(() => {
    if (selectedBuilding?.isVacantLot) {
      setLotAreaM2(selectedBuilding.footprintM2 || 1200);
      setFloors(
        isParkId(selectedZone.id)
          ? 4
          : Math.max(3, Math.min(30, selectedZone.maxFloors || 6))
      );
    }
  }, [
    selectedBuilding?.buildingId,
    selectedBuilding?.isVacantLot,
    selectedBuilding?.footprintM2,
    selectedBuilding?.lotPosition3D,
    selectedZone.id,
    selectedZone.maxFloors,
  ]);

  const existingFloors =
    selectedBuilding && !selectedBuilding.isVacantLot && !isParkId(selectedBuilding.buildingId)
      ? selectedBuilding.estimatedFloors
      : undefined;
  const existingFootprintM2 =
    selectedBuilding && !selectedBuilding.isVacantLot && !isParkId(selectedBuilding.buildingId)
      ? selectedBuilding.footprintM2
      : undefined;

  // Debounced simulation call to avoid spamming backend during slider drag
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch("/api/simulate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            zoneId: selectedZone.id,
            floors,
            landUse,
            groundFloorCommerce,
            lotAreaM2,
            coveragePct,
            existingFloors,
            existingFootprintM2,
          }),
        });
        const data = (await res.json()) as { ok: boolean; simulation?: SimulationOutput };
        if (!controller.signal.aborted && data.ok && data.simulation) {
          setResult(data.simulation);
          onSimulationUpdate({
            active: true,
            zoneId: selectedZone.id,
            floors,
            coveragePct,
            status: data.simulation.status,
            effectiveMaxFloors: data.simulation.effectiveMaxFloors,
            environmental: data.simulation.environmental
              ? {
                  seiaStatus: data.simulation.environmental.seiaStatus,
                  requiresPpdaCompensation: data.simulation.environmental.requiresPpdaCompensation,
                  demolitionWasteTons: data.simulation.environmental.demolitionWasteTons,
                  embodiedCarbonTons: data.simulation.environmental.embodiedCarbonTons,
                  permeableSoilPct: data.simulation.environmental.permeableSoilPct,
                }
              : undefined,
            approval: data.simulation.approval
              ? {
                  probabilityPct: data.simulation.approval.probabilityPct,
                  band: data.simulation.approval.band,
                  verdict: data.simulation.approval.verdict,
                  estimatedMonths: data.simulation.approval.estimatedMonths,
                }
              : undefined,
          });
        }
      } catch {
        // Aborted or network offline: keep last preview
      }
    }, 120);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [
    selectedZone.id,
    floors,
    landUse,
    groundFloorCommerce,
    lotAreaM2,
    coveragePct,
    existingFloors,
    existingFootprintM2,
    feedbackCount,
    onSimulationUpdate,
  ]);

  const statusMeta =
    result?.status === "violation"
      ? {
          cls: "border-stone-200 border-l-[3px] border-l-red-500 bg-white",
          titleCls: "text-red-700",
          icon: <XCircle className="h-4 w-4 shrink-0 text-red-600" />,
          label: "Incumple Normativa PRC",
        }
      : result?.status === "warning"
        ? {
            cls: "border-stone-200 border-l-[3px] border-l-amber-500 bg-white",
            titleCls: "text-amber-800",
            icon: <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />,
            label: "Al Límite Normativo",
          }
        : {
            cls: "border-stone-200 border-l-[3px] border-l-emerald-500 bg-white",
            titleCls: "text-emerald-800",
            icon: <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />,
            label: "Cumple Normativa PRC",
          };

  const maxCapFloors = result?.effectiveMaxFloors || selectedZone.maxFloors;
  const envelopeFillPct =
    maxCapFloors > 0 ? Math.min(100, Math.round((floors / maxCapFloors) * 100)) : 100;
  const envelopeBarCls =
    result?.status === "violation"
      ? "bg-red-500"
      : result?.status === "warning"
        ? "bg-amber-500"
        : "bg-emerald-500";

  const scenarios: OptimizationScenario[] =
    optimization?.scenarios && optimization.scenarios.length > 0
      ? optimization.scenarios
      : optimization
        ? [
            {
              id: "max_yield",
              label: "Cabida Óptima",
              subtitle: "Cumple normativa PRC vigente",
              recommendedZoneId: optimization.recommendedZoneId,
              recommendedFloors: optimization.recommendedFloors,
              recommendedCoveragePct: optimization.recommendedCoveragePct,
              recommendedLandUse: optimization.recommendedLandUse,
              recommendedGroundFloorCommerce: optimization.recommendedGroundFloorCommerce,
              builtAreaM2: Math.round(
                optimization.recommendedFloors *
                  lotAreaM2 *
                  (optimization.recommendedCoveragePct / 100)
              ),
              shadowRisk: optimization.recommendedFloors >= 18 ? "Alto" : "Moderado",
              requiresImiv: false,
              status: "compliant",
            },
          ]
        : [];

  return (
    <div className="space-y-5">
      {/* Parameters Section */}
      <div>
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-stone-900">
              <SlidersHorizontal className="h-3.5 w-3.5 shrink-0 text-[#C2593F]" />
              <span className="truncate">
                Cabida ·{" "}
                {selectedBuilding && !isParkId(selectedBuilding.buildingId)
                  ? selectedBuilding.displayName
                  : selectedZone.name}
              </span>
            </div>
            {selectedBuilding && !isParkId(selectedBuilding.buildingId) && (
              <p className="mt-0.5 truncate pl-5 text-[10px] text-stone-400">
                Normativa: {selectedZone.name}
              </p>
            )}
          </div>
          <span className="shrink-0 rounded bg-[#C2593F]/10 px-1.5 py-0.5 font-mono text-[10px] font-medium text-[#9F412A]">
            {selectedZone.prcZone.split(" ")[0]}
          </span>
        </div>

        {selectedBuilding?.isVacantLot ? (
          <div className="mt-2.5 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-medium text-emerald-800">
            <Ruler className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">
              Terreno vacío marcado (~{(selectedBuilding.footprintM2 || 1200).toLocaleString("es-CL")}{" "}
              m²) · Simulando obra nueva en {selectedZone.prcZone.split(" ")[0]}
            </span>
          </div>
        ) : (
          selectedBuilding &&
          selectedBuilding.realHeightM > 0 &&
          !isParkId(selectedBuilding.buildingId) && (
            <button
              type="button"
              onClick={() => {
                setFloors(Math.min(30, Math.max(1, selectedBuilding.estimatedFloors)));
                setLotAreaM2(
                  Math.max(400, Math.round((selectedBuilding.footprintM2 * 1.45) / 50) * 50)
                );
              }}
              className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-medium text-emerald-800 transition-colors duration-150 hover:bg-emerald-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40 active:scale-[0.98]"
            >
              <Ruler className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">
                Cargar medidas de {selectedBuilding.displayName} ({selectedBuilding.estimatedFloors}P
                · {selectedBuilding.footprintM2}m²)
              </span>
            </button>
          )
        )}

        <div className="mt-3.5 space-y-3.5">
          {/* Floors + Live Normative Envelope Bar */}
          <div>
            <div className="flex items-baseline justify-between text-xs">
              <span className="text-stone-600">Altura propuesta</span>
              <span className="font-mono font-semibold tabular-nums text-[#9F412A]">
                {floors} pisos · {(floors * 3.5).toFixed(1)} m
              </span>
            </div>
            <input
              type="range"
              min={1}
              max={30}
              value={floors}
              onChange={(e) => {
                setJustAppliedOptimization(false);
                setFloors(Number(e.target.value));
              }}
              aria-label="Altura propuesta en pisos"
              className="trazo-slider mt-2 w-full"
            />
            {maxCapFloors > 0 && (
              <div className="mt-2">
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-stone-100">
                  <div
                    className={`h-full rounded-full transition-[width] duration-150 ${envelopeBarCls}`}
                    style={{ width: `${envelopeFillPct}%` }}
                  />
                </div>
                <div className="mt-1 flex justify-between font-mono text-[10px] tabular-nums text-stone-500">
                  <span>1P</span>
                  <span>Tope efectivo: {maxCapFloors}P</span>
                </div>
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] text-stone-600">Uso propuesto</label>
              <select
                value={landUse}
                onChange={(e) => {
                  setJustAppliedOptimization(false);
                  setLandUse(e.target.value as LandUseType);
                }}
                className="mt-1 w-full rounded-lg border border-stone-200 bg-[#FAF8F5] px-2.5 py-1.5 text-xs text-stone-900 outline-none transition-colors focus:border-[#C2593F] focus:bg-white"
              >
                <option value="oficinas">Oficinas</option>
                <option value="mixto">Uso Mixto</option>
                <option value="comercio">Comercio / Gastronomía</option>
                <option value="residencial">Residencial</option>
              </select>
            </div>
            <div>
              <label className="text-[11px] text-stone-600">Superficie terreno (m²)</label>
              <input
                type="number"
                min={300}
                max={15000}
                step={100}
                value={lotAreaM2}
                onChange={(e) => {
                  setJustAppliedOptimization(false);
                  setLotAreaM2(Number(e.target.value));
                }}
                className="mt-1 w-full rounded-lg border border-stone-200 bg-[#FAF8F5] px-2.5 py-1.5 font-mono text-xs tabular-nums text-stone-900 outline-none transition-colors focus:border-[#C2593F] focus:bg-white"
              />
            </div>
          </div>

          <div>
            <div className="flex items-baseline justify-between text-xs">
              <span className="text-stone-600">Ocupación primer piso</span>
              <span className="font-mono tabular-nums text-stone-800">{coveragePct}%</span>
            </div>
            <input
              type="range"
              min={20}
              max={85}
              step={5}
              value={coveragePct}
              onChange={(e) => {
                setJustAppliedOptimization(false);
                setCoveragePct(Number(e.target.value));
              }}
              aria-label="Porcentaje de ocupación primer piso"
              className="trazo-slider mt-2 w-full"
            />
          </div>

          <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-stone-200 bg-[#FAF8F5] px-2.5 py-2 text-xs text-stone-700 transition-colors hover:border-stone-300">
            <input
              type="checkbox"
              checked={groundFloorCommerce}
              onChange={(e) => {
                setJustAppliedOptimization(false);
                setGroundFloorCommerce(e.target.checked);
              }}
              className="rounded accent-[#C2593F]"
            />
            <span>Placa comercial en 1er piso (+1 piso incentivo)</span>
          </label>
        </div>
      </div>

      {result && (
        <>
          {/* Verdict Banner */}
          <div
            className={`flex items-center justify-between gap-2.5 rounded-lg border p-3 ${statusMeta.cls}`}
          >
            <div className="flex items-center gap-2.5">
              {statusMeta.icon}
              <div>
                <div className={`text-xs font-semibold ${statusMeta.titleCls}`}>
                  {statusMeta.label}
                </div>
                <div className="font-mono text-[11px] tabular-nums text-stone-500">
                  Constructib.: {result.proposedConstructibilidad} · Edificado:{" "}
                  {result.proposedBuiltAreaM2.toLocaleString("es-CL")} m²
                </div>
              </div>
            </div>

            {(result.status === "violation" ||
              (result.status === "warning" && !justAppliedOptimization)) && (
              <button
                type="button"
                onClick={handleOptimize}
                disabled={optLoading}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[#C2593F] px-2.5 py-1.5 text-[11px] font-medium text-white transition-[background-color,transform] duration-150 hover:bg-[#A84931] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C2593F]/45 active:scale-[0.98] disabled:opacity-50"
              >
                {optLoading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Wand2 className="h-3.5 w-3.5" />
                )}
                Optimizar
              </button>
            )}
          </div>

          {optError && (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-800">
              {optError}
            </p>
          )}

          {optimization && (
            <div className="rounded-lg border border-[#C2593F]/25 bg-[#FDF8F6] p-3.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 font-semibold text-[#9F412A]">
                  <Wand2 className="h-3.5 w-3.5 text-[#C2593F]" />
                  Escenarios de Cabida Óptima
                </span>
                <span className="font-mono text-[10px] text-stone-500">
                  {optimization.mode === "llm" ? "IA Mistral" : "Cálculo PRC"}
                </span>
              </div>
              <p className="mt-1.5 text-[11px] leading-relaxed text-stone-700">
                {optimization.explanation}
              </p>

              <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                {scenarios.map((sc) => (
                  <div
                    key={sc.id}
                    className="flex flex-col justify-between rounded-lg border border-stone-200/90 bg-white p-2.5"
                  >
                    <div>
                      <div className="text-[11px] font-semibold text-stone-900">{sc.label}</div>
                      <div className="mt-0.5 text-[10px] text-stone-500">{sc.subtitle}</div>
                      <div className="mt-2 space-y-0.5 font-mono text-[10px] tabular-nums text-stone-700">
                        <div>
                          <strong className="text-stone-900">{sc.recommendedFloors}P</strong> ·{" "}
                          {sc.recommendedCoveragePct}% ocup.
                        </div>
                        <div>{sc.builtAreaM2.toLocaleString("es-CL")} m² edif.</div>
                        <div className="text-stone-500">
                          Sombra {sc.shadowRisk} · {sc.requiresImiv ? "Con IMIV" : "Sin IMIV"}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => applyScenario(sc)}
                      className={`mt-2.5 flex w-full items-center justify-center gap-1 rounded-md px-2 py-1.5 text-[10px] font-semibold text-white transition-colors active:scale-[0.98] ${
                        sc.id === "neighborhood_consensus"
                          ? "bg-[#C2593F] hover:bg-[#A84931]"
                          : "bg-emerald-600 hover:bg-emerald-700"
                      }`}
                    >
                      <CheckCircle2 className="h-3 w-3" />
                      Aplicar al 3D
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Weighted Approval Prediction */}
          {result.approval && (
            <div className="rounded-lg border border-stone-200/90 bg-[#FAF8F5] p-3.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 font-semibold text-stone-900">
                  <Gauge
                    className={`h-3.5 w-3.5 ${
                      result.approval.band === "Alta"
                        ? "text-emerald-600"
                        : result.approval.band === "Media"
                          ? "text-amber-600"
                          : "text-red-600"
                    }`}
                  />
                  Probabilidad de Aprobación DOM
                </span>
                <div className="flex items-center gap-1.5">
                  <span
                    className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                      result.approval.band === "Alta"
                        ? "bg-emerald-100 text-emerald-800"
                        : result.approval.band === "Media"
                          ? "bg-amber-100 text-amber-800"
                          : "bg-red-100 text-red-700"
                    }`}
                  >
                    {result.approval.probabilityPct}% · {result.approval.band}
                  </span>
                </div>
              </div>

              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-stone-200/80">
                <div
                  className={`h-full rounded-full transition-[width] duration-200 ${
                    result.approval.band === "Alta"
                      ? "bg-emerald-500"
                      : result.approval.band === "Media"
                        ? "bg-amber-500"
                        : "bg-red-500"
                  }`}
                  style={{ width: `${result.approval.probabilityPct}%` }}
                />
              </div>

              <div className="mt-2 flex items-center justify-between gap-2 text-[11px]">
                <span className="font-medium text-stone-800">{result.approval.verdict}</span>
                <span className="shrink-0 rounded border border-stone-200 bg-white px-1.5 py-0.5 font-mono text-[10px] text-stone-600">
                  {result.approval.estimatedMonths}
                </span>
              </div>

              {result.approval.factors.length > 0 && (
                <ul className="mt-2.5 space-y-1.5 border-t border-stone-200/70 pt-2 text-[11px]">
                  {result.approval.factors.map((factor, idx) => (
                    <li key={idx} className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <span className="font-medium text-stone-800">{factor.label}:</span>{" "}
                        <span className="text-stone-500">{factor.detail}</span>
                      </div>
                      <span
                        className={`shrink-0 rounded px-1 py-0.5 font-mono text-[10px] font-semibold tabular-nums ${
                          factor.impact === "positive"
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-red-50 text-red-700"
                        }`}
                      >
                        {factor.delta > 0 ? `+${factor.delta}` : factor.delta}
                      </span>
                    </li>
                  ))}
                </ul>
              )}

              <p className="mt-2 border-t border-stone-200/60 pt-1.5 text-[10px] text-stone-400">
                {result.approval.methodologyNote}
              </p>
            </div>
          )}

          {/* Hairline Normative Checklist */}
          <div className="divide-y divide-stone-200/70 border-t border-stone-200/80 pt-1">
            {result.checks.map((chk, idx) => (
              <div key={idx} className="py-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-stone-900">{chk.label}</span>
                  <span
                    className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-medium ${
                      chk.status === "violation"
                        ? "bg-red-50 text-red-700"
                        : chk.status === "warning"
                          ? "bg-amber-50 text-amber-800"
                          : "bg-emerald-50 text-emerald-800"
                    }`}
                  >
                    {chk.status === "violation"
                      ? "Rechazo"
                      : chk.status === "warning"
                        ? "Límite"
                        : "OK"}
                  </span>
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-stone-500">{chk.detail}</p>
              </div>
            ))}
          </div>

          {/* Neighborhood Impact + Early Social Agreements */}
          <div className="border-t border-stone-200/80 pt-4">
            <h4 className="font-mono text-[10px] font-medium uppercase tracking-wider text-stone-400">
              Impacto en el Barrio
            </h4>
            <div className="mt-2.5 grid grid-cols-3 divide-x divide-stone-200/80 border-y border-stone-200/80 py-2 text-center">
              <div className="pr-2">
                <div className="text-[10px] text-stone-400">Usuarios/día</div>
                <div className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-stone-900">
                  {result.impact.estimatedDailyUsers.toLocaleString("es-CL")}
                </div>
              </div>
              <div className="px-2">
                <div className="text-[10px] text-stone-400">Viajes/día</div>
                <div className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-stone-900">
                  {result.impact.estimatedDailyTrips.toLocaleString("es-CL")}
                </div>
              </div>
              <div className="pl-2">
                <div className="text-[10px] text-stone-400">Riesgo Sombra</div>
                <div className="mt-0.5 font-mono text-xs font-semibold text-stone-900">
                  {result.impact.shadowRisk}
                </div>
              </div>
            </div>
            <ul className="mt-2.5 space-y-1.5 text-[11px] text-stone-600">
              {result.impact.mitigations.map((m, i) => (
                <li key={i} className="flex gap-2">
                  <span className="font-mono text-stone-400">—</span>
                  <span>{m}</span>
                </li>
              ))}
            </ul>

            {/* Environmental Impact & SEIA / PPDA RM */}
            {result.environmental && (
              <div className="mt-4 border-t border-stone-200/70 pt-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-stone-900">
                    <Leaf className="h-3.5 w-3.5 text-emerald-600" />
                    <span>Impacto Ambiental</span>
                  </div>
                  <span
                    className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-medium ${
                      result.environmental.seiaStatus === "Requiere DIA (SEIA)"
                        ? "bg-red-50 text-red-700"
                        : result.environmental.seiaStatus === "Evaluar Pertinencia SEIA"
                          ? "bg-amber-50 text-amber-800"
                          : "bg-emerald-50 text-emerald-800"
                    }`}
                  >
                    {result.environmental.seiaStatus}
                  </span>
                </div>

                <p className="mt-1.5 text-[11px] leading-relaxed text-stone-500">
                  {result.environmental.seiaReason}
                </p>

                {(result.environmental.replacesExistingBuilding ||
                  result.environmental.requiresPpdaCompensation) && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {result.environmental.replacesExistingBuilding && (
                      <span className="rounded bg-amber-50 px-2 py-0.5 font-mono text-[10px] text-amber-800">
                        Reemplazo inmueble · incluye RCD demolición
                      </span>
                    )}
                    {result.environmental.requiresPpdaCompensation && (
                      <span className="rounded bg-stone-100 px-2 py-0.5 font-mono text-[10px] text-stone-700">
                        Compensación PPDA RM
                      </span>
                    )}
                  </div>
                )}

                <div className="mt-2.5 grid grid-cols-4 divide-x divide-stone-200/80 border-y border-stone-200/80 py-2 text-center">
                  <div className="pr-1">
                    <div className="text-[9px] text-stone-400">Suelo perm.</div>
                    <div className="mt-0.5 font-mono text-[11px] font-semibold tabular-nums text-stone-900">
                      {result.environmental.permeableSoilPct}%
                    </div>
                  </div>
                  <div className="px-1">
                    <div className="text-[9px] text-stone-400">RCD obra</div>
                    <div className="mt-0.5 font-mono text-[11px] font-semibold tabular-nums text-stone-900">
                      {result.environmental.demolitionWasteTons.toLocaleString("es-CL")}t
                    </div>
                  </div>
                  <div className="px-1">
                    <div className="text-[9px] text-stone-400">CO₂e</div>
                    <div className="mt-0.5 font-mono text-[11px] font-semibold tabular-nums text-stone-900">
                      {result.environmental.embodiedCarbonTons.toLocaleString("es-CL")}t
                    </div>
                  </div>
                  <div className="pl-1">
                    <div className="text-[9px] text-stone-400">Agua/día</div>
                    <div className="mt-0.5 font-mono text-[11px] font-semibold tabular-nums text-stone-900">
                      {result.environmental.dailyWaterM3}m³
                    </div>
                  </div>
                </div>

                <ul className="mt-2 space-y-1 text-[11px] text-stone-600">
                  {result.environmental.mitigations.map((m, i) => (
                    <li key={i} className="flex gap-2">
                      <span className="font-mono text-emerald-600">—</span>
                      <span>{m}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Early Agreements (Simulador <-> Vecinos AI Bridge) */}
            <div className="mt-4 border-t border-stone-200/70 pt-3.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-stone-900">
                  <Handshake className="h-3.5 w-3.5 text-[#C2593F]" />
                  <span>Acuerdos Tempranos</span>
                </div>
                <button
                  type="button"
                  onClick={handleConsensusAnalysis}
                  disabled={consensusLoading}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#C2593F]/30 bg-[#FDF8F6] px-2.5 py-1 text-[11px] font-medium text-[#9F412A] transition-colors hover:bg-[#F9EFEA] disabled:opacity-50"
                >
                  {consensusLoading && <Loader2 className="h-3 w-3 animate-spin" />}
                  Evaluar fricción vecinal
                </button>
              </div>

              {consensusError && (
                <p className="mt-2 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-800">
                  {consensusError}
                </p>
              )}

              {consensus && (
                <div className="mt-2.5 space-y-2 rounded-lg border border-stone-200/80 bg-[#FAF8F5] p-3 text-[11px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] text-stone-500">
                      Basado en {consensus.feedbackCountAnalyzed} aportes
                    </span>
                    <span
                      className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase ${
                        consensus.frictionLevel === "Alto"
                          ? "bg-red-100 text-red-700"
                          : consensus.frictionLevel === "Moderado"
                            ? "bg-amber-100 text-amber-800"
                            : "bg-emerald-100 text-emerald-800"
                      }`}
                    >
                      Fricción {consensus.frictionLevel}
                    </span>
                  </div>

                  <p className="font-medium leading-relaxed text-stone-800">{consensus.summary}</p>

                  {consensus.tensionPoints.length > 0 && (
                    <div className="space-y-1 border-t border-stone-200/70 pt-2">
                      <div className="font-mono text-[10px] uppercase tracking-wider text-stone-400">
                        Puntos de tensión
                      </div>
                      {consensus.tensionPoints.map((t, i) => (
                        <p key={i} className="text-stone-600">
                          • {t}
                        </p>
                      ))}
                    </div>
                  )}

                  {consensus.earlyAgreements.length > 0 && (
                    <div className="space-y-1 border-t border-stone-200/70 pt-2">
                      <div className="font-mono text-[10px] uppercase tracking-wider text-emerald-700">
                        Mitigaciones negociables
                      </div>
                      {consensus.earlyAgreements.map((a, i) => (
                        <p key={i} className="text-stone-700">
                          — {a}
                        </p>
                      ))}
                    </div>
                  )}

                  {consensus.citizenPitch && (
                    <div className="border-t border-stone-200/70 pt-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[10px] uppercase tracking-wider text-stone-400">
                          Relato claro para vecinos
                        </span>
                        <button
                          type="button"
                          onClick={() => speakCitizenPitch(consensus.citizenPitch)}
                          className="inline-flex items-center gap-1 rounded border border-stone-200 bg-white px-2 py-0.5 text-[10px] text-stone-700 transition-colors hover:border-[#C2593F]/40"
                        >
                          <Volume2 className="h-3 w-3 text-[#C2593F]" />
                          {speakingPitch ? "Detener" : "Escuchar"}
                        </button>
                      </div>
                      <p className="mt-1 italic leading-relaxed text-stone-600">
                        &ldquo;{consensus.citizenPitch}&rdquo;
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
