import { RefObject } from "react";
import { LayerType, SelectedBuildingInfo, ZoneCatalogEntry } from "../../types";
import { isParkId } from "../../utils/glbProcessor";

interface SceneHudProps {
  selectedZone: ZoneCatalogEntry | undefined;
  selectedBuilding: SelectedBuildingInfo | null;
  activeLayer: LayerType;
  compassRef: RefObject<HTMLDivElement>;
  regionalView?: boolean;
}

export function SceneHud({
  selectedZone,
  selectedBuilding,
  activeLayer,
  compassRef,
  regionalView,
}: SceneHudProps) {
  return (
    <>
      {/* Top-right Architectural Compass Rose (tracks live camera azimuth) */}
      <div
        ref={compassRef}
        aria-label="Rosa de los vientos"
        title="Orientación cardinal (Norte real -Z)"
        className={`pointer-events-none absolute right-4 z-10 flex h-14 w-14 items-center justify-center rounded-full border border-stone-200/75 bg-white/85 shadow-[0_1px_3px_rgba(28,25,23,0.05)] backdrop-blur-md ${
          regionalView ? "top-4" : "top-3 md:top-14"
        }`}
      >
        <div
          className="relative h-full w-full"
          style={{ transform: "rotate(var(--compass-deg, 0deg))" }}
        >
          <span
            className="absolute left-1/2 top-1 -translate-x-1/2 font-mono text-[9px] font-semibold leading-none text-[#C2593F]"
            style={{ transform: "translateX(-50%) rotate(calc(-1 * var(--compass-deg, 0deg)))" }}
          >
            N
          </span>
          <span
            className="absolute bottom-1 left-1/2 -translate-x-1/2 font-mono text-[8px] font-medium leading-none text-stone-400"
            style={{ transform: "translateX(-50%) rotate(calc(-1 * var(--compass-deg, 0deg)))" }}
          >
            S
          </span>
          <span
            className="absolute right-1.5 top-1/2 -translate-y-1/2 font-mono text-[8px] font-medium leading-none text-stone-400"
            style={{ transform: "translateY(-50%) rotate(calc(-1 * var(--compass-deg, 0deg)))" }}
          >
            E
          </span>
          <span
            className="absolute left-1.5 top-1/2 -translate-y-1/2 font-mono text-[8px] font-medium leading-none text-stone-400"
            style={{ transform: "translateY(-50%) rotate(calc(-1 * var(--compass-deg, 0deg)))" }}
          >
            O
          </span>
          <svg viewBox="0 0 32 32" className="absolute inset-0 m-auto h-6 w-6" aria-hidden="true">
            <polygon points="16,4 19,16 13,16" fill="#C2593F" />
            <polygon points="16,28 19,16 13,16" fill="#d6d3d1" />
            <line x1="9" y1="16" x2="23" y2="16" stroke="#a8a29e" strokeWidth="1" />
            <circle cx="16" cy="16" r="1.5" fill="#ffffff" stroke="#78716c" strokeWidth="1" />
          </svg>
        </div>
      </div>
      {!regionalView && (
        <>
          {/* Bottom-left HUD Selection Pill */}
          <div className="pointer-events-none absolute bottom-4 left-4 flex flex-col gap-2">
        <div className="pointer-events-auto rounded-lg border border-stone-200/75 bg-white/85 px-3 py-1.5 shadow-[0_1px_3px_rgba(28,25,23,0.05)] backdrop-blur-md">
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-stone-900">
            <span>{selectedBuilding?.displayName || selectedZone?.name || "Sector El Golf"}</span>
            {selectedBuilding?.isVacantLot ? (
              <span className="font-mono text-[10px] tabular-nums text-emerald-700">
                {selectedBuilding.footprintM2.toLocaleString("es-CL")} m²
                {selectedZone && selectedZone.maxFloors > 0
                  ? ` · Hasta ${selectedZone.maxFloors}P`
                  : ""}
              </span>
            ) : (
              selectedBuilding &&
              selectedBuilding.realHeightM > 0 &&
              !isParkId(selectedBuilding.buildingId) && (
                <span className="font-mono text-[10px] tabular-nums text-stone-500">
                  {selectedBuilding.realHeightM}m · ~{selectedBuilding.estimatedFloors}P ·{" "}
                  {selectedBuilding.footprintM2}m²
                </span>
              )
            )}
          </div>
        </div>
      </div>

      {/* Bottom-right Active Layer Legend */}
      <div className="pointer-events-none absolute bottom-4 right-4 hidden rounded-lg border border-stone-200/75 bg-white/85 px-3 py-1.5 text-[10px] text-stone-600 shadow-[0_1px_3px_rgba(28,25,23,0.05)] backdrop-blur-md sm:block">
        {activeLayer === "prc" && (
          <div className="flex items-center gap-3">
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-emerald-600" /> Área Verde
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-stone-300" /> Media (≤12P)
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#e29578]" /> Alta (15–20P)
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#c2593f]" /> Eje Metro (24–26P)
            </span>
          </div>
        )}
        {activeLayer === "landuse" && (
          <div className="flex items-center gap-3">
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-emerald-600" /> Parque
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-blue-500" /> Oficinas
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#c2593f]" /> Mixto
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-sky-500" /> Residencial
            </span>
          </div>
        )}
        {activeLayer === "appraisal" && (
          <div className="flex items-center gap-3">
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-sky-400" /> &lt;105 UF/m²
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-yellow-500" /> 105–120
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-orange-600" /> 120–135
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-red-600" /> &gt;135 UF/m²
            </span>
          </div>
        )}
        {activeLayer === "participation" && (
          <div className="flex items-center gap-3">
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-stone-300" /> 0 aportes
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#e29578]" /> 1 aporte
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#c2593f]" /> 2+ aportes vecinos
            </span>
          </div>
        )}
          </div>
        </>
      )}
    </>
  );
}
