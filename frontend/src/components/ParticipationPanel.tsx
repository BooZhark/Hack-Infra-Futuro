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
      const data = (await res.json()) as { ok: boolean; items?: FeedbackEntry[] };
      if (data.ok && data.items) {
        onFeedbackCreated(data.items);
        setComment("");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* Structured Citizen Input Form */}
      <form
        onSubmit={handleSubmit}
        className="rounded-xl border border-white/10 bg-zinc-900/70 p-3.5"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-100">
            <MessageSquarePlus className="h-3.5 w-3.5 text-pink-400" />
            <span>Aporte vecinal · {selectedZone.name}</span>
          </div>
        </div>

        <p className="mt-1 text-[11px] text-zinc-400">
          Captura prioridades concretas por manzana, más allá de un simple &quot;sí o no&quot;.
        </p>

        <div className="mt-2.5">
          <label className="text-[10px] text-zinc-400">Tu perfil en el barrio</label>
          <select
            value={role}
            onChange={(e) => setRole(e.target.value)}
            className="mt-1 w-full rounded-lg border border-white/10 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-100 outline-none focus:border-violet-500"
          >
            <option value="Residente">Residente</option>
            <option value="Trabajador">Trabajador del sector</option>
            <option value="Comerciante">Comerciante local</option>
            <option value="Arquitecto">Arquitecto / Urbanista</option>
          </select>
        </div>

        <div className="mt-2.5">
          <label className="text-[10px] text-zinc-400">Prioridades para esta manzana</label>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {PRIORITY_OPTIONS.map((opt) => {
              const active = priorities.includes(opt);
              return (
                <button
                  key={opt}
                  type="button"
                  onClick={() => togglePriority(opt)}
                  className={`rounded-full border px-2.5 py-1 text-[11px] transition ${
                    active
                      ? "border-pink-500/60 bg-pink-500/20 text-pink-200"
                      : "border-white/10 bg-zinc-950 text-zinc-400 hover:text-zinc-200"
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
          className="mt-2.5 w-full rounded-lg border border-white/10 bg-zinc-950 px-2.5 py-2 text-xs text-zinc-100 outline-none focus:border-violet-500"
        />

        <button
          type="submit"
          disabled={submitting || !comment.trim()}
          className="mt-2 flex w-full items-center justify-center gap-2 rounded-lg bg-pink-600 px-3 py-2 text-xs font-medium text-white transition hover:bg-pink-500 disabled:opacity-50"
        >
          {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          Registrar aporte en el mapa 3D
        </button>
      </form>

      {/* Consensus Bars */}
      <div className="rounded-xl border border-white/10 bg-zinc-900/70 p-3.5">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-100">
          <Users className="h-3.5 w-3.5 text-violet-400" />
          <span>Consenso ciudadano del cuadrante ({feedbackItems.length})</span>
        </div>
        <div className="mt-2.5 space-y-2">
          {counts.map((c) => (
            <div key={c.label}>
              <div className="flex justify-between text-[11px]">
                <span className="text-zinc-300">{c.label}</span>
                <span className="font-mono text-zinc-400">{c.count}</span>
              </div>
              <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-violet-500 to-pink-500"
                  style={{ width: `${(c.count / maxCount) * 100}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Zone-specific feedback list */}
      <div className="space-y-2">
        <h4 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
          Aportes en {selectedZone.name} ({zoneFeedback.length})
        </h4>
        {zoneFeedback.length === 0 ? (
          <p className="rounded-lg border border-white/5 bg-zinc-900/40 p-3 text-xs text-zinc-500">
            Aún no hay comentarios en esta manzana. Sé el primero en registrar una prioridad.
          </p>
        ) : (
          zoneFeedback.map((fb) => (
            <div
              key={fb.id}
              className="rounded-lg border border-white/10 bg-zinc-900/60 p-2.5 text-xs"
            >
              <div className="flex items-center justify-between">
                <span className="font-semibold text-pink-300">{fb.role}</span>
                {fb.isSeed && (
                  <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[9px] text-zinc-400">
                    Ejemplo inicial
                  </span>
                )}
              </div>
              <p className="mt-1 text-zinc-200">{fb.comment}</p>
              <div className="mt-1.5 flex flex-wrap gap-1">
                {fb.priorities.map((p) => (
                  <span
                    key={p}
                    className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] text-zinc-300"
                  >
                    {p}
                  </span>
                ))}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
