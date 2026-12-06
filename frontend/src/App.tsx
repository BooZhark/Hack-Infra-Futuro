import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Compass,
  MessagesSquare,
  Pause,
  Play,
  Search,
  SlidersHorizontal,
  Sun,
  Upload,
  Users,
  X,
} from "lucide-react";
import { CityScene } from "./components/CityScene";
import { ExplorePanel } from "./components/ExplorePanel";
import { SimulatorPanel } from "./components/SimulatorPanel";
import { CopilotPanel } from "./components/CopilotPanel";
import { ParticipationPanel } from "./components/ParticipationPanel";
import {
  CopilotMessage,
  ExternalSimOverride,
  FeedbackEntry,
  InspectorTab,
  IntegrationStatus,
  LayerType,
  QuadrantId,
  SelectedBuildingInfo,
  SelectionMode,
  SiiPropertyData,
  SimulationPreviewState,
  ZoneCatalogEntry,
} from "./types";
import { isParkId } from "./utils/glbProcessor";
import { formatSunHour } from "./utils/formatters";

const LAYERS: Array<{ id: LayerType; label: string }> = [
  { id: "prc", label: "Normativa PRC" },
  { id: "landuse", label: "Uso de Suelo" },
  { id: "appraisal", label: "Avalúo SII" },
  { id: "participation", label: "Participación" },
];

const DEFAULT_FALLBACK_ZONE: ZoneCatalogEntry = {
  id: "manzana_isidora_norte",
  name: "Manzana Isidora Norte",
  streets: "Av. Isidora Goyenechea · Carmencita · Augusto Leguía Norte",
  prcZone: "EAa+cm",
  allowedUses: ["oficinas", "comercio", "mixto"],
  maxFloors: 18,
  maxHeightM: 64,
  floorAreaRatio: 4.8,
  occupancyMax: 0.6,
  rasanteDeg: 70,
  frontSetbackM: 5,
  commerceIncentiveFloor: true,
  gastronomySetbackException: true,
  pedestrianOpeningM: 3,
  summary: "Cargando catálogo urbano de El Golf...",
  sampleSiiRol: { comuna: "Las Condes", block: 299, lot: 326 },
  position3D: [-0.2, -4.6],
  footprint3D: [7.6, 2.7],
  currentFloors: 14,
  estimatedAppraisalUfM2: 118,
  category: "mixed",
  cromaSearchHint: "plan regulador comunal Las Condes antejardín comercio",
};

const COPILOT_STORAGE_KEY = "trazo_copilot_history_v1";
const MAX_STORED_COPILOT_MESSAGES = 30;
type CopilotHistoryMap = Record<QuadrantId, CopilotMessage[]>;

function isValidCopilotMessage(value: unknown): value is CopilotMessage {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<CopilotMessage>;
  return (
    typeof candidate.id === "string" &&
    (candidate.role === "user" || candidate.role === "assistant") &&
    typeof candidate.text === "string"
  );
}

function loadCopilotHistory(): CopilotHistoryMap {
  const empty: CopilotHistoryMap = { las_condes: [], nunoa: [] };
  if (typeof window === "undefined") return empty;
  try {
    const raw = window.sessionStorage.getItem(COPILOT_STORAGE_KEY);
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<Record<QuadrantId, unknown>>;
    if (!parsed || typeof parsed !== "object") return empty;
    return {
      las_condes: Array.isArray(parsed.las_condes)
        ? parsed.las_condes.filter(isValidCopilotMessage).slice(-MAX_STORED_COPILOT_MESSAGES)
        : [],
      nunoa: Array.isArray(parsed.nunoa)
        ? parsed.nunoa.filter(isValidCopilotMessage).slice(-MAX_STORED_COPILOT_MESSAGES)
        : [],
    };
  } catch {
    return empty;
  }
}

function saveCopilotHistory(map: CopilotHistoryMap) {
  if (typeof window === "undefined") return;
  try {
    const payload: CopilotHistoryMap = {
      las_condes: map.las_condes.slice(-MAX_STORED_COPILOT_MESSAGES),
      nunoa: map.nunoa.slice(-MAX_STORED_COPILOT_MESSAGES),
    };
    window.sessionStorage.setItem(COPILOT_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota or private browsing restrictions
  }
}

export function App() {
  const [zones, setZones] = useState<ZoneCatalogEntry[]>([]);
  const [integrations, setIntegrations] = useState<IntegrationStatus>({
    croma: false,
    llm: false,
    firecrawl: false,
    elevenlabs: false,
  });
  const [quadrantId, setQuadrantId] = useState<QuadrantId>("las_condes");
  const [macroView, setMacroView] = useState<"none" | "rm" | "las_condes_comuna" | "nunoa_comuna">("none");
  const [selectedRmCommune, setSelectedRmCommune] = useState<string | null>(null);
  const [selectedCommuneSector, setSelectedCommuneSector] = useState<string | null>(null);
  const [selectedZoneId, setSelectedZoneId] = useState("manzana_isidora_norte");
  const [selectedMeshName, setSelectedMeshName] = useState<string | null>(null);
  const [selectedBuilding, setSelectedBuilding] = useState<SelectedBuildingInfo | null>(null);
  const [selectionMode, setSelectionMode] = useState<SelectionMode>("building");
  const [availableMeshNames, setAvailableMeshNames] = useState<string[]>([]);
  const [buildingCatalog, setBuildingCatalog] = useState<SelectedBuildingInfo[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [sunHour, setSunHour] = useState(13);
  const [sunPlaying, setSunPlaying] = useState(false);
  const [flyRequest, setFlyRequest] = useState<{ targetId: string; nonce: number } | null>(null);
  const [highlightedIds, setHighlightedIds] = useState<string[]>([]);
  const [activeLayer, setActiveLayer] = useState<LayerType>("prc");
  const [activeTab, setActiveTab] = useState<InspectorTab>("explore");
  const [feedbackItems, setFeedbackItems] = useState<FeedbackEntry[]>([]);
  const [simulationPreview, setSimulationPreview] =
    useState<SimulationPreviewState | null>(null);
  const [activeSiiProp, setActiveSiiProp] = useState<SiiPropertyData | null>(null);
  const [externalSimOverride, setExternalSimOverride] =
    useState<ExternalSimOverride | null>(null);
  const [copilotMessagesByQuadrant, setCopilotMessagesByQuadrant] =
    useState<CopilotHistoryMap>(() => loadCopilotHistory());
  const [copilotLoadingQuadrant, setCopilotLoadingQuadrant] =
    useState<QuadrantId | null>(null);

  const [glbUrl, setGlbUrl] = useState<string | null>(null);
  const [glbLabel, setGlbLabel] = useState<string | null>(null);
  const [glbNotice, setGlbNotice] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const glbUrlRef = useRef<string | null>(null);
  const quadrantRequestIdRef = useRef(0);
  const quadrantIdRef = useRef<QuadrantId>(quadrantId);

  useEffect(() => {
    quadrantIdRef.current = quadrantId;
  }, [quadrantId]);

  useEffect(() => {
    saveCopilotHistory(copilotMessagesByQuadrant);
  }, [copilotMessagesByQuadrant]);

  useEffect(() => {
    glbUrlRef.current = glbUrl;
  }, [glbUrl]);

  useEffect(() => {
    return () => {
      if (glbUrlRef.current && glbUrlRef.current.startsWith("blob:")) {
        URL.revokeObjectURL(glbUrlRef.current);
      }
    };
  }, []);

  useEffect(() => {
    async function bootstrap() {
      try {
        const [healthRes, zonesRes, fbRes] = await Promise.all([
          fetch("/api/health"),
          fetch("/api/zones"),
          fetch("/api/feedback"),
        ]);
        const health = await healthRes.json();
        const zonesData = await zonesRes.json();
        const fbData = await fbRes.json();

        if (health?.integrations) setIntegrations(health.integrations);
        if (Array.isArray(zonesData?.zones)) setZones(zonesData.zones);
        if (Array.isArray(fbData?.items)) setFeedbackItems(fbData.items);
      } catch {
        // Backend offline; keep defaults
      }
    }
    bootstrap();

    // Auto-detect /ciudad.glb if placed in frontend/public/ciudad.glb
    fetch("/ciudad.glb", { method: "HEAD" })
      .then((res) => {
        const len = Number(res.headers.get("content-length") || "0");
        if (res.ok && len > 0) {
          setGlbUrl("/ciudad.glb");
          setGlbLabel("ciudad.glb (El Golf)");
        }
      })
      .catch(() => {});
  }, []);

  const switchQuadrant = useCallback(async (nextQuadrant: QuadrantId) => {
    const reqId = ++quadrantRequestIdRef.current;
    setMacroView("none");
    setSelectedRmCommune(null);
    setSelectedCommuneSector(null);
    setQuadrantId(nextQuadrant);
    setSelectedMeshName(null);
    setSelectedBuilding(null);
    setHighlightedIds([]);
    setSearchQuery("");
    setSimulationPreview(null);
    setActiveSiiProp(null);
    setGlbNotice(null);

    if (glbUrlRef.current && glbUrlRef.current.startsWith("blob:")) {
      URL.revokeObjectURL(glbUrlRef.current);
    }

    const nextGlb = nextQuadrant === "nunoa" ? "/nunoa.glb" : "/ciudad.glb";
    const nextLabel = nextQuadrant === "nunoa" ? "nunoa.glb (Ñuñoa)" : "ciudad.glb (El Golf)";
    setGlbUrl(nextGlb);
    setGlbLabel(nextLabel);

    try {
      const res = await fetch(`/api/zones?quadrant=${nextQuadrant}`);
      const data = await res.json();
      if (reqId !== quadrantRequestIdRef.current) return;
      if (Array.isArray(data?.zones) && data.zones.length > 0) {
        setZones(data.zones);
        const defaultZone =
          data.zones.find((z: ZoneCatalogEntry) => !isParkId(z.id)) || data.zones[0];
        setSelectedZoneId(defaultZone.id);
      }
    } catch {
      // keep current zones if offline
    }
  }, []);

  const selectedZone =
    zones.find((z) => z.id === selectedZoneId) ||
    zones[0] ||
    DEFAULT_FALLBACK_ZONE;

  const handleSelectZone = useCallback(
    (zoneId: string, meshName?: string, buildingInfo?: SelectedBuildingInfo | null) => {
      setSelectedZoneId((prev) => {
        if (prev !== zoneId) setActiveSiiProp(null);
        return zoneId;
      });
      setSelectedMeshName(meshName || null);
      setSelectedBuilding(buildingInfo || null);
    },
    []
  );

  const handleSimulationUpdate = useCallback((preview: SimulationPreviewState) => {
    setSimulationPreview(preview);
  }, []);

  const handleHighlightZones = useCallback((ids: string[], suggestedLayer?: LayerType) => {
    setHighlightedIds(ids);
    if (suggestedLayer) {
      setActiveLayer(suggestedLayer);
    }
  }, []);

  const handleAppendCopilotMessage = useCallback(
    (targetQuadrant: QuadrantId, msg: CopilotMessage) => {
      setCopilotMessagesByQuadrant((prev) => ({
        ...prev,
        [targetQuadrant]: [...(prev[targetQuadrant] || []), msg].slice(
          -MAX_STORED_COPILOT_MESSAGES
        ),
      }));
    },
    []
  );

  const handleClearCopilotMessages = useCallback((targetQuadrant: QuadrantId) => {
    setCopilotMessagesByQuadrant((prev) => ({
      ...prev,
      [targetQuadrant]: [],
    }));
  }, []);

  const handleSetCopilotLoading = useCallback(
    (targetQuadrant: QuadrantId, isLoading: boolean) => {
      setCopilotLoadingQuadrant((prev) => {
        if (isLoading) return targetQuadrant;
        return prev === targetQuadrant ? null : prev;
      });
    },
    []
  );

  useEffect(() => {
    if (!sunPlaying) return;
    const timer = setInterval(() => {
      setSunHour((prev) => {
        const next = prev + 0.15;
        return next > 19 ? 8 : Number(next.toFixed(2));
      });
    }, 80);
    return () => clearInterval(timer);
  }, [sunPlaying]);

  const handleCatalogBuilt = useCallback((items: SelectedBuildingInfo[]) => {
    setBuildingCatalog(items);
  }, []);

  const searchMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return buildingCatalog
      .filter((b) => b.displayName.toLowerCase().includes(q))
      .slice(0, 7);
  }, [searchQuery, buildingCatalog]);

  const maxBuildingHeightM = useMemo(() => {
    if (buildingCatalog.length === 0) return 118;
    return Math.round(Math.max(...buildingCatalog.map((b) => b.realHeightM)));
  }, [buildingCatalog]);

  const handleMeshesDiscovered = useCallback((names: string[]) => {
    setAvailableMeshNames(names);
  }, []);

  const handleGlbError = useCallback((msg: string) => {
    setGlbNotice(msg);
  }, []);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (glbUrl && glbUrl.startsWith("blob:")) {
      URL.revokeObjectURL(glbUrl);
    }
    const url = URL.createObjectURL(file);
    setGlbNotice(null);
    setGlbUrl(url);
    setGlbLabel(file.name);
    e.target.value = "";
  };

  const handleResetToProcedural = () => {
    if (glbUrl && glbUrl.startsWith("blob:")) {
      URL.revokeObjectURL(glbUrl);
    }
    setGlbUrl(null);
    setGlbLabel(null);
    setSelectedMeshName(null);
    setAvailableMeshNames([]);
    setGlbNotice(null);
  };

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#F6F5F1] text-stone-900">
      {/* Top Architectural Toolbar */}
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-stone-200/80 bg-white px-3 py-1.5 lg:flex-nowrap">
        <div className="flex items-center gap-2.5">
          <div
            aria-hidden="true"
            className="flex h-7 w-7 items-center justify-center rounded-md border border-stone-200/80 bg-[#FAF8F5] text-[#C2593F]"
          >
            {/* Geometric Isometric Building Emblem */}
            <svg viewBox="0 0 24 24" fill="none" className="h-3.5 w-3.5">
              <path
                d="M12 3L4 7.5V16.5L12 21L20 16.5V7.5L12 3Z"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinejoin="round"
              />
              <path
                d="M12 12L20 7.5M12 12V21M12 12L4 7.5"
                stroke="currentColor"
                strokeWidth="1.4"
                strokeLinejoin="round"
              />
            </svg>
          </div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-[13px] font-semibold tracking-tight text-stone-900">Trazo</h1>
            <div className="flex items-center gap-0.5 rounded-lg bg-stone-100/90 p-0.5">
              <button
                type="button"
                onClick={() => {
                  setMacroView("rm");
                  setSelectedRmCommune(null);
                  setSelectedCommuneSector(null);
                  setSimulationPreview(null);
                }}
                className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition-[color,background-color] duration-150 ${
                  macroView === "rm"
                    ? "bg-white text-stone-900 shadow-[0_1px_2px_rgba(28,25,23,0.06)]"
                    : "text-stone-500 hover:text-stone-900"
                }`}
              >
                RM
              </button>
              {(
                [
                  { id: "las_condes", label: "Las Condes · El Golf" },
                  { id: "nunoa", label: "Ñuñoa · Plaza Ñuñoa" },
                ] as const
              ).map((q) => (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => {
                    if (macroView !== "none" || q.id !== quadrantId) switchQuadrant(q.id);
                  }}
                  className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition-[color,background-color] duration-150 ${
                    macroView === "none" && quadrantId === q.id
                      ? "bg-white text-stone-900 shadow-[0_1px_2px_rgba(28,25,23,0.06)]"
                      : "text-stone-500 hover:text-stone-900"
                  }`}
                >
                  {q.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Layer Switcher */}
        <div className="flex items-center gap-0.5 rounded-lg bg-stone-100/90 p-0.5">
          {LAYERS.map((layer) => {
            const active = activeLayer === layer.id;
            return (
              <button
                key={layer.id}
                type="button"
                onClick={() => setActiveLayer(layer.id)}
                className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-[color,background-color,transform] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C2593F]/35 active:scale-[0.98] ${
                  active
                    ? "bg-white text-stone-900 shadow-[0_1px_2px_rgba(28,25,23,0.06)]"
                    : "text-stone-500 hover:text-stone-900"
                }`}
              >
                {layer.label}
              </button>
            );
          })}
        </div>

        {/* Selection Mode + Integrations + GLB */}
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-0.5 rounded-lg bg-stone-100/90 p-0.5">
            {(
              [
                { id: "building", label: "Edificio" },
                { id: "block", label: "Manzana" },
                { id: "lot", label: "Terreno" },
              ] as const
            ).map((mode) => (
              <button
                key={mode.id}
                type="button"
                onClick={() => {
                  setSelectionMode(mode.id);
                  setSelectedMeshName(null);
                  setSelectedBuilding(null);
                  document.body.style.cursor = "auto";
                }}
                className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-[color,background-color,transform] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C2593F]/35 active:scale-[0.98] ${
                  selectionMode === mode.id
                    ? "bg-white text-stone-900 shadow-[0_1px_2px_rgba(28,25,23,0.06)]"
                    : "text-stone-500 hover:text-stone-900"
                }`}
              >
                {mode.label}
              </button>
            ))}
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept=".glb,.gltf"
            onChange={handleFileChange}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-md border border-stone-200/90 bg-white px-2.5 py-1 text-[11px] font-medium text-stone-600 transition-[color,background-color,border-color,transform] duration-150 hover:border-stone-300 hover:bg-stone-50 hover:text-stone-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C2593F]/35 active:scale-[0.98]"
          >
            <Upload className="h-3 w-3 text-stone-400" />
            <span className="max-w-[96px] truncate">
              {glbLabel ? glbLabel : ".glb"}
            </span>
          </button>
        </div>
      </header>

      {glbNotice && (
        <div className="flex items-center justify-between border-b border-red-200 bg-red-50 px-4 py-1.5 text-xs text-red-800">
          <span>Error cargando .glb: {glbNotice}</span>
          <button
            type="button"
            onClick={handleResetToProcedural}
            className="font-medium underline hover:text-red-950"
          >
            Volver a maqueta base
          </button>
        </div>
      )}

      {/* Main Split Workspace: 3D Viewport + Right Inspector */}
      <main className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <section className="relative min-h-[45vh] flex-1">
          <CityScene
            zones={zones}
            selectedZoneId={selectedZone.id}
            selectedMeshName={selectedMeshName}
            selectedBuilding={selectedBuilding}
            selectionMode={selectionMode}
            highlightedIds={highlightedIds}
            activeLayer={activeLayer}
            feedbackItems={feedbackItems}
            simulationPreview={activeTab === "simulator" ? simulationPreview : null}
            glbUrl={glbUrl}
            sunHour={sunHour}
            flyRequest={flyRequest}
            macroView={macroView}
            selectedRmCommune={selectedRmCommune}
            selectedCommuneSector={selectedCommuneSector}
            onEnterQuadrant={(q) => {
              if (macroView === "rm") {
                setMacroView(q === "las_condes" ? "las_condes_comuna" : "nunoa_comuna");
                setSelectedCommuneSector(null);
              } else {
                switchQuadrant(q);
              }
            }}
            onSelectRmCommune={(name) => setSelectedRmCommune(name)}
            onSelectCommuneSector={(name) => setSelectedCommuneSector(name)}
            onSelectZone={handleSelectZone}
            onMeshesDiscovered={handleMeshesDiscovered}
            onCatalogBuilt={handleCatalogBuilt}
            onGlbError={handleGlbError}
          />

          {/* Top-left 3D Search Bar + Silent Quadrant Summary */}
          {macroView === "none" && (
          <div className="pointer-events-none absolute left-4 top-4 z-10 flex w-64 flex-col gap-1.5 sm:w-72">
            <div className="pointer-events-auto relative">
              <div className="flex items-center gap-2 rounded-lg border border-stone-200/75 bg-white/85 px-2.5 py-1.5 shadow-[0_1px_3px_rgba(28,25,23,0.05)] backdrop-blur-md">
                <Search className="h-3.5 w-3.5 shrink-0 text-stone-400" />
                <input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar edificio o hito..."
                  className="w-full bg-transparent text-xs text-stone-900 placeholder-stone-400 outline-none"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    aria-label="Limpiar búsqueda"
                    className="text-stone-400 transition-colors hover:text-stone-700"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {searchMatches.length > 0 && (
                <div className="mt-1.5 max-h-56 overflow-y-auto rounded-lg border border-stone-200/80 bg-white/95 p-1 shadow-md backdrop-blur-md">
                  {searchMatches.map((b) => (
                    <button
                      key={b.buildingId}
                      type="button"
                      onClick={() => {
                        const targetZone = b.parentZoneId || selectedZone.id;
                        const targetId =
                          selectionMode === "block" && b.parentZoneId
                            ? b.parentZoneId
                            : b.buildingId;
                        handleSelectZone(targetZone, targetId, b);
                        setFlyRequest({ targetId, nonce: Date.now() });
                        setSearchQuery("");
                      }}
                      className="flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left text-xs transition-colors duration-150 hover:bg-[#F6F5F1]"
                    >
                      <span className="truncate font-medium text-stone-900">
                        {b.displayName}
                      </span>
                      <span className="ml-2 shrink-0 font-mono text-[10px] tabular-nums text-[#C2593F]">
                        {isParkId(b.buildingId)
                          ? "Parque"
                          : `${b.realHeightM}m · ${b.estimatedFloors}P`}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {searchMatches.length === 0 && (
              <div className="px-1 font-mono text-[10px] tabular-nums text-stone-500/90">
                {buildingCatalog.length || 88} volúmenes · Máx. {maxBuildingHeightM}m
              </div>
            )}
          </div>
          )}

          {/* Top-center Terreno helper pill */}
          {macroView === "none" && selectionMode === "lot" && (
            <div className="pointer-events-none absolute inset-x-0 top-14 z-10 flex justify-center px-4 md:top-4">
              <div className="pointer-events-auto flex items-center gap-2 rounded-lg border border-emerald-200 bg-white/92 px-3 py-1.5 text-[11px] text-stone-700 shadow-[0_1px_3px_rgba(28,25,23,0.06)] backdrop-blur-md">
                <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-500" />
                <span>
                  Haz clic en el mapa para marcar un terreno vacío y simular qué cabe aquí
                </span>
                {selectedBuilding?.isVacantLot && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedMeshName(null);
                      setSelectedBuilding(null);
                    }}
                    className="ml-1 rounded border border-stone-200 bg-stone-50 px-1.5 py-0.5 font-mono text-[10px] font-medium text-stone-600 transition-colors hover:bg-stone-100 hover:text-stone-900"
                  >
                    Limpiar
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Top-right Solar Shadow Simulator Control */}
          {macroView === "none" && (
          <div className="pointer-events-none absolute right-4 top-4 z-10 hidden md:block">
            <div className="pointer-events-auto flex items-center gap-2 rounded-lg border border-stone-200/75 bg-white/85 px-2.5 py-1.5 shadow-[0_1px_3px_rgba(28,25,23,0.05)] backdrop-blur-md">
              <Sun className="h-3.5 w-3.5 text-amber-600" />
              <span className="w-10 font-mono text-[11px] font-medium tabular-nums text-stone-700">
                {formatSunHour(sunHour)}
              </span>
              <input
                type="range"
                min={8}
                max={19}
                step={0.25}
                value={sunHour}
                onChange={(e) => {
                  setSunPlaying(false);
                  setSunHour(Number(e.target.value));
                }}
                aria-label="Hora solar para sombreado"
                className="trazo-slider-solar w-20"
              />
              <button
                type="button"
                onClick={() => setSunPlaying((p) => !p)}
                title={sunPlaying ? "Pausar recorrido solar" : "Simular recorrido solar"}
                aria-label={sunPlaying ? "Pausar recorrido solar" : "Simular recorrido solar"}
                className="flex h-6 w-6 items-center justify-center rounded border border-stone-200/80 bg-white/80 text-stone-600 transition-[color,border-color,transform] duration-150 hover:border-amber-400 hover:text-amber-700 active:scale-[0.95]"
              >
                {sunPlaying ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
              </button>
            </div>
          </div>
          )}
        </section>

        <aside className="flex h-[50vh] w-full shrink-0 flex-col border-t border-stone-200/80 bg-white lg:h-full lg:w-[400px] lg:border-l lg:border-t-0 xl:w-[420px]">
          {macroView === "rm" ? (
            <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
              <div>
                <div className="font-mono text-[10px] uppercase tracking-wider text-stone-400">
                  Cobertura Territorial
                </div>
                <h2 className="mt-1 text-base font-semibold tracking-tight text-stone-900">
                  Región Metropolitana
                </h2>
                <p className="mt-1.5 text-xs leading-relaxed text-stone-500">
                  52 comunas cartografiadas. Selecciona una comuna activa en el mapa 3D para explorar sus sectores y su gemelo urbano.
                </p>
              </div>

              <div className="space-y-2 border-t border-stone-200/80 pt-4">
                <div className="font-mono text-[10px] uppercase tracking-wider text-stone-400">
                  Comunas disponibles
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setMacroView("las_condes_comuna");
                    setSelectedCommuneSector(null);
                  }}
                  className="flex w-full items-center justify-between rounded-lg border border-stone-200/90 bg-[#FAF8F5] px-3.5 py-2.5 text-left transition-[border-color,background-color,transform] duration-150 hover:border-[#C2593F]/45 hover:bg-[#FDF8F6] active:scale-[0.99]"
                >
                  <div>
                    <div className="text-xs font-semibold text-stone-900">
                      Las Condes
                    </div>
                    <div className="text-[11px] text-stone-500">
                      Ver mapa comunal y cuadrante El Golf
                    </div>
                  </div>
                  <span className="rounded bg-emerald-100/80 px-2 py-0.5 font-mono text-[10px] font-medium text-emerald-800">
                    Disponible
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setMacroView("nunoa_comuna");
                    setSelectedCommuneSector(null);
                  }}
                  className="flex w-full items-center justify-between rounded-lg border border-stone-200/90 bg-[#FAF8F5] px-3.5 py-2.5 text-left transition-[border-color,background-color,transform] duration-150 hover:border-[#C2593F]/45 hover:bg-[#FDF8F6] active:scale-[0.99]"
                >
                  <div>
                    <div className="text-xs font-semibold text-stone-900">
                      Ñuñoa
                    </div>
                    <div className="text-[11px] text-stone-500">
                      Ver mapa comunal y entorno Plaza Ñuñoa
                    </div>
                  </div>
                  <span className="rounded bg-emerald-100/80 px-2 py-0.5 font-mono text-[10px] font-medium text-emerald-800">
                    Disponible
                  </span>
                </button>
              </div>

              {selectedRmCommune && (
                <div className="rounded-lg border border-stone-200/80 bg-[#FAF8F5] p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-stone-900">
                      {selectedRmCommune}
                    </span>
                    <span className="rounded bg-stone-200/70 px-2 py-0.5 font-mono text-[10px] font-medium text-stone-600">
                      Próximamente
                    </span>
                  </div>
                  <p className="mt-1.5 text-[11px] leading-relaxed text-stone-500">
                    Comuna preparada para incorporar su modelo 3D, ordenanza PRC y catastro SII dentro de Trazo.
                  </p>
                </div>
              )}
            </div>
          ) : macroView === "las_condes_comuna" || macroView === "nunoa_comuna" ? (
            <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
              <div>
                <button
                  type="button"
                  onClick={() => {
                    setMacroView("rm");
                    setSelectedCommuneSector(null);
                  }}
                  className="font-mono text-[10px] font-medium text-[#C2593F] transition-colors hover:text-[#9F412A]"
                >
                  ← Región Metropolitana
                </button>
                <h2 className="mt-2 text-base font-semibold tracking-tight text-stone-900">
                  {macroView === "las_condes_comuna"
                    ? "Comuna de Las Condes"
                    : "Comuna de Ñuñoa"}
                </h2>
                <p className="mt-1.5 text-xs leading-relaxed text-stone-500">
                  {macroView === "las_condes_comuna"
                    ? "Red vial completa de Las Condes con el cuadrante piloto destacado en terracota. Haz click en el sector iluminado para abrir el detalle 3D edificio por edificio."
                    : "Red vial completa de Ñuñoa con el cuadrante de Plaza Ñuñoa e Irarrázaval destacado en terracota. Haz click en el sector iluminado para abrir el detalle 3D."}
                </p>
              </div>

              <div className="space-y-2 border-t border-stone-200/80 pt-4">
                <div className="font-mono text-[10px] uppercase tracking-wider text-stone-400">
                  Sector modelado en 3D
                </div>
                <button
                  type="button"
                  onClick={() =>
                    switchQuadrant(
                      macroView === "las_condes_comuna" ? "las_condes" : "nunoa"
                    )
                  }
                  className="flex w-full items-center justify-between rounded-lg border border-[#C2593F]/35 bg-[#FDF8F6] px-3.5 py-2.5 text-left transition-[border-color,background-color,transform] duration-150 hover:border-[#C2593F]/60 hover:bg-[#FAF0EC] active:scale-[0.99]"
                >
                  <div>
                    <div className="text-xs font-semibold text-stone-900">
                      {macroView === "las_condes_comuna"
                        ? "El Golf · Plaza Perú"
                        : "Plaza Ñuñoa · Eje Irarrázaval"}
                    </div>
                    <div className="text-[11px] text-stone-500">
                      {macroView === "las_condes_comuna"
                        ? "88 volúmenes · PRC, SII y Simulador de Cabida"
                        : "102 volúmenes · PRC Ñuñoa, SII y Simulador"}
                    </div>
                  </div>
                  <span className="rounded bg-emerald-100/80 px-2 py-0.5 font-mono text-[10px] font-medium text-emerald-800">
                    Entrar
                  </span>
                </button>
              </div>

              {selectedCommuneSector && (
                <div className="rounded-lg border border-stone-200/80 bg-[#FAF8F5] p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-stone-900">
                      {selectedCommuneSector}
                    </span>
                    <span className="rounded bg-stone-200/70 px-2 py-0.5 font-mono text-[10px] font-medium text-stone-600">
                      Próximamente
                    </span>
                  </div>
                  <p className="mt-1.5 text-[11px] leading-relaxed text-stone-500">
                    Sector de{" "}
                    {macroView === "las_condes_comuna" ? "Las Condes" : "Ñuñoa"} listo
                    para conectar su cuadrante 3D y zonas normativas PRC en Trazo.
                  </p>
                </div>
              )}
            </div>
          ) : (
            <>
              {/* Inspector Underline Tabs */}
          <nav
            aria-label="Secciones del inspector"
            className="grid shrink-0 grid-cols-4 border-b border-stone-200/80 bg-white px-2"
          >
            {[
              { id: "explore" as InspectorTab, label: "Explorar", icon: Compass },
              { id: "simulator" as InspectorTab, label: "Simular", icon: SlidersHorizontal },
              { id: "copilot" as InspectorTab, label: "Copiloto", icon: MessagesSquare },
              { id: "participation" as InspectorTab, label: "Vecinos", icon: Users },
            ].map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(tab.id);
                  }}
                  className={`relative flex items-center justify-center gap-1.5 py-2.5 text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#C2593F]/35 ${
                    active
                      ? "text-stone-900"
                      : "text-stone-400 hover:text-stone-700"
                  }`}
                >
                  <Icon
                    className={`h-3.5 w-3.5 ${active ? "text-[#C2593F]" : "text-stone-400"}`}
                  />
                  <span>{tab.label}</span>
                  {active && (
                    <span className="absolute inset-x-3 bottom-0 h-[1.5px] rounded-full bg-[#C2593F]" />
                  )}
                </button>
              );
            })}
          </nav>

          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
            {activeTab === "explore" && (
              <ExplorePanel
                zones={zones}
                selectedZone={selectedZone}
                selectedMeshName={selectedMeshName}
                selectedBuilding={selectedBuilding}
                availableMeshNames={availableMeshNames}
                cromaConfigured={integrations.croma}
                firecrawlConfigured={integrations.firecrawl}
                feedbackItems={feedbackItems}
                simulationPreview={simulationPreview}
                onSelectZone={(id) => handleSelectZone(id)}
                onSimulateHere={() => setActiveTab("simulator")}
                onSiiLoaded={setActiveSiiProp}
                onApplySiiToSimulator={(lotAreaM2) => {
                  setExternalSimOverride({
                    zoneId: selectedZone.id,
                    lotAreaM2,
                    nonce: Date.now(),
                  });
                  setActiveTab("simulator");
                }}
              />
            )}
            {activeTab === "simulator" && (
              <SimulatorPanel
                selectedZone={selectedZone}
                selectedBuilding={selectedBuilding}
                externalSimOverride={externalSimOverride}
                elevenlabsConfigured={integrations.elevenlabs}
                feedbackCount={feedbackItems.length}
                onSelectZone={(id) => handleSelectZone(id)}
                onSimulationUpdate={handleSimulationUpdate}
              />
            )}
            {activeTab === "copilot" && (
              <CopilotPanel
                quadrantId={quadrantId}
                selectedZone={selectedZone}
                selectedBuilding={selectedBuilding}
                simulationPreview={simulationPreview}
                activeSiiProp={activeSiiProp}
                availableMeshNames={
                  availableMeshNames.length > 0
                    ? availableMeshNames
                    : zones.map((z) => z.id)
                }
                elevenlabsConfigured={integrations.elevenlabs}
                messages={copilotMessagesByQuadrant[quadrantId] || []}
                loading={copilotLoadingQuadrant === quadrantId}
                onAppendMessage={handleAppendCopilotMessage}
                onClearMessages={handleClearCopilotMessages}
                onSetLoading={handleSetCopilotLoading}
                onHighlightZones={(ids, layer, targetQ) => {
                  if (targetQ && targetQ !== quadrantIdRef.current) return;
                  handleHighlightZones(ids, layer);
                }}
                onFlyTo={(targetId, targetQ) => {
                  if (targetQ && targetQ !== quadrantIdRef.current) return;
                  setFlyRequest({ targetId, nonce: Date.now() });
                }}
                onSetSunHour={(hour, targetQ) => {
                  if (targetQ && targetQ !== quadrantIdRef.current) return;
                  setSunPlaying(false);
                  setSunHour(hour);
                }}
                onApplySimulation={(sim) => {
                  if (sim.zoneId && sim.zoneId !== selectedZone.id) {
                    handleSelectZone(sim.zoneId);
                  }
                  setExternalSimOverride({
                    ...sim,
                    nonce: Date.now(),
                  });
                  setActiveTab("simulator");
                }}
              />
            )}
            {activeTab === "participation" && (
              <ParticipationPanel
                selectedZone={selectedZone}
                feedbackItems={feedbackItems}
                onFeedbackCreated={setFeedbackItems}
              />
            )}
          </div>
            </>
          )}
        </aside>
      </main>
    </div>
  );
}

export default App;
