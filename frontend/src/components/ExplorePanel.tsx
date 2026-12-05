import { useEffect, useState } from "react";
import { Building2, Database, FileText, Loader2, MapPin, Ruler, Search, ShieldCheck } from "lucide-react";
import { SelectedBuildingInfo, ZoneCatalogEntry } from "../types";

interface ExplorePanelProps {
  zones: ZoneCatalogEntry[];
  selectedZone: ZoneCatalogEntry;
  selectedMeshName: string | null;
  selectedBuilding: SelectedBuildingInfo | null;
  availableMeshNames: string[];
  cromaConfigured: boolean;
  onSelectZone: (zoneId: string) => void;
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
  onSelectZone,
}: ExplorePanelProps) {
  const [comuna, setComuna] = useState(selectedZone.sampleSiiRol.comuna);
  const [block, setBlock] = useState(String(selectedZone.sampleSiiRol.block));
  const [lot, setLot] = useState(String(selectedZone.sampleSiiRol.lot));
  const [siiLoading, setSiiLoading] = useState(false);
  const [siiResult, setSiiResult] = useState<SiiPropertyResponse | null>(null);

  const [searchQuery, setSearchQuery] = useState(selectedZone.cromaSearchHint);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchResult, setSearchResult] = useState<CromaSearchResponse | null>(null);

  useEffect(() => {
    setComuna(selectedZone.sampleSiiRol.comuna);
    setBlock(String(selectedZone.sampleSiiRol.block));
    setLot(String(selectedZone.sampleSiiRol.lot));
    setSearchQuery(selectedZone.cromaSearchHint);
  }, [selectedZone]);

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

  async function handleCromaSearch() {
    if (!searchQuery.trim()) return;
    setSearchLoading(true);
    try {
      const res = await fetch("/api/croma/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: searchQuery, source: "all" }),
      });
      const data = (await res.json()) as CromaSearchResponse;
      setSearchResult(data);
    } catch {
      setSearchResult({ ok: false });
    } finally {
      setSearchLoading(false);
    }
  }

  const payload = siiResult?.data?.data ?? siiResult?.data;
  const prop = payload?.property;
  const siiNotFound = siiResult?.ok && payload?.found === false;
  const leyHits = extractHits(searchResult?.results?.leychile?.data);
  const cgrHits = extractHits(searchResult?.results?.contraloria?.data);
  const combinedHits: Array<Record<string, unknown> & { _src: string }> = [
    ...leyHits.map((h) => ({ ...h, _src: "Ley Chile" })),
    ...cgrHits.map((h) => ({ ...h, _src: "Contraloría" })),
  ];

  return (
    <div className="space-y-4">
      {/* Zone Switcher */}
      <div>
        <label className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-zinc-400">
          Manzana / Sector en 3D
        </label>
        <select
          value={selectedZone.id}
          onChange={(e) => onSelectZone(e.target.value)}
          className="w-full rounded-lg border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-zinc-100 outline-none focus:border-violet-500"
        >
          {zones.map((z) => (
            <option key={z.id} value={z.id}>
              {z.name} ({z.prcZone.split(" ")[0]})
            </option>
          ))}
        </select>

        {(selectedBuilding || selectedMeshName) && (
          <div className="mt-2 rounded-lg border border-violet-500/30 bg-violet-500/10 p-2.5 text-[11px] text-violet-200">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 font-medium">
                <Ruler className="h-3.5 w-3.5 text-violet-300" />
                {selectedBuilding?.displayName || selectedMeshName?.replace(/_/g, " ")}
              </span>
              <span className="font-mono text-[10px] text-violet-300">
                {availableMeshNames.length} edificios
              </span>
            </div>
            {selectedBuilding &&
              selectedBuilding.realHeightM > 0 &&
              selectedBuilding.buildingId !== "plaza_peru" && (
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-violet-500/20 pt-2">
                  <div className="flex items-center gap-3 font-mono text-[10px] text-zinc-200">
                    <span>
                      Altura real:{" "}
                      <strong className="text-emerald-300">
                        {selectedBuilding.realHeightM} m (~{selectedBuilding.estimatedFloors}P)
                      </strong>
                    </span>
                    <span>
                      Huella: <strong>{selectedBuilding.footprintM2} m²</strong>
                    </span>
                  </div>
                  {selectedZone.maxFloors > 0 && (
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                        selectedBuilding.estimatedFloors > selectedZone.maxFloors
                          ? "bg-amber-500/20 text-amber-300"
                          : "bg-emerald-500/20 text-emerald-300"
                      }`}
                    >
                      {selectedBuilding.estimatedFloors > selectedZone.maxFloors
                        ? `Sobre tope PRC (${selectedZone.maxFloors}P)`
                        : `Dentro tope PRC (${selectedZone.maxFloors}P)`}
                    </span>
                  )}
                </div>
              )}
          </div>
        )}
      </div>

      {/* Selected Zone PRC Card */}
      <div className="rounded-xl border border-white/10 bg-zinc-900/70 p-3.5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-zinc-100">{selectedZone.name}</h3>
            <p className="mt-0.5 flex items-center gap-1 text-[11px] text-zinc-400">
              <MapPin className="h-3 w-3 shrink-0 text-violet-400" />
              {selectedZone.streets}
            </p>
          </div>
          <span className="shrink-0 rounded-md bg-violet-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-violet-300">
            {selectedZone.prcZone.split(" ")[0]}
          </span>
        </div>

        <p className="mt-2.5 text-xs leading-relaxed text-zinc-300">{selectedZone.summary}</p>

        <div className="mt-3 grid grid-cols-3 gap-2">
          <div className="rounded-lg border border-white/5 bg-zinc-950/70 p-2">
            <div className="text-[10px] text-zinc-500">Altura Máx.</div>
            <div className="font-mono text-xs font-semibold text-zinc-100">
              {selectedZone.maxFloors === 0
                ? "Protegida"
                : `${selectedZone.maxFloors}P / ${selectedZone.maxHeightM}m`}
            </div>
          </div>
          <div className="rounded-lg border border-white/5 bg-zinc-950/70 p-2">
            <div className="text-[10px] text-zinc-500">Constructib.</div>
            <div className="font-mono text-xs font-semibold text-zinc-100">
              {selectedZone.floorAreaRatio || "0.0"}
            </div>
          </div>
          <div className="rounded-lg border border-white/5 bg-zinc-950/70 p-2">
            <div className="text-[10px] text-zinc-500">Avalúo Est.</div>
            <div className="font-mono text-xs font-semibold text-zinc-100">
              {selectedZone.estimatedAppraisalUfM2
                ? `${selectedZone.estimatedAppraisalUfM2} UF/m²`
                : "BNUP"}
            </div>
          </div>
        </div>

        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {selectedZone.allowedUses.map((use) => (
            <span
              key={use}
              className="rounded-full border border-white/10 bg-zinc-800/70 px-2 py-0.5 text-[10px] capitalize text-zinc-300"
            >
              {use.replace("_", " ")}
            </span>
          ))}
          {selectedZone.gastronomySetbackException && (
            <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] text-amber-300">
              Excepción antejardín gastronomía
            </span>
          )}
        </div>
      </div>

      {/* Live Croma Mapas SII Lookup */}
      <div className="rounded-xl border border-white/10 bg-zinc-900/70 p-3.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-100">
            <Database className="h-3.5 w-3.5 text-emerald-400" />
            <span>Mapas SII en vivo (Croma)</span>
          </div>
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
              cromaConfigured
                ? "bg-emerald-500/15 text-emerald-300"
                : "bg-amber-500/15 text-amber-300"
            }`}
          >
            {cromaConfigured ? "API Conectada" : "Falta CROMA_API_KEY"}
          </span>
        </div>

        <div className="mt-2.5 grid grid-cols-3 gap-2">
          <div>
            <label className="text-[10px] text-zinc-400">Comuna / Cód</label>
            <input
              value={comuna}
              onChange={(e) => setComuna(e.target.value)}
              className="mt-0.5 w-full rounded-md border border-white/10 bg-zinc-950 px-2 py-1.5 font-mono text-xs text-zinc-100 outline-none focus:border-violet-500"
            />
          </div>
          <div>
            <label className="text-[10px] text-zinc-400">Manzana</label>
            <input
              type="number"
              value={block}
              onChange={(e) => setBlock(e.target.value)}
              className="mt-0.5 w-full rounded-md border border-white/10 bg-zinc-950 px-2 py-1.5 font-mono text-xs text-zinc-100 outline-none focus:border-violet-500"
            />
          </div>
          <div>
            <label className="text-[10px] text-zinc-400">Predio</label>
            <input
              type="number"
              value={lot}
              onChange={(e) => setLot(e.target.value)}
              className="mt-0.5 w-full rounded-md border border-white/10 bg-zinc-950 px-2 py-1.5 font-mono text-xs text-zinc-100 outline-none focus:border-violet-500"
            />
          </div>
        </div>

        <button
          type="button"
          onClick={handleSiiLookup}
          disabled={siiLoading}
          className="mt-2.5 flex w-full items-center justify-center gap-2 rounded-lg bg-violet-600 px-3 py-2 text-xs font-medium text-white transition hover:bg-violet-500 disabled:opacity-50"
        >
          {siiLoading ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Building2 className="h-3.5 w-3.5" />
          )}
          Consultar Rol SII en Croma
        </button>

        {siiResult && (
          <div className="mt-3 rounded-lg border border-white/10 bg-zinc-950/90 p-2.5 text-xs">
            {!siiResult.ok ? (
              <p className="text-amber-300">
                {siiResult.error || "No se pudo consultar SII."}
                {!siiResult.configured &&
                  " Agrega CROMA_API_KEY en tu archivo .env y reinicia el backend."}
              </p>
            ) : siiNotFound ? (
              <p className="text-amber-300">
                Rol {payload?.rol || `${comuna}-${block}-${lot}`} no encontrado en SII Mapas.
              </p>
            ) : prop ? (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-semibold text-emerald-300">
                    ROL {prop.rol || `${comuna}-${block}-${lot}`}
                  </span>
                  <span className="text-[10px] text-zinc-400">
                    {prop.valuation_period || payload?.served_from || prop.served_from || "live"}
                  </span>
                </div>
                {prop.address && (
                  <p className="font-medium text-zinc-100">{prop.address}</p>
                )}
                <div className="grid grid-cols-2 gap-1.5 pt-1 text-[11px]">
                  <div>
                    <span className="text-zinc-500">Destino:</span>{" "}
                    <span className="text-zinc-200">{prop.land_use || "—"}</span>
                  </div>
                  <div>
                    <span className="text-zinc-500">Avalúo Total:</span>{" "}
                    <span className="font-mono text-zinc-100">
                      {formatClp(prop.appraisal_total)}
                    </span>
                  </div>
                  <div>
                    <span className="text-zinc-500">Afecto:</span>{" "}
                    <span className="font-mono text-zinc-300">
                      {formatClp(prop.appraisal_taxable)}
                    </span>
                  </div>
                  <div>
                    <span className="text-zinc-500">Exento:</span>{" "}
                    <span className="font-mono text-zinc-300">
                      {formatClp(prop.appraisal_exempt)}
                    </span>
                  </div>
                  <div>
                    <span className="text-zinc-500">Terreno:</span>{" "}
                    <span className="font-mono text-zinc-200">
                      {prop.land_area ? `${prop.land_area} ${prop.land_area_unit || "m²"}` : "—"}
                    </span>
                  </div>
                  <div>
                    <span className="text-zinc-500">Edificado:</span>{" "}
                    <span className="font-mono text-zinc-200">
                      {prop.built_area_m2 ? `${prop.built_area_m2} m²` : "—"}
                    </span>
                  </div>
                </div>
                {prop.homogeneous_area?.unit_value && (
                  <div className="mt-1 rounded bg-zinc-900/90 px-2 py-1 text-[10px] text-zinc-300">
                    Área Homogénea <span className="font-mono text-violet-300">{prop.homogeneous_area.code}</span>:{" "}
                    <span className="font-mono font-semibold text-zinc-100">
                      {formatClp(prop.homogeneous_area.unit_value)}/m²
                    </span>
                    {prop.homogeneous_area.area_range ? ` (${prop.homogeneous_area.area_range} m²)` : ""}
                  </div>
                )}
              </div>
            ) : (
              <pre className="max-h-36 overflow-auto font-mono text-[10px] text-zinc-300">
                {JSON.stringify(siiResult.data, null, 2)}
              </pre>
            )}
          </div>
        )}
      </div>

      {/* Live Croma Ley Chile + Contraloría Search */}
      <div className="rounded-xl border border-white/10 bg-zinc-900/70 p-3.5">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-100">
          <ShieldCheck className="h-3.5 w-3.5 text-violet-400" />
          <span>Ley Chile &amp; Contraloría (Croma)</span>
        </div>

        <div className="mt-2 flex gap-1.5">
          <input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleCromaSearch()}
            placeholder="Ej: antejardín Las Condes, permiso edificación..."
            className="w-full rounded-lg border border-white/10 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-100 outline-none focus:border-violet-500"
          />
          <button
            type="button"
            onClick={handleCromaSearch}
            disabled={searchLoading}
            className="shrink-0 rounded-lg bg-zinc-800 px-2.5 py-1.5 text-xs text-zinc-100 hover:bg-zinc-700 disabled:opacity-50"
          >
            {searchLoading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Search className="h-3.5 w-3.5" />
            )}
          </button>
        </div>

        {searchResult && (
          <div className="mt-2.5 space-y-2">
            {searchResult.results?.leychile && !searchResult.results.leychile.ok && (
              <p className="text-[11px] text-amber-300">
                Ley Chile: {searchResult.results.leychile.error}
              </p>
            )}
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
              return (
                <div
                  key={idx}
                  className="rounded-lg border border-white/5 bg-zinc-950/80 p-2 text-[11px]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 font-medium text-violet-300">
                      <FileText className="h-3 w-3" />
                      {item._src}
                    </span>
                    <span className="font-mono text-[10px] text-zinc-500">{dateOrNum}</span>
                  </div>
                  <p className="mt-0.5 line-clamp-2 font-medium text-zinc-200">{titleText}</p>
                  {subText && subText !== titleText && (
                    <p className="mt-0.5 line-clamp-2 text-zinc-400">{subText}</p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
