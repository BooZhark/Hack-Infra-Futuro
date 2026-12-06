import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Compass,
  MessagesSquare,
  Pause,
  Play,
  RotateCcw,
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
  FeedbackEntry,
  InspectorTab,
  IntegrationStatus,
  LayerType,
  QuadrantId,
  SelectedBuildingInfo,
  SelectionMode,
  SimulationPreviewState,
  ZoneCatalogEntry,
} from "./types";
import { isParkId } from "./utils/glbProcessor";

const LAYERS: Array<{ id: LayerType; label: string; dotClass: string }> = [
  { id: "prc", label: "Normativa PRC", dotClass: "bg-[#C2593F]" },
  { id: "landuse", label: "Uso de Suelo", dotClass: "bg-blue-500" },
  { id: "appraisal", label: "Avalúo SII", dotClass: "bg-amber-500" },
  { id: "participation", label: "Participación", dotClass: "bg-[#D97757]" },
];

export function App() {
  const [zones, setZones] = useState<ZoneCatalogEntry[]>([]);
  const [integrations, setIntegrations] = useState<IntegrationStatus>({
    croma: false,
    llm: false,
    firecrawl: false,
    elevenlabs: false,
  });
  const [quadrantId, setQuadrantId] = useState<QuadrantId>("las_condes");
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

  const [glbUrl, setGlbUrl] = useState<string | null>(null);
  const [glbLabel, setGlbLabel] = useState<string | null>(null);
  const [glbNotice, setGlbNotice] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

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
    setQuadrantId(nextQuadrant);
    setSelectedMeshName(null);
    setSelectedBuilding(null);
    setHighlightedIds([]);
    setSearchQuery("");
    setSimulationPreview(null);
    setGlbNotice(null);

    try {
      const res = await fetch(`/api/zones?quadrant=${nextQuadrant}`);
      const data = await res.json();
      if (Array.isArray(data?.zones) && data.zones.length > 0) {
        setZones(data.zones);
        const defaultZone =
          data.zones.find((z: ZoneCatalogEntry) => !isParkId(z.id)) || data.zones[0];
        setSelectedZoneId(defaultZone.id);
      }
    } catch {
      // keep current zones if offline
    }

    const nextGlb = nextQuadrant === "nunoa" ? "/nunoa.glb" : "/ciudad.glb";
    const nextLabel = nextQuadrant === "nunoa" ? "nunoa.glb (Ñuñoa)" : "ciudad.glb (El Golf)";
    setGlbUrl(nextGlb);
    setGlbLabel(nextLabel);
  }, []);

  const selectedZone =
    zones.find((z) => z.id === selectedZoneId) ||
    zones[0] || {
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
      sampleSiiRol: { comuna: "Las Condes", block: 1842, lot: 12 },
      position3D: [-0.2, -4.6],
      footprint3D: [7.6, 2.7],
      currentFloors: 14,
      estimatedAppraisalUfM2: 118,
      category: "mixed",
      cromaSearchHint: "plan regulador comunal Las Condes antejardín comercio",
    };

  const handleSelectZone = useCallback(
    (zoneId: string, meshName?: string, buildingInfo?: SelectedBuildingInfo | null) => {
      setSelectedZoneId(zoneId);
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

  const activeIntegrationsCount = useMemo(() => {
    return [integrations.croma, integrations.llm, integrations.firecrawl, integrations.elevenlabs].filter(
      Boolean
    ).length;
  }, [integrations]);

  const integrationsTooltip = useMemo(() => {
    const status = (label: string, ok: boolean) => `${label}: ${ok ? "Conectado" : "Sin configurar"}`;
    return [
      status("Croma API", integrations.croma),
      status("Mistral LLM", integrations.llm),
      status("Firecrawl", integrations.firecrawl),
      status("Voz (TTS)", integrations.elevenlabs),
    ].join(" · ");
  }, [integrations]);

  const formatSunHour = (hourVal: number) => {
    const h = Math.floor(hourVal);
    const m = Math.round((hourVal - h) * 60);
    return `${String(h).padStart(2, "0")}:${String(m === 60 ? 0 : m).padStart(2, "0")}`;
  };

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
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-stone-200/80 bg-white px-4 py-2">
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
            <h1 className="text-[13px] font-semibold tracking-tight text-stone-900">URBE 3D</h1>
            <div className="flex items-center gap-0.5 rounded-lg bg-stone-100/90 p-0.5">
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
                    if (q.id !== quadrantId) switchQuadrant(q.id);
                  }}
                  className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition-[color,background-color] duration-150 ${
                    quadrantId === q.id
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
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-medium transition-[color,background-color,transform] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C2593F]/35 active:scale-[0.98] ${
                  active
                    ? "bg-white text-stone-900 shadow-[0_1px_2px_rgba(28,25,23,0.06)]"
                    : "text-stone-500 hover:text-stone-900"
                }`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${layer.dotClass}`} />
                <span>{layer.label}</span>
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

          <div
            title={integrationsTooltip}
            className="hidden items-center gap-1.5 px-1.5 font-mono text-[10px] text-stone-500 xl:flex"
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                activeIntegrationsCount > 0 ? "bg-emerald-500" : "bg-stone-300"
              }`}
            />
            <span className="tabular-nums">API {activeIntegrationsCount}/4</span>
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
            <span className="max-w-[120px] truncate">
              {glbLabel ? glbLabel : ".glb"}
            </span>
          </button>

          {glbUrl && (
            <button
              type="button"
              onClick={handleResetToProcedural}
              title="Volver a maqueta El Golf base"
              aria-label="Volver a maqueta El Golf base"
              className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-stone-200/90 bg-white text-stone-500 transition-[color,background-color,border-color,transform] duration-150 hover:border-stone-300 hover:bg-stone-50 hover:text-stone-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C2593F]/35 active:scale-[0.97]"
            >
              <RotateCcw className="h-3 w-3" />
            </button>
          )}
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
            onSelectZone={handleSelectZone}
            onMeshesDiscovered={handleMeshesDiscovered}
            onCatalogBuilt={handleCatalogBuilt}
            onGlbError={handleGlbError}
          />

          {/* Top-left 3D Search Bar + Silent Quadrant Summary */}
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

          {/* Top-center Terreno helper pill */}
          {selectionMode === "lot" && (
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
                className="urbe-slider-solar w-20"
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
        </section>

        <aside className="flex h-[50vh] w-full shrink-0 flex-col border-t border-stone-200/80 bg-white lg:h-full lg:w-[400px] lg:border-l lg:border-t-0 xl:w-[420px]">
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
                    if (tab.id !== "simulator") {
                      setSimulationPreview(null);
                    }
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
                onSelectZone={(id) => handleSelectZone(id)}
                onSimulateHere={() => setActiveTab("simulator")}
              />
            )}
            {activeTab === "simulator" && (
              <SimulatorPanel
                selectedZone={selectedZone}
                selectedBuilding={selectedBuilding}
                onSelectZone={(id) => handleSelectZone(id)}
                onSimulationUpdate={handleSimulationUpdate}
              />
            )}
            {activeTab === "copilot" && (
              <CopilotPanel
                selectedZone={selectedZone}
                availableMeshNames={
                  availableMeshNames.length > 0
                    ? availableMeshNames
                    : zones.map((z) => z.id)
                }
                onHighlightZones={handleHighlightZones}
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
        </aside>
      </main>
    </div>
  );
}

export default App;
