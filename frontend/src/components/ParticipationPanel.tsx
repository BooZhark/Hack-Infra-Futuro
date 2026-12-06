import { useState } from "react";
import { Loader2, MessageSquarePlus, Users } from "lucide-react";
import { FeedbackEntry, ZoneCatalogEntry } from "../types";

interface ParticipationPanelProps {
  selectedZone: ZoneCatalogEntry;
  feedbackItems: FeedbackEntry[];
  onFeedbackCreated: (items: FeedbackEntry[]) => void;
}

const PRIORITY_OPTIONS = [
  "Áreas verdes",
  "Comercio local",
  "Menor altura/sombra",
  "Vivienda asequible",
  "Movilidad peatonal",
  "Seguridad",
];

export function ParticipationPanel({
  selectedZone,
  feedbackItems,
  onFeedbackCreated,
}: ParticipationPanelProps) {
  const [role, setRole] = useState("Residente");
  const [priorities, setPriorities] = useState<string[]>(["Áreas verdes", "Movilidad peatonal"]);
  const [comment, setComment] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const zoneFeedback = feedbackItems.filter((item) => item.zoneId === selectedZone.id);

  // Aggregate priority counts across the whole quadrant
  const counts = PRIORITY_OPTIONS.map((opt) => ({
    label: opt,
    count: feedbackItems.filter((item) => item.priorities.includes(opt)).length,
  })).sort((a, b) => b.count - a.count);

  const maxCount = Math.max(1, ...counts.map((c) => c.count));

  function togglePriority(label: string) {
    setPriorities((prev) =>
      prev.includes(label) ? prev.filter((p) => p !== label) : [...prev, label]
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!comment.trim() || submitting) return;

    setSubmitting(true);
    setSubmitError(null);
    try {
      const res = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          zoneId: selectedZone.id,
          role,
          priorities,
          comment,
        }),
      });
      const data = (await res.json()) as {
        ok: boolean;
        items?: FeedbackEntry[];
        error?: string;
      };
      if (data.ok && data.items) {
        onFeedbackCreated(data.items);
        setComment("");
      } else {
        setSubmitError(data.error || "No se pudo registrar el aporte.");
      }
    } catch {
      setSubmitError("No se pudo conectar con el servidor para guardar tu aporte.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Structured Citizen Input Form */}
      <form onSubmit={handleSubmit}>
        <div className="flex items-center gap-1.5 text-xs font-semibold text-stone-900">
          <MessageSquarePlus className="h-3.5 w-3.5 text-[#C2593F]" />
          <span className="truncate">Aporte vecinal · {selectedZone.name}</span>
        </div>

        <p className="mt-1 text-[11px] text-stone-500">
          Captura prioridades concretas por manzana, más allá de un simple &quot;sí o no&quot;.
        </p>

        <div className="mt-2.5">
          <label className="text-[10px] text-stone-500">Perfil en el barrio</label>
          <select
            value={role}
            onChange={(e) => setRole(e.target.value)}
            className="mt-1 w-full rounded-lg border border-stone-200 bg-[#FAF8F5] px-2.5 py-1.5 text-xs text-stone-900 outline-none transition-colors focus:border-[#C2593F] focus:bg-white"
          >
            <option value="Residente">Residente</option>
            <option value="Trabajador">Trabajador del sector</option>
            <option value="Comerciante">Comerciante local</option>
            <option value="Arquitecto">Arquitecto / Urbanista</option>
          </select>
        </div>

        <div className="mt-2.5">
          <label className="text-[10px] text-stone-500">Prioridades para esta manzana</label>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {PRIORITY_OPTIONS.map((opt) => {
              const active = priorities.includes(opt);
              return (
                <button
                  key={opt}
                  type="button"
                  onClick={() => togglePriority(opt)}
                  className={`rounded-md border px-2.5 py-1 text-[11px] transition-colors duration-150 active:scale-[0.97] ${
                    active
                      ? "border-[#C2593F]/45 bg-[#FDF8F6] font-medium text-[#9F412A]"
                      : "border-stone-200 bg-[#FAF8F5] text-stone-600 hover:border-stone-300 hover:text-stone-900"
                  }`}
                >
                  {opt}
                </button>
              );
            })}
          </div>
        </div>

        <textarea
          rows={2}
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          placeholder="¿Qué mitigación o mejora debería exigir este sector?"
          className="mt-2.5 w-full rounded-lg border border-stone-200 bg-[#FAF8F5] px-2.5 py-2 text-xs text-stone-900 placeholder-stone-400 outline-none transition-colors focus:border-[#C2593F] focus:bg-white"
        />

        <button
          type="submit"
          disabled={submitting || !comment.trim()}
          className="mt-2.5 flex w-full items-center justify-center gap-2 rounded-lg bg-[#C2593F] px-3 py-2 text-xs font-medium text-white shadow-sm transition-colors duration-150 hover:bg-[#A84931] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C2593F]/50 active:scale-[0.98] disabled:opacity-50"
        >
          {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          Registrar aporte en el mapa 3D
        </button>

        {submitError && (
          <p className="mt-2 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-800">
            {submitError}
          </p>
        )}
      </form>

      {/* Consensus Bars */}
      <div className="border-t border-stone-200/80 pt-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-stone-900">
            <Users className="h-3.5 w-3.5 text-[#C2593F]" />
            <span>Consenso ciudadano del cuadrante</span>
          </div>
          <span className="font-mono text-[10px] tabular-nums text-stone-400">
            {feedbackItems.length} aportes
          </span>
        </div>
        <div className="mt-3 space-y-2.5">
          {counts.map((c) => (
            <div key={c.label}>
              <div className="flex justify-between text-[11px]">
                <span className="text-stone-700">{c.label}</span>
                <span className="font-mono tabular-nums text-stone-500">{c.count}</span>
              </div>
              <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-stone-100">
                <div
                  className="h-full rounded-full bg-[#C2593F] transition-[width] duration-200"
                  style={{ width: `${(c.count / maxCount) * 100}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Zone-specific feedback list */}
      <div className="space-y-2 border-t border-stone-200/80 pt-4">
        <div className="flex items-center justify-between">
          <h4 className="font-mono text-[10px] font-medium uppercase tracking-wider text-stone-400">
            Aportes en {selectedZone.name}
          </h4>
          <span className="font-mono text-[10px] tabular-nums text-stone-400">
            {zoneFeedback.length}
          </span>
        </div>
        {zoneFeedback.length === 0 ? (
          <p className="py-2 text-xs text-stone-500">
            Aún no hay comentarios en esta manzana. Sé el primero en registrar una prioridad.
          </p>
        ) : (
          <div className="divide-y divide-stone-200/70">
            {zoneFeedback.map((fb) => (
              <div key={fb.id} className="py-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-[#9F412A]">{fb.role}</span>
                  {fb.isSeed && (
                    <span className="font-mono text-[9px] text-stone-400">
                      Registro base
                    </span>
                  )}
                </div>
                <p className="mt-1 leading-relaxed text-stone-700">{fb.comment}</p>
                <div className="mt-2 flex flex-wrap gap-1">
                  {fb.priorities.map((p) => (
                    <span
                      key={p}
                      className="rounded bg-stone-100 px-1.5 py-0.5 text-[10px] text-stone-600"
                    >
                      {p}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
