import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  Loader2,
  MessagesSquare,
  Send,
  SlidersHorizontal,
  Volume2,
} from "lucide-react";
import {
  CopilotMessage,
  CopilotSuggestedSimulation,
  LayerType,
  QuadrantId,
  SelectedBuildingInfo,
  SiiPropertyData,
  SimulationPreviewState,
  ZoneCatalogEntry,
} from "../types";
import { getCommuneName } from "../utils/formatters";
import { isParkId } from "../utils/glbProcessor";

interface CopilotPanelProps {
  quadrantId: QuadrantId;
  selectedZone: ZoneCatalogEntry;
  selectedBuilding: SelectedBuildingInfo | null;
  simulationPreview: SimulationPreviewState | null;
  activeSiiProp: SiiPropertyData | null;
  availableMeshNames: string[];
  elevenlabsConfigured?: boolean;
  onHighlightZones: (ids: string[], suggestedLayer?: LayerType) => void;
  onFlyTo?: (targetId: string) => void;
  onSetSunHour?: (hour: number) => void;
  onApplySimulation?: (sim: CopilotSuggestedSimulation) => void;
}

const LAS_CONDES_PROMPTS = [
  {
    tag: "PRC · Isidora",
    query:
      "¿Qué permite construir el PRC en Isidora Goyenechea y cuál es la excepción gastronómica?",
  },
  {
    tag: "Sombra · 17:00",
    query: "¿Cómo afecta la sombra a las 17:00 sobre Plaza Perú desde Don Carlos?",
  },
  {
    tag: "Simular · 12P",
    query: "Simula un proyecto residencial de 12 pisos aquí y dime qué opinan los vecinos.",
  },
  {
    tag: "Legal · CGR",
    query: "¿Qué artículos de la LGUC y dictámenes de Contraloría aplican a edificios preexistentes?",
  },
];

const NUNOA_PROMPTS = [
  {
    tag: "Mod. 18 · Irarrázaval",
    query: "¿Cuál es el tope de altura de la Modificación 18 en Av. Irarrázaval y qué usos admite?",
  },
  {
    tag: "Sombra · 17:00",
    query: "¿Cómo proyecta sombra a las 17:00 sobre Plaza Ñuñoa y el barrio Dublé Almeyda?",
  },
  {
    tag: "Simular · 8P",
    query: "Simula un proyecto mixto de 8 pisos aquí y revisa las prioridades vecinales.",
  },
  {
    tag: "Legal · CGR",
    query: "¿Qué normas de Ley Chile y Contraloría aplican a permisos en Plaza Ñuñoa?",
  },
];

export function CopilotPanel({
  quadrantId,
  selectedZone,
  selectedBuilding,
  simulationPreview,
  activeSiiProp,
  availableMeshNames,
  elevenlabsConfigured = false,
  onHighlightZones,
  onFlyTo,
  onSetSunHour,
  onApplySimulation,
}: CopilotPanelProps) {
  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(false);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [messages, setMessages] = useState<CopilotMessage[]>([]);
  const activeAudioRef = useRef<HTMLAudioElement | null>(null);
  const activeAudioUrlRef = useRef<string | null>(null);

  const quickPrompts = quadrantId === "nunoa" ? NUNOA_PROMPTS : LAS_CONDES_PROMPTS;

  const stopSpeaking = useCallback(() => {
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
    setSpeakingId(null);
  }, []);

  useEffect(() => {
    return () => stopSpeaking();
  }, [stopSpeaking]);

  async function askQuestion(textToAsk: string) {
    const clean = textToAsk.trim();
    if (!clean || loading) return;

    const historyPayload = messages.slice(-4).map((m) => ({
      role: m.role,
      text: m.text,
    }));

    const userMsg: CopilotMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      text: clean,
    };
    setMessages((prev) => [...prev, userMsg]);
    setQuestion("");
    setLoading(true);

    try {
      const res = await fetch("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: clean,
          quadrantId,
          selectedZoneId: selectedZone.id,
          availableMeshNames,
          selectedBuilding:
            selectedBuilding && !isParkId(selectedBuilding.buildingId)
              ? {
                  buildingId: selectedBuilding.buildingId,
                  displayName: selectedBuilding.displayName,
                  realHeightM: selectedBuilding.realHeightM,
                  estimatedFloors: selectedBuilding.estimatedFloors,
                  footprintM2: selectedBuilding.footprintM2,
                  isVacantLot: selectedBuilding.isVacantLot,
                }
              : null,
          simulationState: simulationPreview?.active ? simulationPreview : null,
          siiSummary: activeSiiProp
            ? {
                rol: activeSiiProp.rol,
                address: activeSiiProp.address,
                landUse: activeSiiProp.land_use,
                appraisalTotal: activeSiiProp.appraisal_total,
                landArea: activeSiiProp.land_area,
                unitValue: activeSiiProp.homogeneous_area?.unit_value,
              }
            : null,
          history: historyPayload,
        }),
      });
      const data = await res.json();

      const appliedActions: string[] = [];
      if (typeof data.suggestedSunHour === "number" && onSetSunHour) {
        onSetSunHour(data.suggestedSunHour);
        const h = Math.floor(data.suggestedSunHour);
        const m = Math.round((data.suggestedSunHour - h) * 60);
        appliedActions.push(`Sol ${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`);
      }
      if (typeof data.flyToId === "string" && data.flyToId && onFlyTo) {
        onFlyTo(data.flyToId);
        appliedActions.push("Enfoque 3D");
      }

      const assistantMsg: CopilotMessage = {
        id: `a-${Date.now()}`,
        role: "assistant",
        text: data.answer || "No pude generar respuesta.",
        highlightIds: data.highlightIds || [],
        keyTakeaways: data.keyTakeaways || [],
        sources: data.sources || [],
        mode: data.mode,
        cromaLiveUsed: data.cromaLiveUsed,
        suggestedSimulation: data.suggestedSimulation,
        ...(appliedActions.length > 0 ? { appliedActions } : {}),
      };
      setMessages((prev) => [...prev, assistantMsg]);

      if (Array.isArray(data.highlightIds) && data.highlightIds.length > 0) {
        onHighlightZones(data.highlightIds, data.suggestedLayer);
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: "assistant",
          text: "No pude conectarme con el backend en /api/ask. Verifica que el servidor esté corriendo.",
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  async function speakText(msg: CopilotMessage) {
    if (speakingId === msg.id) {
      stopSpeaking();
      return;
    }

    stopSpeaking();
    setSpeakingId(msg.id);
    if (elevenlabsConfigured) {
      try {
        const res = await fetch("/api/tts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: msg.text }),
        });

        const contentType = res.headers.get("content-type") || "";
        if (res.ok && contentType.includes("audio/")) {
          const blob = await res.blob();
          const url = URL.createObjectURL(blob);
          const audio = new Audio(url);
          activeAudioRef.current = audio;
          activeAudioUrlRef.current = url;
          audio.onended = () => stopSpeaking();
          audio.onerror = () => stopSpeaking();
          await audio.play();
          return;
        }
      } catch {
        // Fall through to Web Speech API
      }
    }

    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(msg.text);
      utter.lang = "es-CL";
      utter.rate = 1.05;
      utter.onend = () => setSpeakingId(null);
      utter.onerror = () => setSpeakingId(null);
      window.speechSynthesis.speak(utter);
    } else {
      setSpeakingId(null);
    }
  }

  const communeName = getCommuneName(selectedZone.quadrant || quadrantId);

  const chatInputForm = (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        askQuestion(question);
      }}
      className="flex shrink-0 items-center gap-2 rounded-xl border border-stone-200/90 bg-[#FAF8F5] p-1.5 transition-[border-color,background-color] duration-150 focus-within:border-[#C2593F] focus-within:bg-white"
    >
      <input
        value={question}
        onChange={(e) => setQuestion(e.target.value)}
        placeholder={`Pregunta sobre ${selectedZone.name}...`}
        className="w-full bg-transparent px-2 py-1 text-xs text-stone-900 placeholder-stone-400 outline-none"
      />
      <button
        type="submit"
        disabled={loading || !question.trim()}
        aria-label="Enviar consulta"
        className="inline-flex shrink-0 items-center justify-center rounded-lg bg-[#C2593F] px-3 py-1.5 text-xs font-medium text-white transition-[background-color,transform] duration-150 hover:bg-[#A84931] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C2593F]/45 active:scale-[0.97] disabled:opacity-45"
      >
        <Send className="h-3.5 w-3.5" />
      </button>
    </form>
  );

  return (
    <div className="flex h-full flex-col gap-4">
      {messages.length === 0 ? (
        <div className="space-y-4 overflow-y-auto pr-0.5">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-stone-900">
              <MessagesSquare className="h-3.5 w-3.5 text-[#C2593F]" />
              <span>¿Qué quieres saber de {selectedZone.name}?</span>
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-stone-500">
              Cruzo el PRC de {communeName}, Ley Chile, Contraloría y aportes vecinales; también
              puedo mover el sol o cargar una simulación en el 3D.
            </p>
          </div>

          {chatInputForm}

          <div>
            <div className="mb-1.5 font-mono text-[10px] uppercase tracking-wider text-stone-400">
              Ideas para empezar
            </div>
            <div className="divide-y divide-stone-200/70 border-y border-stone-200/70">
              {quickPrompts.map((item) => (
                <button
                  key={item.tag}
                  type="button"
                  onClick={() => askQuestion(item.query)}
                  className="group flex w-full items-start justify-between gap-2.5 py-2.5 text-left transition-colors duration-150 hover:bg-[#FAF8F5] active:scale-[0.99]"
                >
                  <div className="space-y-0.5">
                    <span className="inline-block font-mono text-[10px] font-medium text-[#C2593F]">
                      {item.tag}
                    </span>
                    <p className="text-[11px] leading-snug text-stone-700 group-hover:text-stone-900">
                      {item.query}
                    </p>
                  </div>
                  <ArrowUpRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-stone-300 transition-colors group-hover:text-[#C2593F]" />
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <>
          {/* Compact quick prompts strip + reset during active conversation */}
          <div className="flex shrink-0 items-center justify-between gap-2">
            <div className="flex min-w-0 gap-1.5 overflow-x-auto pb-0.5">
              {quickPrompts.map((item) => (
                <button
                  key={item.tag}
                  type="button"
                  onClick={() => askQuestion(item.query)}
                  className="shrink-0 rounded-md border border-stone-200 bg-white px-2 py-1 font-mono text-[10px] text-stone-600 transition-colors duration-150 hover:border-[#C2593F]/45 hover:text-stone-900"
                >
                  {item.tag}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setMessages([])}
              className="shrink-0 font-mono text-[10px] text-stone-400 transition-colors hover:text-stone-700"
            >
              Limpiar
            </button>
          </div>

          {/* Chat feed */}
          <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto pr-1">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`rounded-xl p-3 text-xs ${
                  msg.role === "user"
                    ? "ml-6 bg-[#FDF8F6] text-stone-900"
                    : "border border-stone-200/80 bg-white text-stone-800"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono text-[10px] font-medium uppercase tracking-wider text-stone-500">
                      {msg.role === "user" ? "Tú" : "Copiloto"}
                    </span>
                    {msg.appliedActions?.map((act) => (
                      <span
                        key={act}
                        className="rounded bg-amber-50 px-1.5 py-0.5 font-mono text-[9px] font-medium text-amber-800"
                      >
                        {act}
                      </span>
                    ))}
                  </div>

                  {msg.role === "assistant" && (
                    <button
                      type="button"
                      onClick={() => speakText(msg)}
                      className="inline-flex items-center gap-1 rounded border border-stone-200 bg-[#FAF8F5] px-2 py-0.5 text-[10px] text-stone-700 transition-colors duration-150 hover:border-[#C2593F]/40 hover:text-stone-900 active:scale-[0.97]"
                    >
                      <Volume2 className="h-3 w-3 text-[#C2593F]" />
                      {speakingId === msg.id ? "Detener" : "Escuchar"}
                    </button>
                  )}
                </div>

                <p className="mt-1.5 leading-relaxed text-stone-800">{msg.text}</p>

                {msg.suggestedSimulation && onApplySimulation && (
                  <button
                    type="button"
                    onClick={() => onApplySimulation(msg.suggestedSimulation!)}
                    className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-medium text-emerald-800 transition-colors hover:bg-emerald-100"
                  >
                    <SlidersHorizontal className="h-3 w-3" />
                    Simular en 3D ({msg.suggestedSimulation.floors}P
                    {msg.suggestedSimulation.landUse ? ` · ${msg.suggestedSimulation.landUse}` : ""}) →
                  </button>
                )}

                {msg.keyTakeaways && msg.keyTakeaways.length > 0 && (
                  <ul className="mt-2.5 space-y-1 border-t border-stone-100 pt-2 text-[11px] text-stone-700">
                    {msg.keyTakeaways.map((t, i) => (
                      <li key={i} className="flex gap-2">
                        <span className="font-mono text-[#C2593F]">—</span>
                        <span>{t}</span>
                      </li>
                    ))}
                  </ul>
                )}

                {msg.sources && msg.sources.length > 0 && (
                  <div className="mt-2.5 space-y-1.5 border-t border-stone-100 pt-2">
                    <div className="font-mono text-[10px] uppercase tracking-wider text-stone-500">
                      Fuentes oficiales
                    </div>
                    {msg.sources.map((src, idx) => (
                      <div
                        key={idx}
                        className="rounded-r border border-stone-200 border-l-2 border-l-[#C2593F] bg-[#FAF8F5] px-2.5 py-1.5 text-[10px] text-stone-700"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-semibold text-emerald-700">
                            {src.source}
                          </span>
                          {src.url && (
                            <a
                              href={src.url}
                              target="_blank"
                              rel="noreferrer"
                              className="font-mono text-[9px] text-[#C2593F] underline hover:text-[#9F412A]"
                            >
                              Abrir fuente
                            </a>
                          )}
                        </div>
                        <p className="mt-0.5">
                          {src.title} {src.identifier ? `(${src.identifier})` : ""}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
            {loading && (
              <div className="flex items-center gap-2 rounded-xl border border-stone-200 bg-white p-3 text-xs text-stone-600">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#C2593F]" />
                Consultando normativa PRC y registros oficiales en Croma...
              </div>
            )}
          </div>

          {chatInputForm}
        </>
      )}
    </div>
  );
}
