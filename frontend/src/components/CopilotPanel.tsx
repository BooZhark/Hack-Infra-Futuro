import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUpRight,
  Loader2,
  MessagesSquare,
  RefreshCw,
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
  messages: CopilotMessage[];
  loading: boolean;
  onAppendMessage: (targetQuadrant: QuadrantId, msg: CopilotMessage) => void;
  onClearMessages: (targetQuadrant: QuadrantId) => void;
  onSetLoading: (targetQuadrant: QuadrantId, loading: boolean) => void;
  onHighlightZones: (
    ids: string[],
    suggestedLayer?: LayerType,
    targetQuadrant?: QuadrantId
  ) => void;
  onFlyTo?: (targetId: string, targetQuadrant?: QuadrantId) => void;
  onSetSunHour?: (hour: number, targetQuadrant?: QuadrantId) => void;
  onApplySimulation?: (sim: CopilotSuggestedSimulation) => void;
}

interface QuickPrompt {
  tag: string;
  query: string;
}

function buildContextualPrompts(params: {
  quadrantId: QuadrantId;
  selectedZone: ZoneCatalogEntry;
  selectedBuilding: SelectedBuildingInfo | null;
  simulationPreview: SimulationPreviewState | null;
  askedQueries: Set<string>;
  promptPage: number;
}): QuickPrompt[] {
  const {
    quadrantId,
    selectedZone,
    selectedBuilding,
    simulationPreview,
    askedQueries,
    promptPage,
  } = params;

  const isNunoa = quadrantId === "nunoa";
  const prcCode = selectedZone.prcZone.split(" ")[0];
  const parkName = isNunoa ? "Plaza Ñuñoa" : "Plaza Perú";
  const isPark = isParkId(selectedZone.id);
  const isVacant = Boolean(selectedBuilding?.isVacantLot);
  const hasBuilding =
    Boolean(selectedBuilding) &&
    !isVacant &&
    !isParkId(selectedBuilding?.buildingId) &&
    (selectedBuilding?.realHeightM || 0) > 0;

  const pool: QuickPrompt[] = [];

  if (simulationPreview?.active) {
    pool.push({
      tag: `Simulación · ${simulationPreview.floors}P`,
      query: `Evaluando la simulación actual de ${simulationPreview.floors} pisos en ${selectedZone.name}, ¿qué riesgos normativos, viales o vecinales debo resolver ante la DOM?`,
    });
  }

  if (isVacant && selectedBuilding) {
    const targetFloors = Math.max(3, Math.min(selectedZone.maxFloors || 10, 14));
    pool.push(
      {
        tag: `Cabida · ${prcCode}`,
        query: `¿Cuál es la cabida máxima legal, constructibilidad y ocupación en este terreno de ~${selectedBuilding.footprintM2.toLocaleString("es-CL")} m² en ${selectedZone.name}?`,
      },
      {
        tag: `Simular · ${targetFloors}P`,
        query: `Simula un proyecto de ${targetFloors} pisos en este terreno de ${selectedZone.name} y evalúa impacto vial y sombra.`,
      },
      {
        tag: "Vecinos · Fricción",
        query: `¿Qué prioridades vecinales y mitigaciones tempranas conviene considerar antes de presentar un anteproyecto en ${selectedZone.name}?`,
      },
      {
        tag: "DOM · Requisitos",
        query: `¿Qué exigencias de antejardín, rasante e IMIV aplican a una obra nueva en ${selectedZone.name}?`,
      }
    );
  } else if (isPark) {
    const altSector = isNunoa ? "Eje Av. Irarrázaval" : "Isidora Norte o Don Carlos";
    pool.push(
      {
        tag: "Protección · AV-Parque",
        query: `¿Por qué ${parkName} está protegida como Área Verde Comunal y cómo condiciona la altura de las manzanas vecinas?`,
      },
      {
        tag: "Sombra · 17:00",
        query: `¿Cómo afecta la sombra de la tarde (17:00) sobre ${parkName} y qué sectores colindantes tienen menor rasante?`,
      },
      {
        tag: "Potencial · Entorno",
        query: `¿En qué manzanas cercanas a ${parkName} (${altSector}) sí existe mayor potencial constructivo sin generar conflicto vecinal?`,
      },
      {
        tag: "Legal · BNUP",
        query: `¿Qué normas de Ley Chile y dictámenes de Contraloría resguardan los bienes nacionales de uso público como ${parkName}?`,
      }
    );
  } else if (hasBuilding && selectedBuilding) {
    const remaining =
      selectedZone.maxFloors > 0
        ? selectedZone.maxFloors - selectedBuilding.estimatedFloors
        : 0;
    const isOver =
      selectedZone.maxFloors > 0 &&
      selectedBuilding.estimatedFloors > selectedZone.maxFloors;

    if (isOver) {
      pool.push({
        tag: "Preexistente · Art. 62",
        query: `${selectedBuilding.displayName} tiene ~${selectedBuilding.estimatedFloors} pisos y supera el tope actual de ${selectedZone.maxFloors} pisos (${prcCode}): ¿cómo aplica el Art. 62 de la LGUC si se quisiera intervenir?`,
      });
    } else if (remaining >= 3) {
      pool.push({
        tag: `Potencial +${remaining}P`,
        query: `${selectedBuilding.displayName} tiene ~${selectedBuilding.estimatedFloors} pisos frente a un tope de ${selectedZone.maxFloors} pisos: simula una cabida viable en ${selectedZone.name} y evalúa su impacto.`,
      });
    } else {
      pool.push({
        tag: `Normativa · ${prcCode}`,
        query: `¿Qué permite desarrollar o remodelar el PRC en ${selectedBuilding.displayName} (${selectedZone.name}) y qué incentivos aplican?`,
      });
    }
  } else {
    const simFloors = Math.max(3, Math.min(selectedZone.maxFloors || 8, 12));
    const simUse =
      selectedZone.allowedUses.find((u) => u !== "area_verde") || "mixto";
    pool.push(
      {
        tag: `PRC · ${prcCode}`,
        query: `¿Qué permite construir exactamente ${selectedZone.name} (${prcCode}), cuál es su constructibilidad y qué incentivos tiene?`,
      },
      {
        tag: `Simular · ${simFloors}P`,
        query: `Simula un proyecto de uso ${simUse} de ${simFloors} pisos en ${selectedZone.name} y dime si cumple con el PRC y qué opinan los vecinos.`,
      }
    );
  }

  // Contextual CChC / developer / municipal follow-up pool
  if (!isPark) {
    if (selectedZone.gastronomySetbackException) {
      pool.push({
        tag: "Gastronomía · Placa",
        query: `¿Cómo funciona la excepción de antejardín gastronómico y el incentivo de +1 piso por placa comercial en ${selectedZone.name}?`,
      });
    }
    if (isNunoa) {
      pool.push({
        tag: "Mod. 18 · Irarrázaval",
        query:
          "¿Cómo cambia el potencial inmobiliario entre la Modificación 18 en Av. Irarrázaval (15P) y el barrio protegido Dublé Almeyda (3P)?",
      });
    }
    pool.push(
      {
        tag: "Avalúo · UF/m²",
        query: `¿Cómo se compara el valor estimado de suelo (~${selectedZone.estimatedAppraisalUfM2} UF/m²) de ${selectedZone.name} frente al resto del cuadrante?`,
      },
      {
        tag: "Sombra · 17:00",
        query: `Muestra el sol a las 17:00 y explica cómo controlar conos de sombra desde ${selectedZone.name} hacia ${parkName}.`,
      },
      {
        tag: "Vial · IMIV",
        query: `¿En qué casos un proyecto en ${selectedZone.name} gatilla Informe de Mitigación de Impacto Vial (IMIV) y qué mitigaciones exige?`,
      },
      {
        tag: "Vecinos · Consenso",
        query: `¿Qué buscan los vecinos de ${selectedZone.name} y qué diseño tiene menor fricción comunitaria?`,
      },
      {
        tag: "Legal · CGR",
        query: `¿Qué normas de Ley Chile y dictámenes de Contraloría son clave al tramitar permisos DOM en ${isNunoa ? "Ñuñoa" : "Las Condes"}?`,
      }
    );
  }

  // Deduplicate by query and skip prompts already asked in the current chat
  const seen = new Set<string>();
  const fresh = pool.filter((item) => {
    const key = item.query.trim().toLowerCase();
    if (seen.has(key) || askedQueries.has(key)) return false;
    seen.add(key);
    return true;
  });

  const source =
    fresh.length >= 4
      ? fresh
      : pool.filter((item) => {
          const key = item.query.trim().toLowerCase();
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        });

  if (source.length <= 4) return source;
  const start = (promptPage * 4) % source.length;
  const rotated: QuickPrompt[] = [];
  for (let i = 0; i < 4; i++) {
    rotated.push(source[(start + i) % source.length]);
  }
  return rotated;
}

export function CopilotPanel({
  quadrantId,
  selectedZone,
  selectedBuilding,
  simulationPreview,
  activeSiiProp,
  availableMeshNames,
  elevenlabsConfigured = false,
  messages,
  loading,
  onAppendMessage,
  onClearMessages,
  onSetLoading,
  onHighlightZones,
  onFlyTo,
  onSetSunHour,
  onApplySimulation,
}: CopilotPanelProps) {
  const [question, setQuestion] = useState("");
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [promptPage, setPromptPage] = useState(0);
  const activeAudioRef = useRef<HTMLAudioElement | null>(null);
  const activeAudioUrlRef = useRef<string | null>(null);
  const feedEndRef = useRef<HTMLDivElement | null>(null);
  const didMountScrollRef = useRef(false);

  useEffect(() => {
    setPromptPage(0);
  }, [quadrantId, selectedZone.id, selectedBuilding?.buildingId]);

  useEffect(() => {
    if (messages.length > 0 || loading) {
      feedEndRef.current?.scrollIntoView({
        block: "end",
        behavior: didMountScrollRef.current ? "smooth" : "auto",
      });
    }
    didMountScrollRef.current = true;
  }, [messages.length, loading]);

  const askedQueries = useMemo(() => {
    const set = new Set<string>();
    for (const m of messages) {
      if (m.role === "user") set.add(m.text.trim().toLowerCase());
    }
    return set;
  }, [messages]);

  const quickPrompts = useMemo(
    () =>
      buildContextualPrompts({
        quadrantId,
        selectedZone,
        selectedBuilding,
        simulationPreview,
        askedQueries,
        promptPage,
      }),
    [quadrantId, selectedZone, selectedBuilding, simulationPreview, askedQueries, promptPage]
  );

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

    const requestQuadrant = quadrantId;
    const historyPayload = messages
      .filter((m) => !m.id.startsWith("err-"))
      .slice(-8)
      .map((m) => ({
        role: m.role,
        text: m.text,
      }));

    const userMsg: CopilotMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      text: clean,
    };
    onAppendMessage(requestQuadrant, userMsg);
    setQuestion("");
    onSetLoading(requestQuadrant, true);

    try {
      const res = await fetch("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: clean,
          quadrantId: requestQuadrant,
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
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        onAppendMessage(requestQuadrant, {
          id: `err-${Date.now()}`,
          role: "assistant",
          text:
            (typeof data.error === "string" && data.error) ||
            "No pude procesar tu consulta. Intenta nuevamente.",
        });
        return;
      }

      const appliedActions: string[] = [];
      if (typeof data.suggestedSunHour === "number" && onSetSunHour) {
        onSetSunHour(data.suggestedSunHour, requestQuadrant);
        const h = Math.floor(data.suggestedSunHour);
        const m = Math.round((data.suggestedSunHour - h) * 60);
        appliedActions.push(`Sol ${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`);
      }
      if (typeof data.flyToId === "string" && data.flyToId && onFlyTo) {
        onFlyTo(data.flyToId, requestQuadrant);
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
      onAppendMessage(requestQuadrant, assistantMsg);

      if (Array.isArray(data.highlightIds) && data.highlightIds.length > 0) {
        onHighlightZones(data.highlightIds, data.suggestedLayer, requestQuadrant);
      }
    } catch {
      onAppendMessage(requestQuadrant, {
        id: `err-${Date.now()}`,
        role: "assistant",
        text: "No pude conectarme con el backend en /api/ask. Verifica que el servidor esté corriendo.",
      });
    } finally {
      onSetLoading(requestQuadrant, false);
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
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <span className="font-mono text-[10px] uppercase tracking-wider text-stone-400">
                Preguntas sugeridas · {selectedBuilding?.displayName || selectedZone.name}
              </span>
              <button
                type="button"
                onClick={() => setPromptPage((p) => p + 1)}
                className="inline-flex shrink-0 items-center gap-1 font-mono text-[10px] text-stone-500 transition-colors hover:text-[#C2593F]"
                title="Mostrar otras preguntas sugeridas"
              >
                <RefreshCw className="h-2.5 w-2.5" />
                Otras ideas
              </button>
            </div>
            <div className="divide-y divide-stone-200/70 border-y border-stone-200/70">
              {quickPrompts.map((item, idx) => (
                <button
                  key={`${item.tag}-${idx}`}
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
              disabled={loading}
              onClick={() => {
                stopSpeaking();
                onClearMessages(quadrantId);
              }}
              className="shrink-0 font-mono text-[10px] text-stone-400 transition-colors hover:text-stone-700 disabled:opacity-40"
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
                Consultando normativa PRC y registros oficiales...
              </div>
            )}
            <div ref={feedEndRef} />
          </div>

          {chatInputForm}
        </>
      )}
    </div>
  );
}
