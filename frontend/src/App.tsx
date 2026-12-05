import { useCallback, useEffect, useRef, useState } from "react";
import {
  Box,
  Compass,
  Layers,
  RotateCcw,
  Sliders,
  Sparkles,
  Upload,
  Users,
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
  SelectedBuildingInfo,
  SelectionMode,
  SimulationPreviewState,
  ZoneCatalogEntry,
} from "./types";

const LAYERS: Array<{ id: LayerType; label: string }> = [
  { id: "prc", label: "Normativa PRC" },
  { id: "landuse", label: "Uso de Suelo" },
  { id: "appraisal", label: "Avalúo SII" },
  { id: "participation", label: "Participación" },
];

export function App() {
  const [zones, setZones] = useState<ZoneCatalogEntry[]>([]);
  const [integrations, setIntegrations] = useState<IntegrationStatus>({
    croma: false,
    llm: false,
    firecrawl: false,
    elevenlabs: false,
  });
  const [selectedZoneId, setSelectedZoneId] = useState("manzana_isidora_norte");
  const [selectedMeshName, setSelectedMeshName] = useState<string | null>(null);
  const [selectedBuilding, setSelectedBuilding] = useState<SelectedBuildingInfo | null>(null);
  const [selectionMode, setSelectionMode] = useState<SelectionMode>("building");
  const [availableMeshNames, setAvailableMeshNames] = useState<string[]>([]);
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
          setGlbLabel("ciudad.glb (Seba)");
        }
      })
      .catch(() => {});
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
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-zinc-950 text-zinc-100">
      {/* Top Navigation & Controls */}
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-zinc-950/95 px-4 py-2.5">
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-violet-600/20 text-violet-400 ring-1 ring-violet-500/40">
            <Box className="h-4 w-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-sm font-semibold tracking-tight text-white">URBE 3D</h1>
              <span className="rounded bg-violet-500/15 px-1.5 py-0.5 font-mono text-[10px] text-violet-300">
                Track 01 · CChC
              </span>
            </div>
            <p className="text-[11px] text-zinc-400">
              Copiloto Territorial · Plaza Perú / El Golf, Las Condes
            </p>
          </div>
        </div>

        {/* Layer Switcher */}
        <div className="flex items-center gap-1 rounded-xl border border-white/10 bg-zinc-900/80 p-1">
          <Layers className="ml-1.5 mr-1 h-3.5 w-3.5 text-zinc-400" />
          {LAYERS.map((layer) => (
            <button
              key={layer.id}
              type="button"
              onClick={() => setActiveLayer(layer.id)}
              className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                activeLayer === layer.id
                  ? "bg-violet-600 text-white shadow"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              {layer.label}
            </button>
          ))}
        </div>

        {/* Selection Mode Toggle: Por Edificio vs Por Manzana */}
        <div className="flex items-center gap-0.5 rounded-xl border border-white/10 bg-zinc-900/80 p-1">
          {(
            [
              { id: "building", label: "Edificio" },
              { id: "block", label: "Manzana" },
            ] as const
          ).map((mode) => (
            <button
              key={mode.id}
              type="button"
              onClick={() => {
                setSelectionMode(mode.id);
                setSelectedMeshName(null);
                setSelectedBuilding(null);
              }}
              className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                selectionMode === mode.id
                  ? "bg-zinc-700 text-white shadow-sm"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              {mode.label}
            </button>
          ))}
        </div>

        {/* Integration Pills & Blender GLB Upload */}
        <div className="flex items-center gap-2">
          <div className="hidden items-center gap-1.5 rounded-lg border border-white/10 bg-zinc-900/60 px-2.5 py-1 text-[10px] xl:flex">
            {[
              { key: "croma", label: "Croma", ok: integrations.croma },
              { key: "llm", label: "LLM", ok: integrations.llm },
              { key: "firecrawl", label: "Firecrawl", ok: integrations.firecrawl },
              { key: "elevenlabs", label: "Voz", ok: integrations.elevenlabs },
            ].map((item) => (
              <span key={item.key} className="flex items-center gap-1 text-zinc-300">
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    item.ok ? "bg-emerald-400" : "bg-zinc-600"
                  }`}
                />
                {item.label}
              </span>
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
            className="inline-flex items-center gap-1.5 rounded-lg border border-violet-500/40 bg-violet-500/15 px-3 py-1.5 text-xs font-medium text-violet-200 transition hover:bg-violet-500/25"
          >
            <Upload className="h-3.5 w-3.5" />
            {glbLabel ? `GLB: ${glbLabel}` : "Cargar .glb de Blender"}
          </button>

          {glbUrl && (
            <button
              type="button"
              onClick={handleResetToProcedural}
              title="Volver a maqueta El Golf interactiva"
              className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-300 hover:bg-zinc-800"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Maqueta base
            </button>
          )}
        </div>
      </header>

      {glbNotice && (
        <div className="flex items-center justify-between border-b border-red-500/30 bg-red-950/50 px-4 py-1.5 text-xs text-red-200">
          <span>Error cargando .glb: {glbNotice}</span>
          <button
            type="button"
            onClick={handleResetToProcedural}
            className="underline hover:text-white"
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
            onSelectZone={handleSelectZone}
            onMeshesDiscovered={handleMeshesDiscovered}
            onGlbError={handleGlbError}
          />
        </section>

        <aside className="flex h-[50vh] w-full shrink-0 flex-col border-t border-white/10 bg-zinc-950/95 lg:h-full lg:w-[410px] lg:border-l lg:border-t-0">
          {/* Inspector Tabs */}
          <div className="grid shrink-0 grid-cols-4 border-b border-white/10 bg-zinc-900/50 p-1">
            {[
              { id: "explore" as InspectorTab, label: "Explorar", icon: Compass },
              { id: "simulator" as InspectorTab, label: "Simular", icon: Sliders },
              { id: "copilot" as InspectorTab, label: "Copiloto", icon: Sparkles },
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
                  className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-medium transition ${
                    active
                      ? "bg-zinc-800 text-white shadow-sm"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 text-violet-400" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto p-4">
            {activeTab === "explore" && (
              <ExplorePanel
                zones={zones}
                selectedZone={selectedZone}
                selectedMeshName={selectedMeshName}
                selectedBuilding={selectedBuilding}
                availableMeshNames={availableMeshNames}
                cromaConfigured={integrations.croma}
                onSelectZone={(id) => handleSelectZone(id)}
              />
            )}
            {activeTab === "simulator" && (
              <SimulatorPanel
                selectedZone={selectedZone}
                selectedBuilding={selectedBuilding}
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
