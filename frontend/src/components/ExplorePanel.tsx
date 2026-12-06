import { useEffect, useRef, useState } from "react";
import {
  Building2,
  ChevronDown,
  Database,
  ExternalLink,
  FileDown,
  Globe,
  Loader2,
  MapPin,
  Ruler,
} from "lucide-react";
import { FeedbackEntry, SelectedBuildingInfo, ZoneCatalogEntry } from "../types";
import { isParkId } from "../utils/glbProcessor";
import { openPreCipReport } from "../utils/reportExport";

interface FirecrawlItem {
  url: string;
  title: string;
  description: string;
  domain: string;
}

interface FirecrawlResponse {
  ok: boolean;
  configured: boolean;
  cached?: boolean;
  mode?: "market" | "risk";
  scope?: "building" | "sector";
  targetLabel?: string;
  queryUsed?: string;
  summary?: string;
  estimatedUfM2?: string;
  typicalTypology?: string;
  riskLevel?: string;
  highlights?: string[];
  items?: FirecrawlItem[];
  error?: string;
}

interface ExplorePanelProps {
  zones: ZoneCatalogEntry[];
  selectedZone: ZoneCatalogEntry;
  selectedMeshName: string | null;
  selectedBuilding: SelectedBuildingInfo | null;
  availableMeshNames: string[];
  cromaConfigured: boolean;
  firecrawlConfigured: boolean;
  feedbackItems: FeedbackEntry[];
  onSelectZone: (zoneId: string) => void;
  onSimulateHere?: () => void;
}

interface SiiPropertyData {
  rol?: string;
  comuna?: string;
  comuna_code?: string;
  block?: number;
  lot?: number;
  address?: string;
  zone?: string;
  land_use?: string;
  appraisal_total?: number;
  appraisal_taxable?: number;
  appraisal_exempt?: number;
  land_area?: number | null;
  land_area_unit?: string;
  built_area_m2?: number;
  valuation_period?: string;
  valuation_year?: number;
  homogeneous_area?: {
    code?: string;
    area_range?: string;
    unit_value?: number;
  };
  served_from?: string;
  checked_at?: string;
}

interface SiiPayload {
  found?: boolean;
  rol?: string;
  served_from?: string;
  checked_at?: string;
  property?: SiiPropertyData;
  data?: {
    found?: boolean;
    rol?: string;
    served_from?: string;
    checked_at?: string;
    property?: SiiPropertyData;
  };
}

interface SiiPropertyResponse {
  ok: boolean;
  configured: boolean;
  cached?: boolean;
  error?: string;
  data?: SiiPayload;
}

interface CromaSearchResponse {
  ok: boolean;
  results?: {
    leychile?: {
      ok: boolean;
      configured: boolean;
      error?: string;
      data?: Record<string, unknown>;
    };
    contraloria?: {
      ok: boolean;
      configured: boolean;
      error?: string;
      data?: Record<string, unknown>;
    };
  };
}

function formatClp(value?: number) {
  if (typeof value !== "number" || Number.isNaN(value)) return "—";
  return new Intl.NumberFormat("es-CL", {
    style: "currency",
    currency: "CLP",
    maximumFractionDigits: 0,
  }).format(value);
}

function extractHits(raw?: Record<string, unknown>): Array<Record<string, unknown>> {
  if (!raw) return [];
  const inner =
    raw.data && typeof raw.data === "object" && !Array.isArray(raw.data)
      ? (raw.data as Record<string, unknown>)
      : raw;
  const list =
    (Array.isArray(inner.results) && inner.results) ||
    (Array.isArray(inner.items) && inner.items) ||
    (Array.isArray(inner.norms) && inner.norms) ||
    (Array.isArray(inner.dictamenes) && inner.dictamenes) ||
    (Array.isArray(inner.data) && inner.data) ||
    [];
  return list.slice(0, 4) as Array<Record<string, unknown>>;
}

export function ExplorePanel({
  zones,
  selectedZone,
  selectedMeshName,
  selectedBuilding,
  availableMeshNames,
  cromaConfigured,
  firecrawlConfigured,
  feedbackItems,
  onSelectZone,
  onSimulateHere,
}: ExplorePanelProps) {
  const [comuna, setComuna] = useState(selectedZone.sampleSiiRol.comuna);
  const [block, setBlock] = useState(String(selectedZone.sampleSiiRol.block));
  const [lot, setLot] = useState(String(selectedZone.sampleSiiRol.lot));
  const [siiLoading, setSiiLoading] = useState(false);
  const [siiResult, setSiiResult] = useState<SiiPropertyResponse | null>(null);
  const [exportingReport, setExportingReport] = useState(false);

  const [legalLoading, setLegalLoading] = useState(false);
  const [legalResult, setLegalResult] = useState<CromaSearchResponse | null>(null);
  const legalCacheRef = useRef<Map<string, CromaSearchResponse>>(new Map());

  const communeName = selectedZone.quadrant === "nunoa" ? "Ñuñoa" : "Las Condes";
  const [webLoadingMode, setWebLoadingMode] = useState<"market" | "risk" | null>(null);
  const [webResult, setWebResult] = useState<FirecrawlResponse | null>(null);

  useEffect(() => {
    setComuna(selectedZone.sampleSiiRol.comuna);
    setBlock(String(selectedZone.sampleSiiRol.block));
    setLot(String(selectedZone.sampleSiiRol.lot));
    setSiiResult(null);
  }, [selectedZone]);

  useEffect(() => {
    setWebResult(null);
  }, [selectedBuilding?.buildingId, selectedZone.id]);

  async function runBuildingWebContext(mode: "market" | "risk") {
    if (webLoadingMode) return;
    setWebLoadingMode(mode);
    try {
      const res = await fetch("/api/firecrawl/building", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode,
          buildingName: selectedBuilding?.displayName,
          buildingId: selectedBuilding?.buildingId,
          zoneName: selectedZone.name,
          streets: selectedZone.streets,
          commune: communeName,
          prcZone: selectedZone.prcZone,
          floors: selectedBuilding?.estimatedFloors,
          footprintM2: selectedBuilding?.footprintM2,
        }),
      });
      const data = (await res.json()) as FirecrawlResponse;
      setWebResult(data);
    } catch (err) {
      setWebResult({
        ok: false,
        configured: firecrawlConfigured,
        error: err instanceof Error ? err.message : "Error consultando Firecrawl",
      });
    } finally {
      setWebLoadingMode(null);
    }
  }

  useEffect(() => {
    if (!cromaConfigured || !selectedZone.cromaSearchHint) {
      setLegalResult(null);
      return;
    }

    const cached = legalCacheRef.current.get(selectedZone.id);
    if (cached) {
      setLegalResult(cached);
      return;
    }

    let cancelled = false;
    setLegalLoading(true);
    fetch("/api/croma/search", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: selectedZone.cromaSearchHint, source: "all" }),
    })
      .then((res) => res.json() as Promise<CromaSearchResponse>)
      .then((data) => {
        if (cancelled) return;
        legalCacheRef.current.set(selectedZone.id, data);
        setLegalResult(data);
      })
      .catch(() => {
        if (!cancelled) setLegalResult(null);
      })
      .finally(() => {
        if (!cancelled) setLegalLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedZone.id, selectedZone.cromaSearchHint, cromaConfigured]);

  async function handleSiiLookup() {
    setSiiLoading(true);
    try {
      const res = await fetch("/api/croma/property", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          comuna,
          block: Number(block),
          lot: Number(lot),
        }),
      });
      const data = (await res.json()) as SiiPropertyResponse;
      setSiiResult(data);
    } catch (err) {
      setSiiResult({
        ok: false,
        configured: cromaConfigured,
        error: err instanceof Error ? err.message : "Error de red",
      });
    } finally {
      setSiiLoading(false);
    }
  }

  const payload = siiResult?.data?.data ?? siiResult?.data;
  const prop = payload?.property;
  const siiNotFound = siiResult?.ok && payload?.found === false;

  async function handleExportPreCip() {
    if (exportingReport) return;
    let resolvedProp: SiiPropertyData | null = prop || null;

    if (!resolvedProp && cromaConfigured) {
      setExportingReport(true);
      try {
        const res = await fetch("/api/croma/property", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            comuna,
            block: Number(block),
            lot: Number(lot),
          }),
        });
        const data = (await res.json()) as SiiPropertyResponse;
        setSiiResult(data);
        const fetchedPayload = data?.data?.data ?? data?.data;
        resolvedProp = fetchedPayload?.property || null;
      } catch {
        // Proceed with report export even if SII lookup fails
      } finally {
        setExportingReport(false);
      }
    }

    openPreCipReport({
      zone: selectedZone,
      building: selectedBuilding,
      sii: resolvedProp,
      feedbackItems,
    });
  }
  const leyHits = extractHits(legalResult?.results?.leychile?.data);
  const cgrHits = extractHits(legalResult?.results?.contraloria?.data);
  const combinedHits: Array<Record<string, unknown> & { _src: string }> = [
    ...leyHits.slice(0, 2).map((h) => ({ ...h, _src: "Ley Chile" })),
    ...cgrHits.slice(0, 2).map((h) => ({ ...h, _src: "Contraloría" })),
  ];

  const isVacantLot = Boolean(selectedBuilding?.isVacantLot);
  const hasMeasuredBuilding =
    Boolean(selectedBuilding) &&
    !isVacantLot &&
    (selectedBuilding?.realHeightM || 0) > 0 &&
    !isParkId(selectedBuilding?.buildingId);

  const heightRatioPct =
    hasMeasuredBuilding && selectedZone.maxFloors > 0 && selectedBuilding
      ? Math.min(100, Math.round((selectedBuilding.estimatedFloors / selectedZone.maxFloors) * 100))
      : 0;
  const remainingFloors =
    hasMeasuredBuilding && selectedZone.maxFloors > 0 && selectedBuilding
      ? selectedZone.maxFloors - selectedBuilding.estimatedFloors
      : 0;
  const isOverPrc =
    hasMeasuredBuilding &&
    selectedZone.maxFloors > 0 &&
    Boolean(selectedBuilding && selectedBuilding.estimatedFloors > selectedZone.maxFloors);
  const hasGrowthPotential = hasMeasuredBuilding && remainingFloors >= 3;

  return (
    <div className="space-y-5">
      {/* Zone Switcher */}
      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <label
            htmlFor="zone-select"
            className="font-mono text-[10px] font-medium uppercase tracking-wider text-stone-400"
          >
            Manzana / Sector
          </label>
          {availableMeshNames.length > 0 && (
            <span className="font-mono text-[10px] tabular-nums text-stone-400">
              {availableMeshNames.length} volúmenes
            </span>
          )}
        </div>
        <select
          id="zone-select"
          value={selectedZone.id}
          onChange={(e) => onSelectZone(e.target.value)}
          className="w-full rounded-lg border border-stone-200/90 bg-[#FAF8F5] px-3 py-2 text-xs text-stone-900 outline-none transition-[border-color,background-color] duration-150 focus:border-[#C2593F] focus:bg-white"
        >
          {zones.map((z) => (
            <option key={z.id} value={z.id}>
              {z.name} ({z.prcZone.split(" ")[0]})
            </option>
          ))}
        </select>

        {/* Selected Building Elevation & Footprint Strip */}
        {(selectedBuilding || selectedMeshName) && (
          <div className="mt-3 rounded-lg border border-stone-200/80 bg-[#FAF8F5] p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs font-medium text-stone-900">
                <Ruler className="h-3.5 w-3.5 shrink-0 text-[#C2593F]" />
                <span className="truncate">
                  {selectedBuilding?.displayName || selectedMeshName?.replace(/_/g, " ")}
                </span>
              </span>
              {selectedZone.maxFloors > 0 && (isVacantLot || (hasMeasuredBuilding && selectedBuilding)) && (
                <span
                  className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] font-medium ${
                    isVacantLot || hasGrowthPotential
                      ? "bg-emerald-100/80 text-emerald-800"
                      : isOverPrc
                        ? "bg-amber-100/80 text-amber-800"
                        : "bg-stone-200/80 text-stone-700"
                  }`}
                >
                  {isVacantLot
                    ? `Terreno libre · Hasta ${selectedZone.maxFloors}P`
                    : isOverPrc
                      ? `Preexistente sobre PRC (${selectedZone.maxFloors}P)`
                      : hasGrowthPotential
                        ? `Potencial +${remainingFloors}P`
                        : `Consolidado (${selectedBuilding?.estimatedFloors}/${selectedZone.maxFloors}P)`}
                </span>
              )}
            </div>

            {isVacantLot && selectedBuilding && (
              <p className="mt-2 border-t border-stone-200/70 pt-2 text-[11px] leading-relaxed text-emerald-800">
                Terreno vacío (~{selectedBuilding.footprintM2.toLocaleString("es-CL")} m²). Apto para
                simular un proyecto nuevo según PRC {selectedZone.prcZone.split(" ")[0]}.
              </p>
            )}

            {hasMeasuredBuilding && selectedBuilding && (
              <div className="mt-2.5 space-y-2 border-t border-stone-200/70 pt-2.5">
                <div className="flex items-center justify-between font-mono text-[11px] tabular-nums">
                  <span className="text-stone-500">
                    Cota{" "}
                    <strong className="font-semibold text-stone-900">
                      {selectedBuilding.realHeightM} m
                    </strong>{" "}
                    <span className="text-[#C2593F]">(~{selectedBuilding.estimatedFloors}P)</span>
                  </span>
                  <span className="text-stone-500">
                    Huella{" "}
                    <strong className="font-semibold text-stone-900">
                      {selectedBuilding.footprintM2.toLocaleString("es-CL")} m²
                    </strong>
                  </span>
                </div>

                {selectedZone.maxFloors > 0 && (
                  <div>
                    <div className="h-1 w-full overflow-hidden rounded-full bg-stone-200/70">
                      <div
                        className={`h-full rounded-full transition-[width] duration-200 ${
                          isOverPrc
                            ? "bg-amber-500"
                            : hasGrowthPotential
                              ? "bg-emerald-500"
                              : "bg-[#C2593F]"
                        }`}
                        style={{ width: `${heightRatioPct}%` }}
                      />
                    </div>
                    <div className="mt-1 flex justify-between font-mono text-[9px] tabular-nums text-stone-400">
                      <span>0P</span>
                      <span>
                        Uso de altura normativa: {selectedBuilding.estimatedFloors}/
                        {selectedZone.maxFloors}P
                      </span>
                    </div>
                  </div>
                )}

                {isOverPrc && (
                  <p className="text-[11px] leading-relaxed text-amber-800">
                    Edificio preexistente construido bajo normativa anterior (Art. 62 LGUC). Se
                    muestra como contexto urbano.
                  </p>
                )}
                {hasGrowthPotential && (
                  <p className="text-[11px] leading-relaxed text-emerald-800">
                    Predio subutilizado: admite hasta {selectedZone.maxFloors}P (+{remainingFloors}P
                    de potencial constructivo).
                  </p>
                )}
              </div>
            )}

            {!isParkId(selectedZone.id) && onSimulateHere && (
              <button
                type="button"
                onClick={onSimulateHere}
                className="mt-2.5 flex w-full items-center justify-center rounded-md border border-[#C2593F]/30 bg-[#FDF8F6] px-2.5 py-1.5 text-[11px] font-medium text-[#9F412A] transition-colors hover:bg-[#F9EFEA]"
              >
                {isVacantLot
                  ? "Simular edificio en este terreno →"
                  : "Simular nuevo proyecto en este predio →"}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Selected Zone PRC Sheet */}
      <div className="border-t border-stone-200/80 pt-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold tracking-tight text-stone-900">
              {selectedZone.name}
            </h3>
            <p className="mt-0.5 flex items-center gap-1 text-[11px] text-stone-500">
              <MapPin className="h-3 w-3 shrink-0 text-stone-400" />
              {selectedZone.streets}
            </p>
          </div>
          <span className="shrink-0 rounded bg-[#C2593F]/10 px-2 py-0.5 font-mono text-[10px] font-medium text-[#9F412A]">
            {selectedZone.prcZone.split(" ")[0]}
          </span>
        </div>

        <p className="mt-2.5 text-xs leading-relaxed text-stone-600">{selectedZone.summary}</p>

        {/* Hairline 3-column Metric Grid */}
        <div className="mt-3.5 grid grid-cols-3 divide-x divide-stone-200/80 border-y border-stone-200/80 py-2.5">
          <div className="pr-2">
            <div className="text-[10px] text-stone-400">Altura Máx.</div>
            <div className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-stone-900">
              {selectedZone.maxFloors === 0
                ? "Protegida"
                : `${selectedZone.maxFloors}P / ${selectedZone.maxHeightM}m`}
            </div>
          </div>
          <div className="px-2.5">
            <div className="text-[10px] text-stone-400">Constructib.</div>
            <div className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-stone-900">
              {selectedZone.floorAreaRatio || "0.0"}
            </div>
          </div>
          <div className="pl-2.5">
            <div className="text-[10px] text-stone-400">Avalúo Est.</div>
            <div className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-stone-900">
              {selectedZone.estimatedAppraisalUfM2
                ? `${selectedZone.estimatedAppraisalUfM2} UF/m²`
                : "BNUP"}
            </div>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            {selectedZone.allowedUses.map((use) => (
              <span
                key={use}
                className="rounded bg-stone-100 px-2 py-0.5 text-[10px] capitalize text-stone-600"
              >
                {use.replace("_", " ")}
              </span>
            ))}
            {selectedZone.gastronomySetbackException && (
              <span className="rounded bg-amber-50 px-2 py-0.5 text-[10px] text-amber-800">
                Excepción gastronomía
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={handleExportPreCip}
            disabled={exportingReport}
            className="inline-flex items-center gap-1.5 rounded-md border border-stone-200/90 bg-white px-2.5 py-1 text-[11px] font-medium text-stone-700 transition-[color,background-color,border-color,transform] duration-150 hover:border-stone-300 hover:bg-stone-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C2593F]/35 active:scale-[0.98] disabled:opacity-60"
          >
            {exportingReport ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#C2593F]" />
            ) : (
              <FileDown className="h-3.5 w-3.5 text-[#C2593F]" />
            )}
            {exportingReport ? "Consultando SII..." : "Exportar Pre-CIP"}
          </button>
        </div>
      </div>

      {/* Live Croma Mapas SII Lookup (Collapsible) */}
      <details className="group border-t border-stone-200/80 pt-3.5">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-xs font-semibold text-stone-900 [&::-webkit-details-marker]:hidden">
          <div className="flex items-center gap-1.5">
            <Database className="h-3.5 w-3.5 text-stone-500" />
            <span>Catastro SII</span>
          </div>
          <ChevronDown className="h-3.5 w-3.5 text-stone-400 transition-transform duration-150 group-open:rotate-180" />
        </summary>

        <div className="mt-2.5 grid grid-cols-3 gap-2">
          <div>
            <label className="text-[10px] text-stone-400">Comuna / Cód</label>
            <input
              value={comuna}
              onChange={(e) => setComuna(e.target.value)}
              className="mt-0.5 w-full rounded-md border border-stone-200/90 bg-[#FAF8F5] px-2 py-1.5 font-mono text-xs text-stone-900 outline-none transition-[border-color,background-color] duration-150 focus:border-[#C2593F] focus:bg-white"
            />
          </div>
          <div>
            <label className="text-[10px] text-stone-400">Manzana</label>
            <input
              type="number"
              value={block}
              onChange={(e) => setBlock(e.target.value)}
              className="mt-0.5 w-full rounded-md border border-stone-200/90 bg-[#FAF8F5] px-2 py-1.5 font-mono text-xs tabular-nums text-stone-900 outline-none transition-[border-color,background-color] duration-150 focus:border-[#C2593F] focus:bg-white"
            />
          </div>
          <div>
            <label className="text-[10px] text-stone-400">Predio</label>
            <input
              type="number"
              value={lot}
              onChange={(e) => setLot(e.target.value)}
              className="mt-0.5 w-full rounded-md border border-stone-200/90 bg-[#FAF8F5] px-2 py-1.5 font-mono text-xs tabular-nums text-stone-900 outline-none transition-[border-color,background-color] duration-150 focus:border-[#C2593F] focus:bg-white"
            />
          </div>
        </div>

        <button
          type="button"
          onClick={handleSiiLookup}
          disabled={siiLoading}
          className="mt-2.5 flex w-full items-center justify-center gap-2 rounded-lg bg-[#C2593F] px-3 py-2 text-xs font-medium text-white transition-[background-color,transform] duration-150 hover:bg-[#A84931] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C2593F]/45 active:scale-[0.98] disabled:opacity-50"
        >
          {siiLoading ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Building2 className="h-3.5 w-3.5" />
          )}
          Consultar Rol SII
        </button>

        {siiResult && (
          <div className="mt-3 rounded-lg border border-stone-200 bg-[#FAF8F5] p-3 text-xs">
            {!siiResult.ok ? (
              <p className="text-amber-800">
                {siiResult.error || "No se pudo consultar SII."}
                {!siiResult.configured &&
                  " Agrega CROMA_API_KEY en tu archivo .env y reinicia el backend."}
              </p>
            ) : siiNotFound ? (
              <p className="text-amber-800">
                Rol {payload?.rol || `${comuna}-${block}-${lot}`} no encontrado en SII Mapas.
              </p>
            ) : prop ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2 border-b border-stone-200 pb-2">
                  <span className="font-mono font-semibold text-emerald-700">
                    ROL {prop.rol || `${comuna}-${block}-${lot}`}
                  </span>
                  <span className="font-mono text-[10px] text-stone-500">
                    {prop.valuation_period || payload?.served_from || prop.served_from || "live"}
                  </span>
                </div>
                {prop.address && <p className="font-medium text-stone-900">{prop.address}</p>}
                <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px]">
                  <div className="flex justify-between gap-1">
                    <span className="text-stone-500">Destino</span>
                    <span className="truncate text-stone-800">{prop.land_use || "—"}</span>
                  </div>
                  <div className="flex justify-between gap-1">
                    <span className="text-stone-500">Avalúo</span>
                    <span className="font-mono tabular-nums text-stone-900">
                      {formatClp(prop.appraisal_total)}
                    </span>
                  </div>
                  <div className="flex justify-between gap-1">
                    <span className="text-stone-500">Afecto</span>
                    <span className="font-mono tabular-nums text-stone-700">
                      {formatClp(prop.appraisal_taxable)}
                    </span>
                  </div>
                  <div className="flex justify-between gap-1">
                    <span className="text-stone-500">Exento</span>
                    <span className="font-mono tabular-nums text-stone-700">
                      {formatClp(prop.appraisal_exempt)}
                    </span>
                  </div>
                  <div className="flex justify-between gap-1">
                    <span className="text-stone-500">Terreno</span>
                    <span className="font-mono tabular-nums text-stone-800">
                      {prop.land_area ? `${prop.land_area} ${prop.land_area_unit || "m²"}` : "—"}
                    </span>
                  </div>
                  <div className="flex justify-between gap-1">
                    <span className="text-stone-500">Edificado</span>
                    <span className="font-mono tabular-nums text-stone-800">
                      {prop.built_area_m2 ? `${prop.built_area_m2} m²` : "—"}
                    </span>
                  </div>
                </div>
                {prop.homogeneous_area?.unit_value && (
                  <div className="border-t border-stone-200 pt-2 text-[10px] text-stone-600">
                    Área Homogénea{" "}
                    <span className="font-mono text-[#C2593F]">{prop.homogeneous_area.code}</span>:{" "}
                    <span className="font-mono font-semibold tabular-nums text-stone-900">
                      {formatClp(prop.homogeneous_area.unit_value)}/m²
                    </span>
                    {prop.homogeneous_area.area_range
                      ? ` (${prop.homogeneous_area.area_range} m²)`
                      : ""}
                  </div>
                )}
              </div>
            ) : (
              <pre className="max-h-36 overflow-auto font-mono text-[10px] text-stone-700">
                {JSON.stringify(siiResult.data, null, 2)}
              </pre>
            )}
          </div>
        )}
      </details>

      {/* Automatic Legal & Jurisprudence Context (Croma, Collapsible) */}
      {(legalLoading || combinedHits.length > 0) && (
        <details className="group border-t border-stone-200/80 pt-3.5">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 [&::-webkit-details-marker]:hidden">
            <span className="font-mono text-[10px] font-medium uppercase tracking-wider text-stone-500">
              Jurisprudencia y Normas · {selectedZone.prcZone.split(" ")[0]}
            </span>
            <div className="flex items-center gap-1.5">
              {legalLoading ? (
                <Loader2 className="h-3 w-3 animate-spin text-stone-400" />
              ) : (
                <span className="font-mono text-[10px] tabular-nums text-stone-400">
                  {combinedHits.length}
                </span>
              )}
              <ChevronDown className="h-3.5 w-3.5 text-stone-400 transition-transform duration-150 group-open:rotate-180" />
            </div>
          </summary>

          {combinedHits.length > 0 && (
            <div className="mt-2.5 divide-y divide-stone-200/70">
              {combinedHits.map((item, idx) => {
                const titleText = String(
                  item.name ||
                    item.title ||
                    item.titulo ||
                    item.materia ||
                    (typeof item.subject === "string" ? item.subject : "") ||
                    "Registro oficial"
                );
                const subText =
                  item.name && item.title
                    ? String(item.title)
                    : String(item.excerpt || item.snippet || item.resumen || item.subject || "");
                const dateOrNum = [
                  item.number || item.numero ? `#${String(item.number || item.numero)}` : "",
                  item.publication_date || item.issued_date || item.date || item.fecha || "",
                ]
                  .filter(Boolean)
                  .join(" · ");
                const externalUrl =
                  typeof item.url === "string"
                    ? item.url
                    : typeof item.link === "string"
                      ? item.link
                      : null;

                return (
                  <div key={idx} className="py-2.5 text-[11px]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[10px] font-medium text-[#9F412A]">
                        {item._src} {dateOrNum ? `· ${dateOrNum}` : ""}
                      </span>
                      {externalUrl && (
                        <a
                          href={externalUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-0.5 font-mono text-[10px] text-stone-400 transition-colors hover:text-[#C2593F]"
                        >
                          Ver <ExternalLink className="h-2.5 w-2.5" />
                        </a>
                      )}
                    </div>
                    <p className="mt-1 font-medium leading-snug text-stone-800">{titleText}</p>
                    {subText && subText !== titleText && (
                      <p className="mt-0.5 leading-relaxed text-stone-500">{subText}</p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </details>
      )}

      {/* Real Estate & Regulatory Risk Intelligence */}
      <div className="border-t border-stone-200/80 pt-4">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-stone-900">
          <Globe className="h-3.5 w-3.5 text-[#C2593F]" />
          <span>Mercado y Riesgo</span>
        </div>

        <div className="mt-2.5 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => runBuildingWebContext("market")}
            disabled={webLoadingMode !== null}
            className="flex items-center justify-center gap-1.5 rounded-lg border border-[#C2593F]/30 bg-[#FDF8F6] px-2.5 py-2 text-[11px] font-medium text-[#9F412A] transition-[background-color,border-color,transform] duration-150 hover:border-[#C2593F]/50 hover:bg-[#FAF0EC] active:scale-[0.98] disabled:opacity-50"
          >
            {webLoadingMode === "market" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Building2 className="h-3.5 w-3.5 text-[#C2593F]" />
            )}
            <span>Benchmark UF/m²</span>
          </button>

          <button
            type="button"
            onClick={() => runBuildingWebContext("risk")}
            disabled={webLoadingMode !== null}
            className="flex items-center justify-center gap-1.5 rounded-lg border border-stone-200/90 bg-white px-2.5 py-2 text-[11px] font-medium text-stone-700 transition-[background-color,border-color,transform] duration-150 hover:border-stone-300 hover:bg-stone-50 active:scale-[0.98] disabled:opacity-50"
          >
            {webLoadingMode === "risk" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Globe className="h-3.5 w-3.5 text-stone-500" />
            )}
            <span>Riesgo PRC / DOM</span>
          </button>
        </div>

        {webResult && (
          <div className="mt-3 space-y-2.5">
            {!webResult.ok ? (
              <p className="rounded-md border border-amber-200 bg-amber-50 p-2 text-[11px] text-amber-800">
                {webResult.error || "No se pudo consultar Firecrawl."}
              </p>
            ) : (
              <>
                <div className="rounded-lg border border-stone-200/80 bg-[#FAF8F5] p-3 text-[11px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] font-medium uppercase tracking-wider text-[#9F412A]">
                      {webResult.mode === "risk" ? "Riesgo Regulatorio" : "Mercado Entorno"} ·{" "}
                      {webResult.targetLabel}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {webResult.riskLevel && (
                        <span
                          className={`rounded px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase ${
                            webResult.riskLevel.toLowerCase().includes("alto")
                              ? "bg-red-100 text-red-700"
                              : webResult.riskLevel.toLowerCase().includes("medio")
                                ? "bg-amber-100 text-amber-800"
                                : "bg-emerald-100 text-emerald-800"
                          }`}
                        >
                          {webResult.riskLevel}
                        </span>
                      )}
                      {webResult.cached && (
                        <span className="font-mono text-[9px] text-stone-400">Caché</span>
                      )}
                    </div>
                  </div>

                  {webResult.mode === "market" &&
                    (webResult.estimatedUfM2 || webResult.typicalTypology) && (
                      <div className="mt-2 grid grid-cols-2 gap-2 border-y border-stone-200/70 py-2">
                        <div>
                          <div className="text-[10px] text-stone-400">Precio ref.</div>
                          <div className="font-mono text-xs font-semibold tabular-nums text-stone-900">
                            {webResult.estimatedUfM2 || "—"}
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] text-stone-400">Tipología</div>
                          <div className="truncate font-mono text-xs font-semibold text-stone-900">
                            {webResult.typicalTypology || "—"}
                          </div>
                        </div>
                      </div>
                    )}

                  {webResult.summary && (
                    <p className="mt-2 font-medium leading-relaxed text-stone-800">
                      {webResult.summary}
                    </p>
                  )}

                  {webResult.highlights && webResult.highlights.length > 0 && (
                    <ul className="mt-2 space-y-1 border-t border-stone-200/70 pt-2 text-stone-600">
                      {webResult.highlights.map((h, i) => (
                        <li key={i} className="flex gap-1.5">
                          <span className="font-mono text-[#C2593F]">—</span>
                          <span>{h}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {(webResult.items || []).length === 0 ? (
                  <p className="text-[11px] text-stone-500">
                    Sin fuentes web relevantes para este sector.
                  </p>
                ) : (
                  <div className="divide-y divide-stone-200/70">
                    {(webResult.items || []).map((item, idx) => (
                      <div
                        key={idx}
                        className="flex items-center justify-between gap-2 py-2 text-[11px]"
                      >
                        <div className="min-w-0">
                          <span className="font-mono text-[10px] text-[#9F412A]">
                            {item.domain || "Web"}
                          </span>
                          <p className="truncate font-medium text-stone-800">{item.title}</p>
                        </div>
                        {item.url && (
                          <a
                            href={item.url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex shrink-0 items-center gap-0.5 font-mono text-[10px] text-stone-500 transition-colors hover:text-[#C2593F]"
                          >
                            Abrir <ExternalLink className="h-2.5 w-2.5" />
                          </a>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
