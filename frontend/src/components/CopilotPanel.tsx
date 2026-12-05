import { useState } from "react";
import { Loader2, Send, Sparkles, Volume2 } from "lucide-react";
import { CopilotMessage, LayerType, ZoneCatalogEntry } from "../types";

interface CopilotPanelProps {
  selectedZone: ZoneCatalogEntry;
  availableMeshNames: string[];
  onHighlightZones: (ids: string[], suggestedLayer?: LayerType) => void;
}

const QUICK_PROMPTS = [
  "¿Qué permite construir el PRC en Isidora Goyenechea y cuál es la excepción gastronómica?",
  "¿Dónde están las zonas con mayor avalúo UF/m² en este cuadrante?",
  "¿Cómo protegemos Plaza Perú de conos de sombra en Don Carlos?",
  "¿Qué normas de Ley Chile y Contraloría aplican a permisos en El Golf?",
];

export function CopilotPanel({
  selectedZone,
  availableMeshNames,
  onHighlightZones,
}: CopilotPanelProps) {
  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(false);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [messages, setMessages] = useState<CopilotMessage[]>([
    {
      id: "welcome",
      role: "assistant",
      text: "Hola, soy el Copiloto Territorial 3D de El Golf. Pregúntame sobre normativa del PRC de Las Condes, avalúos del SII, dictámenes o impactos en el barrio y te mostraré las manzanas directamente en el modelo 3D.",
    },
  ]);

  async function askQuestion(textToAsk: string) {
    const clean = textToAsk.trim();
    if (!clean || loading) return;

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
          selectedZoneId: selectedZone.id,
          availableMeshNames,
        }),
      });
      const data = await res.json();
      const assistantMsg: CopilotMessage = {
        id: `a-${Date.now()}`,
        role: "assistant",
        text: data.answer || "No pude generar respuesta.",
        highlightIds: data.highlightIds || [],
        keyTakeaways: data.keyTakeaways || [],
        sources: data.sources || [],
        mode: data.mode,
        cromaLiveUsed: data.cromaLiveUsed,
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
      window.speechSynthesis?.cancel();
      setSpeakingId(null);
      return;
    }

    setSpeakingId(msg.id);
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
        audio.onended = () => {
          setSpeakingId(null);
          URL.revokeObjectURL(url);
        };
        await audio.play();
        return;
      }
    } catch {
      // Fall through to Web Speech API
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

  return (
    <div className="flex h-full flex-col gap-3">
      {/* Quick prompt chips */}
      <div className="flex flex-wrap gap-1.5">
        {QUICK_PROMPTS.map((q) => (
          <button
            key={q}
            type="button"
            onClick={() => askQuestion(q)}
            className="rounded-lg border border-white/10 bg-zinc-900/80 px-2.5 py-1 text-left text-[11px] text-zinc-300 transition hover:border-violet-500/50 hover:text-white"
          >
            {q}
          </button>
        ))}
      </div>

      {/* Messages feed */}
      <div className="flex-1 space-y-2.5 overflow-y-auto pr-1">
        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`rounded-xl border p-3 text-xs ${
              msg.role === "user"
                ? "ml-6 border-violet-500/30 bg-violet-500/15 text-violet-100"
                : "mr-2 border-white/10 bg-zinc-900/80 text-zinc-200"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                {msg.role === "assistant" && <Sparkles className="h-3 w-3 text-violet-400" />}
                {msg.role === "user" ? "Tú" : "Copiloto URBE 3D"}
                {msg.cromaLiveUsed && (
                  <span className="ml-1 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[9px] text-emerald-300">
                    Croma en vivo
                  </span>
                )}
              </span>

              {msg.role === "assistant" && (
                <button
                  type="button"
                  onClick={() => speakText(msg)}
                  className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-zinc-950/70 px-2 py-0.5 text-[10px] text-zinc-300 hover:border-violet-500/40 hover:text-white"
                >
                  <Volume2 className="h-3 w-3 text-violet-400" />
                  {speakingId === msg.id ? "Detener" : "Escuchar"}
                </button>
              )}
            </div>

            <p className="mt-1.5 leading-relaxed">{msg.text}</p>

            {msg.keyTakeaways && msg.keyTakeaways.length > 0 && (
              <ul className="mt-2 space-y-1 border-t border-white/5 pt-2 text-[11px] text-zinc-300">
                {msg.keyTakeaways.map((t, i) => (
                  <li key={i} className="flex gap-1.5">
                    <span className="text-violet-400">•</span>
                    <span>{t}</span>
                  </li>
                ))}
              </ul>
            )}

            {msg.sources && msg.sources.length > 0 && (
              <div className="mt-2 space-y-1 border-t border-white/5 pt-2">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                  Fuentes oficiales Croma
                </div>
                {msg.sources.map((src, idx) => (
                  <div
                    key={idx}
                    className="rounded-md bg-zinc-950/80 px-2 py-1 text-[10px] text-zinc-300"
                  >
                    <span className="font-semibold text-emerald-300">{src.source}:</span>{" "}
                    {src.title} {src.identifier ? `(${src.identifier})` : ""}
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
        {loading && (
          <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-zinc-900/70 p-3 text-xs text-zinc-400">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-violet-400" />
            Consultando normativa PRC y registros oficiales en Croma...
          </div>
        )}
      </div>

      {/* Input form */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          askQuestion(question);
        }}
        className="flex gap-2 pt-1"
      >
        <input
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder={`Pregunta sobre ${selectedZone.name}...`}
          className="w-full rounded-lg border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-zinc-100 outline-none focus:border-violet-500"
        />
        <button
          type="submit"
          disabled={loading || !question.trim()}
          className="shrink-0 rounded-lg bg-violet-600 px-3 py-2 text-xs font-medium text-white transition hover:bg-violet-500 disabled:opacity-50"
        >
          <Send className="h-3.5 w-3.5" />
        </button>
      </form>
    </div>
  );
}
