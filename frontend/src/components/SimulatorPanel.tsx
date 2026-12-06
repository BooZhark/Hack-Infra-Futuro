import { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Ruler,
  SlidersHorizontal,
  Wand2,
  XCircle,
} from "lucide-react";
import {
  LandUseType,
  SelectedBuildingInfo,
  SimulationOutput,
  SimulationPreviewState,
  ZoneCatalogEntry,
} from "../types";
import { isParkId } from "../utils/glbProcessor";

interface SimulatorPanelProps {
  selectedZone: ZoneCatalogEntry;
  selectedBuilding: SelectedBuildingInfo | null;
  onSelectZone: (zoneId: string) => void;
  onSimulationUpdate: (preview: SimulationPreviewState) => void;
}

interface OptimizationSuggestion {
  recommendedZoneId: string;
  recommendedFloors: number;
  recommendedCoveragePct: number;
  recommendedLandUse: LandUseType;
  recommendedGroundFloorCommerce: boolean;
  explanation: string;
  mode: "llm" | "deterministic";
}

export function SimulatorPanel({
  selectedZone,
  selectedBuilding,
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
  const [optimization, setOptimization] = useState<OptimizationSuggestion | null>(null);

  useEffect(() => {
    setOptimization(null);
  }, [selectedZone.id, floors, landUse, coveragePct, groundFloorCommerce]);

  async function handleOptimize() {
    setOptLoading(true);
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
      };
      if (data.ok && data.optimization) {
        setOptimization(data.optimization);
      }
    } finally {
      setOptLoading(false);
    }
  }

  useEffect(() => {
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

  useEffect(() => {
    let cancelled = false;
    async function run() {
      try {
        const res = await fetch("/api/simulate", {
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
        const data = (await res.json()) as { ok: boolean; simulation?: SimulationOutput };
        if (!cancelled && data.ok && data.simulation) {
          setResult(data.simulation);
          onSimulationUpdate({
            active: true,
            zoneId: selectedZone.id,
            floors,
            coveragePct,
            status: data.simulation.status,
            effectiveMaxFloors: data.simulation.effectiveMaxFloors,
          });
        }
      } catch {
        // Keep last preview
      }
    }
    run();
    return () => {
      cancelled = true;
    };
  }, [
    selectedZone.id,
    floors,
    landUse,
    groundFloorCommerce,
    lotAreaM2,
    coveragePct,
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
                {selectedBuilding && selectedBuilding.buildingId !== "plaza_peru"
                  ? selectedBuilding.displayName
                  : selectedZone.name}
              </span>
            </div>
            {selectedBuilding && selectedBuilding.buildingId !== "plaza_peru" && (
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
              onChange={(e) => setFloors(Number(e.target.value))}
              aria-label="Altura propuesta en pisos"
              className="urbe-slider mt-2 w-full"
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
                onChange={(e) => setLandUse(e.target.value as LandUseType)}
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
                onChange={(e) => setLotAreaM2(Number(e.target.value))}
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
              onChange={(e) => setCoveragePct(Number(e.target.value))}
              aria-label="Porcentaje de ocupación primer piso"
              className="urbe-slider mt-2 w-full"
            />
          </div>

          <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-stone-200 bg-[#FAF8F5] px-2.5 py-2 text-xs text-stone-700 transition-colors hover:border-stone-300">
            <input
              type="checkbox"
              checked={groundFloorCommerce}
              onChange={(e) => setGroundFloorCommerce(e.target.checked)}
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

            {result.status !== "compliant" && (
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

          {optimization && (
            <div className="rounded-lg border border-[#C2593F]/25 bg-[#FDF8F6] p-3.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 font-semibold text-[#9F412A]">
                  <Wand2 className="h-3.5 w-3.5 text-[#C2593F]" />
                  Cabida Óptima ({optimization.mode === "llm" ? "Mistral AI" : "PRC"})
                </span>
                <span className="font-mono text-[10px] tabular-nums text-emerald-700">
                  {optimization.recommendedFloors}P · {optimization.recommendedCoveragePct}% ocup.
                </span>
              </div>
              <p className="mt-1.5 text-[11px] leading-relaxed text-stone-700">
                {optimization.explanation}
              </p>
              <button
                type="button"
                onClick={() => {
                  if (optimization.recommendedZoneId !== selectedZone.id) {
                    onSelectZone(optimization.recommendedZoneId);
                  }
                  setFloors(optimization.recommendedFloors);
                  setCoveragePct(optimization.recommendedCoveragePct);
                  setLandUse(optimization.recommendedLandUse);
                  setGroundFloorCommerce(optimization.recommendedGroundFloorCommerce);
                  setOptimization(null);
                }}
                className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-semibold text-white transition-[background-color,transform] duration-150 hover:bg-emerald-700 active:scale-[0.98]"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Aplicar al modelo 3D
              </button>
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

          {/* Neighborhood Impact */}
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
          </div>
        </>
      )}
    </div>
  );
}
