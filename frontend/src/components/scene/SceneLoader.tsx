import { useEffect, useState } from "react";
import { Html } from "@react-three/drei";

interface SceneLoaderProps {
  title: string;
  steps: string[];
  /** Real download progress 0–100, or null while the size is unknown. */
  progress: number | null;
}

/** Elegant in-canvas loading card: animated emblem, rotating status lines and a progress bar. */
export function SceneLoader({ title, steps, progress }: SceneLoaderProps) {
  const [stepIdx, setStepIdx] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => {
      setStepIdx((i) => (i + 1) % steps.length);
    }, 1400);
    return () => window.clearInterval(id);
  }, [steps.length]);

  const pct = progress === null ? null : Math.max(4, Math.min(100, Math.round(progress)));

  return (
    <Html center>
      <div
        role="status"
        aria-live="polite"
        className="w-64 rounded-xl border border-stone-200/80 bg-white/92 px-5 py-4 shadow-[0_4px_18px_rgba(28,25,23,0.08)] backdrop-blur-md"
      >
        <div className="flex items-center gap-3">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            className="trazo-loader-emblem h-7 w-7 shrink-0 text-[#C2593F]"
            aria-hidden="true"
          >
            <path
              d="M12 3L4 7.5V16.5L12 21L20 16.5V7.5L12 3Z"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
            <path
              d="M12 12L20 7.5M12 12V21M12 12L4 7.5"
              stroke="currentColor"
              strokeWidth="1.3"
              strokeLinejoin="round"
            />
          </svg>
          <div className="min-w-0">
            <div className="text-xs font-semibold tracking-tight text-stone-900">{title}</div>
            <div
              key={stepIdx}
              className="trazo-loader-step mt-0.5 truncate text-[11px] text-stone-500"
            >
              {steps[stepIdx]}
            </div>
          </div>
        </div>

        <div className="mt-3.5 h-1 w-full overflow-hidden rounded-full bg-stone-200/70">
          {pct === null ? (
            <div className="trazo-loader-bar h-full w-2/5 rounded-full bg-[#C2593F]" />
          ) : (
            <div
              className="h-full rounded-full bg-[#C2593F] transition-[width] duration-200 ease-out"
              style={{ width: `${pct}%` }}
            />
          )}
        </div>
        {pct !== null && (
          <div className="mt-1.5 text-right font-mono text-[10px] tabular-nums text-stone-400">
            {pct}%
          </div>
        )}
      </div>
    </Html>
  );
}
