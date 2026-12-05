import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Ruler, Sliders, XCircle } from "lucide-react";
import {
  LandUseType,
  SelectedBuildingInfo,
  SimulationOutput,
  SimulationPreviewState,
  ZoneCatalogEntry,
} from "../types";

interface SimulatorPanelProps {
  selectedZone: ZoneCatalogEntry;
  selectedBuilding: SelectedBuildingInfo | null;
  onSimulationUpdate: (preview: SimulationPreviewState) => void;
}

export function SimulatorPanel({
  selectedZone,
  selectedBuilding,
  onSimulationUpdate,
}: SimulatorPanelProps) {
  const [floors, setFloors] = useState(
    selectedZone.id === "plaza_peru" ? 4 : Math.max(4, selectedZone.currentFloors)
  );
  const [landUse, setLandUse] = useState<LandUseType>(
    selectedZone.allowedUses[0] === "area_verde" ? "mixto" : selectedZone.allowedUses[0] || "mixto"
  );
  const [lotAreaM2, setLotAreaM2] = useState(1800);
  const [coveragePct, setCoveragePct] = useState(45);
  const [groundFloorCommerce, setGroundFloorCommerce] = useState(true);
  const [result, setResult] = useState<SimulationOutput | null>(null);

  useEffect(() => {
    setFloors(
      selectedZone.id === "plaza_peru" ? 4 : Math.max(4, selectedZone.currentFloors)
    );
    setLandUse(
      selectedZone.allowedUses[0] === "area_verde" ? "mixto" : selectedZone.allowedUses[0] || "mixto"
    );
  }, [selectedZone.id, selectedZone.currentFloors, selectedZone.allowedUses]);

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
  }, [selectedZone.id, floors, landUse, groundFloorCommerce, lotAreaM2, coveragePct, onSimulationUpdate]);

  const statusBadge =
    result?.status === "violation"
      ? {
          cls: "border-red-500/40 bg-red-500/10 text-red-200",
          icon: <XCircle className="h-4 w-4 text-red-400" />,
          label: "Incumple Normativa PRC",
        }
      : result?.status === "warning"
        ? {
            cls: "border-amber-500/40 bg-amber-500/10 text-amber-200",
            icon: <AlertTriangle className="h-4 w-4 text-amber-400" />,
            label: "Al Límite Normativo",
          }
        : {
            cls: "border-emerald-500/40 bg-emerald-500/10 text-emerald-200",
            icon: <CheckCircle2 className="h-4 w-4 text-emerald-400" />,
            label: "Cumple Normativa PRC",
          };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-white/10 bg-zinc-900/70 p-3.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-100">
            <Sliders className="h-3.5 w-3.5 text-violet-400" />
            <span>Simulador en 3D · {selectedZone.name}</span>
          </div>
          <span className="font-mono text-[10px] text-zinc-400">
            {selectedZone.prcZone.split(" ")[0]}
          </span>
        </div>

        {selectedBuilding &&
          selectedBuilding.realHeightM > 0 &&
          selectedBuilding.buildingId !== "plaza_peru" && (
            <button
              type="button"
              onClick={() => {
                setFloors(Math.min(30, Math.max(1, selectedBuilding.estimatedFloors)));
                setLotAreaM2(
                  Math.max(400, Math.round((selectedBuilding.footprintM2 * 1.45) / 50) * 50)
                );
              }}
              className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] font-medium text-emerald-200 transition hover:bg-emerald-500/20"
            >
              <Ruler className="h-3.5 w-3.5 text-emerald-300" />
              Cargar medidas de {selectedBuilding.displayName} ({selectedBuilding.estimatedFloors}P ·{" "}
              {selectedBuilding.footprintM2}m²)
            </button>
          )}

        <div className="mt-3 space-y-3">
          <div>
            <div className="flex justify-between text-xs">
              <span className="text-zinc-400">Altura propuesta (pisos)</span>
              <span className="font-mono font-semibold text-violet-300">
                {floors} pisos (~{(floors * 3.5).toFixed(1)} m)
              </span>
            </div>
            <input
              type="range"
              min={1}
              max={30}
              value={floors}
              onChange={(e) => setFloors(Number(e.target.value))}
              className="mt-1.5 w-full accent-violet-500"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] text-zinc-400">Uso propuesto</label>
              <select
                value={landUse}
                onChange={(e) => setLandUse(e.target.value as LandUseType)}
                className="mt-1 w-full rounded-lg border border-white/10 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-100 outline-none focus:border-violet-500"
              >
                <option value="oficinas">Oficinas</option>
                <option value="mixto">Uso Mixto</option>
                <option value="comercio">Comercio / Gastronomía</option>
                <option value="residencial">Residencial</option>
              </select>
            </div>
            <div>
              <label className="text-[11px] text-zinc-400">Superficie terreno (m²)</label>
              <input
                type="number"
                min={300}
                max={15000}
                step={100}
                value={lotAreaM2}
                onChange={(e) => setLotAreaM2(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-white/10 bg-zinc-950 px-2.5 py-1.5 font-mono text-xs text-zinc-100 outline-none focus:border-violet-500"
              />
            </div>
          </div>

          <div>
            <div className="flex justify-between text-xs">
              <span className="text-zinc-400">Ocupación primer piso</span>
              <span className="font-mono text-zinc-200">{coveragePct}%</span>
            </div>
            <input
              type="range"
              min={20}
              max={85}
              step={5}
              value={coveragePct}
              onChange={(e) => setCoveragePct(Number(e.target.value))}
              className="mt-1 w-full accent-violet-500"
            />
          </div>

          <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-white/5 bg-zinc-950/60 px-2.5 py-2 text-xs text-zinc-300">
            <input
              type="checkbox"
              checked={groundFloorCommerce}
              onChange={(e) => setGroundFloorCommerce(e.target.checked)}
              className="rounded accent-violet-500"
            />
            <span>Placa comercial en 1er piso (+1 piso incentivo si aplica)</span>
          </label>
        </div>
      </div>

      {result && (
        <>
          <div className={`flex items-center gap-2.5 rounded-xl border p-3 ${statusBadge.cls}`}>
            {statusBadge.icon}
            <div>
              <div className="text-xs font-semibold">{statusBadge.label}</div>
              <div className="text-[11px] opacity-85">
                Constructibilidad: {result.proposedConstructibilidad} · Edificado:{" "}
                {result.proposedBuiltAreaM2.toLocaleString("es-CL")} m²
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            {result.checks.map((chk, idx) => (
              <div
                key={idx}
                className="rounded-lg border border-white/10 bg-zinc-900/60 p-2.5 text-xs"
              >
                <div className="flex items-center justify-between">
                  <span className="font-medium text-zinc-200">{chk.label}</span>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                      chk.status === "violation"
                        ? "bg-red-500/20 text-red-300"
                        : chk.status === "warning"
                          ? "bg-amber-500/20 text-amber-300"
                          : "bg-emerald-500/20 text-emerald-300"
                    }`}
                  >
                    {chk.status === "violation"
                      ? "Rechazo"
                      : chk.status === "warning"
                        ? "Límite"
                        : "OK"}
                  </span>
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-zinc-400">{chk.detail}</p>
              </div>
            ))}
          </div>

          <div className="rounded-xl border border-white/10 bg-zinc-900/70 p-3.5">
            <h4 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              Impacto en el Barrio
            </h4>
            <div className="mt-2 grid grid-cols-3 gap-2 text-center">
              <div className="rounded-lg bg-zinc-950/70 p-2">
                <div className="text-[10px] text-zinc-500">Usuarios/día</div>
                <div className="font-mono text-xs font-semibold text-zinc-100">
                  {result.impact.estimatedDailyUsers.toLocaleString("es-CL")}
                </div>
              </div>
              <div className="rounded-lg bg-zinc-950/70 p-2">
                <div className="text-[10px] text-zinc-500">Viajes/día</div>
                <div className="font-mono text-xs font-semibold text-zinc-100">
                  {result.impact.estimatedDailyTrips.toLocaleString("es-CL")}
                </div>
              </div>
              <div className="rounded-lg bg-zinc-950/70 p-2">
                <div className="text-[10px] text-zinc-500">Sombra</div>
                <div className="font-mono text-xs font-semibold text-zinc-100">
                  {result.impact.shadowRisk}
                </div>
              </div>
            </div>
            <ul className="mt-2.5 space-y-1 text-[11px] text-zinc-300">
              {result.impact.mitigations.map((m, i) => (
                <li key={i} className="flex gap-1.5">
                  <span className="text-violet-400">•</span>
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
